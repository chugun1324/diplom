import { ChatType, ReceiptStatus, Role, type Prisma } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { HttpError } from "../utils/httpError.js";
import { mapChatSummary, mapMessage, mapUserSafe } from "../utils/mappers.js";

function sortIds(a: string, b: string) {
  return a < b ? [a, b] : [b, a];
}

async function assertChatMember(chatId: string, userId: string) {
  const member = await prisma.chatParticipant.findUnique({
    where: {
      chatId_userId: {
        chatId,
        userId
      }
    }
  });

  if (!member) {
    throw new HttpError(403, "Нет доступа к чату");
  }
}

export async function getVisibleUsers(userId: string, role: Role, q?: string) {
  const where: Prisma.UserWhereInput = {
    isActive: true,
    ...(q
      ? {
          OR: [
            { fullName: { contains: q, mode: "insensitive" } },
            { login: { contains: q, mode: "insensitive" } }
          ]
        }
      : {})
  };

  if (role === Role.STUDENT) {
    const me = await prisma.user.findUnique({ where: { id: userId } });
    if (!me?.groupId) {
      return [];
    }

    where.AND = [
      {
        OR: [{ role: Role.TEACHER }, { role: Role.ADMIN }, { groupId: me.groupId }]
      },
      {
        id: {
          not: userId
        }
      }
    ];
  } else {
    where.id = { not: userId };
  }

  const users = await prisma.user.findMany({ where, orderBy: [{ fullName: "asc" }], take: 200 });
  return users.map(mapUserSafe);
}

export async function listGroupsForUser(userId: string, role: Role) {
  if (role === Role.STUDENT) {
    const me = await prisma.user.findUnique({ where: { id: userId }, include: { group: true } });
    return me?.group ? [me.group] : [];
  }

  if (role === Role.TEACHER) {
    return prisma.group.findMany({ orderBy: [{ code: "asc" }] });
  }

  return prisma.group.findMany({ orderBy: [{ code: "asc" }] });
}

export async function listMyChats(userId: string) {
  const chats = await prisma.chat.findMany({
    where: {
      participants: {
        some: {
          userId
        }
      }
    },
    include: {
      participants: {
        include: {
          user: true
        }
      },
      group: {
        select: {
          id: true,
          name: true,
          code: true
        }
      }
    },
    orderBy: [{ lastMessageAt: "desc" }, { createdAt: "desc" }]
  });

  const unreadReceipts = await prisma.messageReceipt.findMany({
    where: {
      userId,
      status: ReceiptStatus.DELIVERED,
      message: {
        senderId: {
          not: userId
        }
      }
    },
    select: {
      message: {
        select: {
          chatId: true
        }
      }
    }
  });

  const unreadByChat = unreadReceipts.reduce<Record<string, number>>((acc, item) => {
    const chatId = item.message.chatId;
    acc[chatId] = (acc[chatId] ?? 0) + 1;
    return acc;
  }, {});

  return chats.map((chat) => ({
    ...mapChatSummary(chat),
    unreadCount: unreadByChat[chat.id] ?? 0
  }));
}

export async function getOrCreateDirectChat(currentUserId: string, currentRole: Role, targetUserId: string) {
  if (currentUserId === targetUserId) {
    throw new HttpError(400, "Нельзя создать чат с самим собой");
  }

  const [me, target] = await Promise.all([
    prisma.user.findUnique({ where: { id: currentUserId } }),
    prisma.user.findUnique({ where: { id: targetUserId } })
  ]);

  if (!me || !target || !target.isActive) {
    throw new HttpError(404, "Пользователь не найден");
  }

  if (currentRole === Role.STUDENT && target.role === Role.STUDENT && me.groupId !== target.groupId) {
    throw new HttpError(403, "Студентам доступны личные чаты только внутри своей группы");
  }

  const [userAId, userBId] = sortIds(currentUserId, targetUserId);

  const existing = await prisma.directChat.findUnique({
    where: {
      userAId_userBId: {
        userAId,
        userBId
      }
    },
    include: {
      chat: {
        include: {
          participants: {
            include: { user: true }
          },
          group: {
            select: {
              id: true,
              name: true,
              code: true
            }
          }
        }
      }
    }
  });

  if (existing?.chat) {
    return mapChatSummary(existing.chat);
  }

  const chat = await prisma.chat.create({
    data: {
      type: ChatType.DIRECT,
      createdById: currentUserId,
      participants: {
        createMany: {
          data: [{ userId: currentUserId }, { userId: targetUserId }]
        }
      },
      directChat: {
        create: {
          userAId,
          userBId
        }
      }
    },
    include: {
      participants: {
        include: {
          user: true
        }
      },
      group: {
        select: {
          id: true,
          name: true,
          code: true
        }
      }
    }
  });

  return mapChatSummary(chat);
}

export async function getChatMessages(
  chatId: string,
  userId: string,
  options?: {
    limit?: number;
    after?: Date;
  }
) {
  await assertChatMember(chatId, userId);

  const limit = Math.min(options?.limit ?? 100, 300);

  const messages = await prisma.message.findMany({
    where: {
      chatId,
      ...(options?.after
        ? {
            createdAt: {
              gt: options.after
            }
          }
        : {})
    },
    include: {
      sender: true,
      receipts: true
    },
    orderBy: [{ createdAt: "asc" }],
    take: limit
  });

  await prisma.messageReceipt.updateMany({
    where: {
      userId,
      status: ReceiptStatus.DELIVERED,
      message: {
        chatId
      }
    },
    data: {
      status: ReceiptStatus.READ,
      readAt: new Date()
    }
  });

  return messages.map(mapMessage);
}

export async function sendMessage(input: {
  chatId: string;
  senderId: string;
  content: string;
  messageType?: "TEXT" | "EMOJI" | "MEDIA";
  mediaUrl?: string;
}) {
  await assertChatMember(input.chatId, input.senderId);

  const participants = await prisma.chatParticipant.findMany({ where: { chatId: input.chatId } });
  const now = new Date();

  const message = await prisma.$transaction(async (tx) => {
    const created = await tx.message.create({
      data: {
        chatId: input.chatId,
        senderId: input.senderId,
        content: input.content,
        messageType: input.messageType ?? "TEXT",
        mediaUrl: input.mediaUrl
      },
      include: {
        sender: true,
        receipts: true
      }
    });

    await tx.messageReceipt.createMany({
      data: participants.map((participant) => ({
        messageId: created.id,
        userId: participant.userId,
        status: participant.userId === input.senderId ? ReceiptStatus.READ : ReceiptStatus.DELIVERED,
        deliveredAt: now,
        readAt: participant.userId === input.senderId ? now : null
      }))
    });

    await tx.chat.update({
      where: { id: input.chatId },
      data: { lastMessageAt: now }
    });

    return tx.message.findUniqueOrThrow({
      where: { id: created.id },
      include: {
        sender: true,
        receipts: true
      }
    });
  });

  return {
    message: mapMessage(message),
    participantIds: participants.map((participant) => participant.userId)
  };
}

export async function markMessagesRead(chatId: string, userId: string) {
  await assertChatMember(chatId, userId);

  const updated = await prisma.messageReceipt.updateMany({
    where: {
      userId,
      status: ReceiptStatus.DELIVERED,
      message: {
        chatId
      }
    },
    data: {
      status: ReceiptStatus.READ,
      readAt: new Date()
    }
  });

  return updated.count;
}

export async function getChatParticipants(chatId: string, userId: string) {
  await assertChatMember(chatId, userId);
  const participants = await prisma.chatParticipant.findMany({
    where: { chatId },
    include: { user: true },
    orderBy: [{ user: { fullName: "asc" } }]
  });

  return participants.map((participant) => mapUserSafe(participant.user));
}
