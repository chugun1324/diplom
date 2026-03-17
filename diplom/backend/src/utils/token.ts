import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import type { AuthUser } from "../types/express.js";

export type TokenPayload = {
  sub: string;
  role: AuthUser["role"];
  login: string;
  fullName: string;
};

export function signToken(user: AuthUser): string {
  const payload: TokenPayload = {
    sub: user.id,
    role: user.role,
    login: user.login,
    fullName: user.fullName
  };

  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN });
}

export function verifyToken(token: string): TokenPayload {
  const decoded = jwt.verify(token, env.JWT_SECRET);
  if (typeof decoded !== "object" || !decoded.sub || !decoded.role || !decoded.login || !decoded.fullName) {
    throw new Error("Invalid token payload");
  }

  return {
    sub: String(decoded.sub),
    role: decoded.role as TokenPayload["role"],
    login: String(decoded.login),
    fullName: String(decoded.fullName)
  };
}
