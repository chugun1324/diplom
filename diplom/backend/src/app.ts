import "./types/express.js";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import path from "node:path";
import { env } from "./config/env.js";
import { authRouter } from "./routes/auth.routes.js";
import { directoryRouter } from "./routes/directory.routes.js";
import { chatsRouter } from "./routes/chats.routes.js";
import { adminRouter } from "./routes/admin.routes.js";
import { uploadRouter } from "./routes/upload.routes.js";
import { eventsRouter } from "./routes/events.routes.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN,
      credentials: true
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: "4mb" }));
  app.use(express.urlencoded({ extended: true }));

  app.use("/uploads", express.static(path.resolve(process.cwd(), "uploads")));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/directory", directoryRouter);
  app.use("/api/chats", chatsRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/uploads", uploadRouter);
  app.use("/api/events", eventsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
