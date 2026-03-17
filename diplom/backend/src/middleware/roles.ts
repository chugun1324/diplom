import type { NextFunction, Request, Response } from "express";
import type { Role } from "@prisma/client";
import { HttpError } from "../utils/httpError.js";

export function requireRoles(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new HttpError(401, "Требуется авторизация"));
    }

    if (!roles.includes(req.user.role)) {
      return next(new HttpError(403, "Недостаточно прав"));
    }

    return next();
  };
}
