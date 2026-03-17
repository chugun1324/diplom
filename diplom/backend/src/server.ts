import "./types/express.js";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { Server } from "socket.io";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";
import { setIO } from "./sockets/io.js";
import { registerSocketHandlers } from "./sockets/registerHandlers.js";

async function bootstrap() {
  const uploadsDir = path.resolve(process.cwd(), "uploads");
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  const app = createApp();
  const server = http.createServer(app);

  const io = new Server(server, {
    cors: {
      origin: env.CORS_ORIGIN,
      credentials: true
    },
    connectionStateRecovery: {
      maxDisconnectionDuration: 2 * 60 * 1000,
      skipMiddlewares: true
    },
    pingInterval: 25000,
    pingTimeout: 20000
  });

  setIO(io);
  registerSocketHandlers(io);

  server.listen(env.PORT, () => {
    console.log(`CollegeChat API started on :${env.PORT}`);
  });

  const shutdown = async () => {
    console.log("Graceful shutdown...");
    io.close();
    await prisma.$disconnect();
    server.close(() => {
      process.exit(0);
    });
  };

  process.on("SIGINT", () => {
    void shutdown();
  });

  process.on("SIGTERM", () => {
    void shutdown();
  });
}

void bootstrap();
