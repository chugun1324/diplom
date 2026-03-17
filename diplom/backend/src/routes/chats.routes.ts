import { Router } from "express";
import { z } from "zod";
import { authMiddleware } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  getChatMessages,
  getChatParticipants,
  getOrCreateDirectChat,
  listMyChats,
  markMessagesRead,
  sendMessage
} from "../services/chatService.js";
import { getIO } from "../sockets/io.js";

const directSchema = z.object({
  userId: z.string().uuid()
});

const sendMessageSchema = z.object({
  content: z.string().min(1).max(4000),
  messageType: z.enum(["TEXT", "EMOJI", "MEDIA"]).optional(),
  mediaUrl: z
    .string()
    .min(1)
    .refine((value) => value.startsWith("/uploads/") || /^https?:\/\//.test(value), "Некорректный mediaUrl")
    .optional()
});

const chatParams = z.object({
  chatId: z.string().uuid()
});

const messagesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(300).optional(),
  after: z
    .string()
    .datetime({ offset: true })
    .optional()
    .transform((value) => (value ? new Date(value) : undefined))
});

export const chatsRouter = Router();

chatsRouter.use(authMiddleware);

chatsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const chats = await listMyChats(req.user!.id);
    return res.json({ chats });
  })
);

chatsRouter.post(
  "/direct/:userId",
  asyncHandler(async (req, res) => {
    const { userId } = directSchema.parse(req.params);
    const chat = await getOrCreateDirectChat(req.user!.id, req.user!.role, userId);
    return res.json({ chat });
  })
);

chatsRouter.get(
  "/:chatId/messages",
  asyncHandler(async (req, res) => {
    const { chatId } = chatParams.parse(req.params);
    const { limit, after } = messagesQuerySchema.parse(req.query);
    const messages = await getChatMessages(chatId, req.user!.id, { limit, after });
    return res.json({ messages });
  })
);

chatsRouter.post(
  "/:chatId/messages",
  asyncHandler(async (req, res) => {
    const { chatId } = chatParams.parse(req.params);
    const payload = sendMessageSchema.parse(req.body);

    const { message, participantIds } = await sendMessage({
      chatId,
      senderId: req.user!.id,
      content: payload.content,
      messageType: payload.messageType,
      mediaUrl: payload.mediaUrl
    });

    const io = getIO();
    const recipients = new Set(participantIds);
    for (const socket of io.sockets.sockets.values()) {
      const socketUserId = socket.data.user?.id as string | undefined;
      if (socketUserId && recipients.has(socketUserId)) {
        socket.emit("message:new", message);
      }
    }

    return res.status(201).json({ message });
  })
);

chatsRouter.post(
  "/:chatId/read",
  asyncHandler(async (req, res) => {
    const { chatId } = chatParams.parse(req.params);
    const count = await markMessagesRead(chatId, req.user!.id);

    const io = getIO();
    io.to(`chat:${chatId}`).emit("message:read", {
      chatId,
      userId: req.user!.id,
      count
    });

    return res.json({ updated: count });
  })
);

chatsRouter.get(
  "/:chatId/participants",
  asyncHandler(async (req, res) => {
    const { chatId } = chatParams.parse(req.params);
    const participants = await getChatParticipants(chatId, req.user!.id);
    return res.json({ participants });
  })
);
