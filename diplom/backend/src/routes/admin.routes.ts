import { Role } from "@prisma/client";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { authMiddleware } from "../middleware/auth.js";
import { requireRoles } from "../middleware/roles.js";
import { createGroup, assignStudentToGroup, assignTeacherToGroup } from "../services/groupService.js";
import { createUserByAdmin, deleteUser, importUsersFromCsv, listUsers, resetUserPassword, setUserActive } from "../services/userService.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const upload = multer({ storage: multer.memoryStorage() });

const createUserSchema = z.object({
  fullName: z.string().min(3),
  role: z.nativeEnum(Role),
  email: z.string().email().optional(),
  phone: z.string().min(5).optional(),
  groupId: z.string().uuid().optional(),
  teacherGroupIds: z.array(z.string().uuid()).optional()
});

const createGroupSchema = z.object({
  name: z.string().min(2),
  code: z.string().min(2),
  year: z.coerce.number().int().min(2000).max(2100),
  teacherIds: z.array(z.string().uuid()).optional()
});

const listUsersQuerySchema = z.object({
  q: z.string().optional(),
  role: z.nativeEnum(Role).optional(),
  groupId: z.string().uuid().optional(),
  isActive: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => {
      if (value === "true") {
        return true;
      }
      if (value === "false") {
        return false;
      }
      return undefined;
    })
});

const userParamsSchema = z.object({
  userId: z.string().uuid()
});

const groupParamsSchema = z.object({
  groupId: z.string().uuid(),
  teacherId: z.string().uuid().optional(),
  studentId: z.string().uuid().optional()
});

export const adminRouter = Router();

adminRouter.use(authMiddleware, requireRoles(Role.ADMIN));

adminRouter.get(
  "/users",
  asyncHandler(async (req, res) => {
    const query = listUsersQuerySchema.parse(req.query);
    const users = await listUsers(query);
    return res.json({ users });
  })
);

adminRouter.post(
  "/users",
  asyncHandler(async (req, res) => {
    const payload = createUserSchema.parse(req.body);
    const result = await createUserByAdmin(payload, req.user!.id);
    return res.status(201).json(result);
  })
);

adminRouter.post(
  "/users/import-csv",
  upload.single("file"),
  asyncHandler(async (req, res) => {
    if (!req.file?.buffer) {
      return res.status(400).json({ message: "CSV файл обязателен" });
    }

    const result = await importUsersFromCsv(req.file.buffer, req.user!.id);
    return res.status(201).json(result);
  })
);

adminRouter.post(
  "/users/:userId/reset-password",
  asyncHandler(async (req, res) => {
    const { userId } = userParamsSchema.parse(req.params);
    const result = await resetUserPassword(userId, req.user!.id);
    return res.json(result);
  })
);

adminRouter.patch(
  "/users/:userId/active",
  asyncHandler(async (req, res) => {
    const { userId } = userParamsSchema.parse(req.params);
    const body = z.object({ isActive: z.boolean() }).parse(req.body);
    const user = await setUserActive(userId, body.isActive, req.user!.id);
    return res.json({ user });
  })
);

adminRouter.delete(
  "/users/:userId",
  asyncHandler(async (req, res) => {
    const { userId } = userParamsSchema.parse(req.params);
    await deleteUser(userId, req.user!.id);
    return res.status(204).send();
  })
);

adminRouter.get(
  "/groups",
  asyncHandler(async (_req, res) => {
    const groups = await prisma.group.findMany({
      include: {
        teachers: {
          include: {
            teacher: {
              select: {
                id: true,
                fullName: true,
                login: true,
                role: true,
                email: true,
                phone: true,
                isActive: true,
                groupId: true,
                createdAt: true
              }
            }
          }
        },
        _count: {
          select: {
            students: true
          }
        }
      },
      orderBy: [{ code: "asc" }]
    });

    return res.json({ groups });
  })
);

adminRouter.post(
  "/groups",
  asyncHandler(async (req, res) => {
    const data = createGroupSchema.parse(req.body);
    const result = await createGroup(
      {
        name: data.name,
        code: data.code,
        year: data.year,
        teacherIds: data.teacherIds
      },
      req.user!.id
    );

    return res.status(201).json(result);
  })
);

adminRouter.post(
  "/groups/:groupId/teachers/:teacherId",
  asyncHandler(async (req, res) => {
    const { groupId, teacherId } = groupParamsSchema.parse(req.params);
    await assignTeacherToGroup(teacherId!, groupId, req.user!.id);
    return res.status(204).send();
  })
);

adminRouter.post(
  "/groups/:groupId/students/:studentId",
  asyncHandler(async (req, res) => {
    const { groupId, studentId } = groupParamsSchema.parse(req.params);
    await assignStudentToGroup(studentId!, groupId, req.user!.id);
    return res.status(204).send();
  })
);

adminRouter.get(
  "/audit",
  asyncHandler(async (_req, res) => {
    const items = await prisma.auditLog.findMany({
      orderBy: [{ createdAt: "desc" }],
      take: 200,
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            login: true
          }
        }
      }
    });
    return res.json({ items });
  })
);
