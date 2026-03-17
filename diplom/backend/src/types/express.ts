import type { Role } from "@prisma/client";

export type AuthUser = {
  id: string;
  role: Role;
  login: string;
  fullName: string;
};

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export {};
