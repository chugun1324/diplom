import { Router } from "express";
import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import { authMiddleware } from "../middleware/auth.js";

const uploadDir = path.resolve(process.cwd(), "uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    const base = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_-]/g, "_");
    cb(null, `${Date.now()}_${base}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024
  }
});

export const uploadRouter = Router();

uploadRouter.use(authMiddleware);

uploadRouter.post("/media", (req, res) => {
  const handler = upload.single("file");
  handler(req, res, (error?: unknown) => {
    if (error) {
      if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({ message: "Файл слишком большой. Максимум 10 МБ" });
      }
      return res.status(400).json({ message: "Не удалось загрузить файл" });
    }

    if (!req.file) {
      return res.status(400).json({ message: "Файл не найден" });
    }

    const mediaUrl = `/uploads/${req.file.filename}`;
    return res.status(201).json({ mediaUrl });
  });
});
