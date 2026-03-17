import { Router } from "express";
import { z } from "zod";
import { authMiddleware } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { getVisibleUsers, listGroupsForUser } from "../services/chatService.js";

const querySchema = z.object({
  q: z.string().optional()
});

export const directoryRouter = Router();

directoryRouter.use(authMiddleware);

directoryRouter.get(
  "/users",
  asyncHandler(async (req, res) => {
    const { q } = querySchema.parse(req.query);
    const users = await getVisibleUsers(req.user!.id, req.user!.role, q);
    return res.json({ users });
  })
);

directoryRouter.get(
  "/groups",
  asyncHandler(async (req, res) => {
    const groups = await listGroupsForUser(req.user!.id, req.user!.role);
    return res.json({ groups });
  })
);
