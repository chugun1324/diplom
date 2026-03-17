import type { Chat, Message, Role, User } from "@prisma/client";

export type UserSafe = {
  id: string;
  login: string;
  fullName: string;
  role: Role;
  email: string | null;
  phone: string | null;
  isActive: boolean;
  groupId: string | null;
  createdAt: Date;
};

export function mapUserSafe(user: User): UserSafe {
  return {
    id: user.id,
    login: user.login,
    fullName: user.fullName,
    role: user.role,
    email: user.email,
    phone: user.phone,
    isActive: user.isActive,
    groupId: user.groupId,
    createdAt: user.createdAt
  };
}

export function mapChatSummary(chat: Chat & { participants: Array<{ user: User }>; group: { id: string; name: string; code: string } | null }) {
  return {
    id: chat.id,
    type: chat.type,
    title: chat.title,
    group: chat.group,
    participants: chat.participants.map((p) => mapUserSafe(p.user)),
    createdAt: chat.createdAt,
    lastMessageAt: chat.lastMessageAt
  };
}

export function mapMessage(message: Message & { sender: User; receipts: Array<{ userId: string; status: string; deliveredAt: Date; readAt: Date | null }> }) {
  return {
    id: message.id,
    chatId: message.chatId,
    sender: mapUserSafe(message.sender),
    content: message.content,
    messageType: message.messageType,
    mediaUrl: message.mediaUrl,
    createdAt: message.createdAt,
    receipts: message.receipts
  };
}
