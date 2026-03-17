import { Role } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { HttpError } from "../utils/httpError.js";

export async function ensureGroupChat(groupId: string, createdById: string) {
  const group = await prisma.group.findUnique({ where: { id: groupId } });
  if (!group) {
    throw new HttpError(404, "Группа не найдена");
  }

  const existing = await prisma.chat.findFirst({ where: { groupId } });
  if (existing) {
    return existing;
  }

  return prisma.chat.create({
    data: {
      type: "GROUP",
      title: `${group.name} (${group.code})`,
      groupId,
      createdById
    }
  });
}

export async function addUserToGroupChat(userId: string, groupId: string, createdById: string) {
  const chat = await ensureGroupChat(groupId, createdById);

  await prisma.chatParticipant.upsert({
    where: {
      chatId_userId: {
        chatId: chat.id,
        userId
      }
    },
    update: {},
    create: {
      chatId: chat.id,
      userId
    }
  });

  return chat;
}

export async function createGroup(input: { name: string; code: string; year: number; teacherIds?: string[] }, actorId: string) {
  const exists = await prisma.group.findUnique({ where: { code: input.code } });
  if (exists) {
    throw new HttpError(409, "Группа с таким кодом уже существует");
  }

  const group = await prisma.group.create({
    data: {
      name: input.name,
      code: input.code,
      year: input.year
    }
  });

  const chat = await ensureGroupChat(group.id, actorId);

  if (input.teacherIds?.length) {
    for (const teacherId of input.teacherIds) {
      await assignTeacherToGroup(teacherId, group.id, actorId);
    }
  }

  return { group, chat };
}

export async function assignStudentToGroup(studentId: string, groupId: string, actorId: string) {
  const student = await prisma.user.findUnique({ where: { id: studentId } });
  if (!student || student.role !== Role.STUDENT) {
    throw new HttpError(404, "Студент не найден");
  }

  const group = await prisma.group.findUnique({ where: { id: groupId } });
  if (!group) {
    throw new HttpError(404, "Группа не найдена");
  }

  await prisma.user.update({ where: { id: studentId }, data: { groupId } });
  await addUserToGroupChat(studentId, groupId, actorId);

  return group;
}

export async function assignTeacherToGroup(teacherId: string, groupId: string, actorId: string) {
  const teacher = await prisma.user.findUnique({ where: { id: teacherId } });
  if (!teacher || teacher.role !== Role.TEACHER) {
    throw new HttpError(404, "Преподаватель не найден");
  }

  const group = await prisma.group.findUnique({ where: { id: groupId } });
  if (!group) {
    throw new HttpError(404, "Группа не найдена");
  }

  await prisma.groupTeacher.upsert({
    where: {
      groupId_teacherId: {
        groupId,
        teacherId
      }
    },
    update: {},
    create: {
      groupId,
      teacherId
    }
  });

  await addUserToGroupChat(teacherId, groupId, actorId);

  return group;
}
