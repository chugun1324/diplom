import { prisma } from "../config/prisma.js";
import { HttpError } from "../utils/httpError.js";
import { mapUserSafe } from "../utils/mappers.js";
import { verifyPassword, hashPassword } from "../utils/password.js";
import { signToken } from "../utils/token.js";
import { writeAuditLog } from "../utils/audit.js";

export async function loginWithPassword(login: string, password: string) {
  const user = await prisma.user.findUnique({ where: { login } });

  if (!user) {
    await writeAuditLog("LOGIN_FAILED", undefined, { login, reason: "user_not_found" });
    throw new HttpError(401, "Неверный логин или пароль");
  }

  if (!user.isActive) {
    await writeAuditLog("LOGIN_FAILED", user.id, { reason: "inactive" });
    throw new HttpError(403, "Пользователь заблокирован");
  }

  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) {
    await writeAuditLog("LOGIN_FAILED", user.id, { reason: "bad_password" });
    throw new HttpError(401, "Неверный логин или пароль");
  }

  const token = signToken({
    id: user.id,
    login: user.login,
    role: user.role,
    fullName: user.fullName
  });

  await writeAuditLog("LOGIN_SUCCESS", user.id, { login: user.login });

  return {
    token,
    user: mapUserSafe(user)
  };
}

export async function getCurrentUser(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new HttpError(404, "Пользователь не найден");
  }

  return mapUserSafe(user);
}

export async function changeOwnPassword(userId: string, oldPassword: string, newPassword: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new HttpError(404, "Пользователь не найден");
  }

  const ok = await verifyPassword(oldPassword, user.passwordHash);
  if (!ok) {
    throw new HttpError(400, "Старый пароль указан неверно");
  }

  const passwordHash = await hashPassword(newPassword);
  await prisma.user.update({ where: { id: userId }, data: { passwordHash } });
  await writeAuditLog("PASSWORD_CHANGED", userId);

  return { success: true };
}
