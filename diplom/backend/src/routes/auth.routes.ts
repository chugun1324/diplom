import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler.js";
import { authMiddleware } from "../middleware/auth.js";
import { changeOwnPassword, getCurrentUser, loginWithPassword } from "../services/authService.js";

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: "Слишком много попыток входа, попробуйте позже"
  }
});

const loginSchema = z.object({
  login: z.string().min(2),
  password: z.string().min(6),
  rememberMe: z.boolean().optional()
});

const passwordSchema = z.object({
  oldPassword: z.string().min(6),
  newPassword: z.string().min(8)
});

export const authRouter = Router();

authRouter.post(
  "/login",
  loginLimiter,
  asyncHandler(async (req, res) => {
    const data = loginSchema.parse(req.body);
    const result = await loginWithPassword(data.login, data.password);
    return res.json(result);
  })
);

authRouter.get(
  "/me",
  authMiddleware,
  asyncHandler(async (req, res) => {
    const me = await getCurrentUser(req.user!.id);
    return res.json({ user: me });
  })
);

authRouter.post(
  "/change-password",
  authMiddleware,
  asyncHandler(async (req, res) => {
    const data = passwordSchema.parse(req.body);
    const result = await changeOwnPassword(req.user!.id, data.oldPassword, data.newPassword);
    return res.json(result);
  })
);
