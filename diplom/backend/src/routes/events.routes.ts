import { Role } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { authMiddleware } from "../middleware/auth.js";
import { requireRoles } from "../middleware/roles.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  approveProposal,
  createEventByAdmin,
  getPendingProposalsCount,
  listAdminProposals,
  listEventsInRange,
  listMyProposals,
  rejectProposal,
  submitProposal
} from "../services/eventService.js";
import { getIO } from "../sockets/io.js";

const dateRangeSchema = z.object({
  from: z
    .string()
    .datetime({ offset: true })
    .transform((value) => new Date(value)),
  to: z
    .string()
    .datetime({ offset: true })
    .transform((value) => new Date(value))
});

const eventInputSchema = z.object({
  title: z.string().min(3).max(160),
  description: z.string().min(3).max(4000),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date().optional()
});

const proposalParamsSchema = z.object({
  proposalId: z.string().uuid()
});

const rejectSchema = z.object({
  reviewComment: z.string().max(1000).optional()
});

export const eventsRouter = Router();

eventsRouter.use(authMiddleware);

eventsRouter.get(
  "/calendar",
  asyncHandler(async (req, res) => {
    const { from, to } = dateRangeSchema.parse(req.query);
    const events = await listEventsInRange(from, to);
    return res.json({ events });
  })
);

eventsRouter.post(
  "/proposals",
  asyncHandler(async (req, res) => {
    const payload = eventInputSchema.parse(req.body);
    const proposal = await submitProposal(payload, req.user!.id, req.user!.role);

    const io = getIO();
    for (const socket of io.sockets.sockets.values()) {
      if (socket.data.user?.role === Role.ADMIN) {
        socket.emit("event:proposal:new", {
          proposalId: proposal.id,
          title: proposal.title
        });
      }
    }

    return res.status(201).json({ proposal });
  })
);

eventsRouter.get(
  "/proposals/mine",
  asyncHandler(async (req, res) => {
    const proposals = await listMyProposals(req.user!.id);
    return res.json({ proposals });
  })
);

eventsRouter.get(
  "/admin/proposals",
  requireRoles(Role.ADMIN),
  asyncHandler(async (_req, res) => {
    const proposals = await listAdminProposals();
    return res.json({ proposals });
  })
);

eventsRouter.get(
  "/admin/summary",
  requireRoles(Role.ADMIN),
  asyncHandler(async (_req, res) => {
    const pendingCount = await getPendingProposalsCount();
    return res.json({ pendingCount });
  })
);

eventsRouter.post(
  "/admin/events",
  requireRoles(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const payload = eventInputSchema.parse(req.body);
    const event = await createEventByAdmin(payload, req.user!.id);
    return res.status(201).json({ event });
  })
);

eventsRouter.post(
  "/admin/proposals/:proposalId/approve",
  requireRoles(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const { proposalId } = proposalParamsSchema.parse(req.params);
    const result = await approveProposal(proposalId, req.user!.id);
    return res.json(result);
  })
);

eventsRouter.post(
  "/admin/proposals/:proposalId/reject",
  requireRoles(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const { proposalId } = proposalParamsSchema.parse(req.params);
    const payload = rejectSchema.parse(req.body ?? {});
    const proposal = await rejectProposal(proposalId, req.user!.id, payload.reviewComment);
    return res.json({ proposal });
  })
);
