import type { Server } from "socket.io";
import { prisma } from "../config/prisma.js";
import { verifyToken } from "../utils/token.js";

export function registerSocketHandlers(io: Server) {
  io.use(async (socket, next) => {
    try {
      const rawToken = socket.handshake.auth.token ?? socket.handshake.query.token;
      if (!rawToken || typeof rawToken !== "string") {
        return next(new Error("Unauthorized"));
      }

      const payload = verifyToken(rawToken);
      const user = await prisma.user.findUnique({ where: { id: payload.sub } });
      if (!user || !user.isActive) {
        return next(new Error("Unauthorized"));
      }

      socket.data.user = {
        id: user.id,
        role: user.role
      };

      return next();
    } catch {
      return next(new Error("Unauthorized"));
    }
  });

  io.on("connection", async (socket) => {
    const userId = socket.data.user?.id as string;

    socket.join(`user:${userId}`);

    const memberships = await prisma.chatParticipant.findMany({
      where: {
        userId
      }
    });

    for (const membership of memberships) {
      socket.join(`chat:${membership.chatId}`);
    }

    socket.on("chat:join", async (chatId: string) => {
      const member = await prisma.chatParticipant.findUnique({
        where: {
          chatId_userId: {
            chatId,
            userId
          }
        }
      });

      if (member) {
        socket.join(`chat:${chatId}`);
      }
    });
  });
}
