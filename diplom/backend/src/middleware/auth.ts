import type { NextFunction, Request, Response } from "express";
import { verifyToken } from "../utils/token.js";
import { HttpError } from "../utils/httpError.js";

export function authMiddleware(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : undefined;

  if (!token) {
    return next(new HttpError(401, "Требуется авторизация"));
  }

  try {
    const payload = verifyToken(token);
    req.user = {
      id: payload.sub,
      role: payload.role,
      login: payload.login,
      fullName: payload.fullName
    };
    return next();
  } catch {
    return next(new HttpError(401, "Недействительный токен"));
  }
}
