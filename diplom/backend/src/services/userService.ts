import { Role, type Prisma } from "@prisma/client";
import { parse } from "csv-parse/sync";
import { prisma } from "../config/prisma.js";
import { addUserToGroupChat, assignTeacherToGroup } from "./groupService.js";
import { buildLogin } from "../utils/login.js";
import { generateResetToken, generateTemporaryPassword, hashPassword } from "../utils/password.js";
import { HttpError } from "../utils/httpError.js";
import { mapUserSafe } from "../utils/mappers.js";
import { writeAuditLog } from "../utils/audit.js";

type CreateUserInput = {
  fullName: string;
  role: Role;
  email?: string;
  phone?: string;
  groupId?: string;
  teacherGroupIds?: string[];
};

async function generateUniqueLogin(fullName: string, groupCode?: string): Promise<string> {
  const base = buildLogin(fullName, groupCode) || "user";
  let suffix = 0;

  while (suffix < 10_000) {
    const login = suffix === 0 ? base : `${base}_${suffix}`;
    const exists = await prisma.user.findUnique({ where: { login } });
    if (!exists) {
      return login;
    }
    suffix += 1;
  }

  throw new HttpError(500, "Не удалось сгенерировать уникальный логин");
}

async function getGroupCode(groupId?: string): Promise<string | undefined> {
  if (!groupId) {
    return undefined;
  }

  const group = await prisma.group.findUnique({ where: { id: groupId } });
  if (!group) {
    throw new HttpError(404, "Группа не найдена");
  }

  return group.code;
}

export async function createUserByAdmin(input: CreateUserInput, actorId: string) {
  if (input.role === Role.STUDENT && !input.groupId) {
    throw new HttpError(400, "Для студента должна быть указана группа");
  }

  const groupCode = await getGroupCode(input.groupId);
  const login = await generateUniqueLogin(input.fullName, groupCode);
  const tempPassword = generateTemporaryPassword(12);
  const passwordHash = await hashPassword(tempPassword);

  const user = await prisma.user.create({
    data: {
      login,
      fullName: input.fullName,
      role: input.role,
      email: input.email,
      phone: input.phone,
      passwordHash,
      groupId: input.role === Role.STUDENT ? input.groupId : null
    }
  });

  if (input.role === Role.STUDENT && input.groupId) {
    await addUserToGroupChat(user.id, input.groupId, actorId);
  }

  if (input.role === Role.TEACHER && input.teacherGroupIds?.length) {
    for (const groupId of input.teacherGroupIds) {
      await assignTeacherToGroup(user.id, groupId, actorId);
    }
  }

  await prisma.adminAction.create({
    data: {
      actorId,
      targetId: user.id,
      action: "USER_CREATED",
      metadata: {
        role: user.role
      }
    }
  });

  await writeAuditLog("USER_CREATED", actorId, { userId: user.id, role: user.role });

  return {
    user: mapUserSafe(user),
    temporaryPassword: tempPassword
  };
}

export async function importUsersFromCsv(csvBuffer: Buffer, actorId: string) {
  const raw = csvBuffer.toString("utf-8");
  const records = parse(raw, {
    columns: true,
    trim: true,
    skip_empty_lines: true
  }) as Array<Record<string, string>>;

  const created: Array<{ login: string; temporaryPassword: string; fullName: string }> = [];
  const errors: Array<{ row: number; error: string }> = [];

  for (let index = 0; index < records.length; index += 1) {
    const row = records[index];
    try {
      const role = String(row.role || "").toUpperCase();
      if (!Object.values(Role).includes(role as Role)) {
        throw new Error("Некорректная роль (доступны ADMIN, TEACHER, STUDENT)");
      }

      let groupId: string | undefined;
      const groupCode = row.groupCode || row.group || "";
      if (groupCode) {
        const group = await prisma.group.findUnique({ where: { code: groupCode } });
        if (!group) {
          throw new Error(`Группа ${groupCode} не найдена`);
        }
        groupId = group.id;
      }

      const result = await createUserByAdmin(
        {
          fullName: row.fullName,
          role: role as Role,
          email: row.email || undefined,
          phone: row.phone || undefined,
          groupId
        },
        actorId
      );

      created.push({
        login: result.user.login,
        temporaryPassword: result.temporaryPassword,
        fullName: result.user.fullName
      });
    } catch (error) {
      errors.push({
        row: index + 2,
        error: error instanceof Error ? error.message : "Неизвестная ошибка"
      });
    }
  }

  await writeAuditLog("USERS_IMPORTED", actorId, { total: records.length, created: created.length, errors: errors.length });

  return { created, errors };
}

export async function listUsers(filters: {
  q?: string;
  role?: Role;
  groupId?: string;
  isActive?: boolean;
  limit?: number;
}) {
  const where: Prisma.UserWhereInput = {
    ...(filters.role ? { role: filters.role } : {}),
    ...(filters.groupId ? { groupId: filters.groupId } : {}),
    ...(typeof filters.isActive === "boolean" ? { isActive: filters.isActive } : {}),
    ...(filters.q
      ? {
          OR: [
            {
              fullName: {
                contains: filters.q,
                mode: "insensitive"
              }
            },
            {
              login: {
                contains: filters.q,
                mode: "insensitive"
              }
            }
          ]
        }
      : {})
  };

  const users = await prisma.user.findMany({
    where,
    orderBy: [{ fullName: "asc" }],
    take: filters.limit ?? 200
  });

  return users.map(mapUserSafe);
}

export async function resetUserPassword(userId: string, actorId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new HttpError(404, "Пользователь не найден");
  }

  const temporaryPassword = generateTemporaryPassword(12);
  const passwordHash = await hashPassword(temporaryPassword);
  const resetToken = generateResetToken();

  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash
      }
    }),
    prisma.passwordResetToken.create({
      data: {
        userId,
        token: resetToken,
        expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24)
      }
    }),
    prisma.adminAction.create({
      data: {
        actorId,
        targetId: userId,
        action: "PASSWORD_RESET"
      }
    })
  ]);

  await writeAuditLog("PASSWORD_RESET", actorId, { userId });

  return {
    temporaryPassword,
    resetToken
  };
}

export async function setUserActive(userId: string, isActive: boolean, actorId: string) {
  const user = await prisma.user.update({
    where: { id: userId },
    data: { isActive }
  });

  await prisma.adminAction.create({
    data: {
      actorId,
      targetId: user.id,
      action: isActive ? "USER_UNBLOCKED" : "USER_BLOCKED"
    }
  });

  await writeAuditLog(isActive ? "USER_UNBLOCKED" : "USER_BLOCKED", actorId, { userId });

  return mapUserSafe(user);
}

export async function deleteUser(userId: string, actorId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new HttpError(404, "Пользователь не найден");
  }

  await prisma.user.delete({ where: { id: userId } });

  await prisma.adminAction.create({
    data: {
      actorId,
      targetId: userId,
      action: "USER_DELETED",
      metadata: { login: user.login }
    }
  });

  await writeAuditLog("USER_DELETED", actorId, { userId, login: user.login });
}
