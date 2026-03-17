import { prisma } from "../config/prisma.js";

export async function writeAuditLog(action: string, userId?: string, metadata?: Record<string, unknown>) {
  await prisma.auditLog.create({
    data: {
      action,
      userId,
      metadata
    }
  });
}
