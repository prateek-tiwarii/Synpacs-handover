import type { Server as HttpServer } from "http";
import { Server as IOServer, type Socket } from "socket.io";
import jwt from "jsonwebtoken";

let io: IOServer | null = null;

export const initSocketServer = (httpServer: HttpServer): IOServer => {
  if (io) return io;

  io = new IOServer(httpServer, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"],
    },
  });

  // Auth handshake: client must send a JWT either via auth.token or query.token.
  // Each user gets their own room (`user:<userId>`) so the worker can address them directly.
  io.use((socket: Socket, next) => {
    try {
      const token =
        (socket.handshake.auth as any)?.token ||
        (socket.handshake.query as any)?.token;

      if (!token || typeof token !== "string") {
        return next(new Error("Unauthorized: missing token"));
      }

      const decoded = jwt.verify(token, process.env.JWT_SECRET as string) as {
        userId: string;
      };
      (socket.data as any).userId = decoded.userId;
      next();
    } catch (err) {
      next(new Error("Unauthorized: invalid token"));
    }
  });

  io.on("connection", (socket: Socket) => {
    const userId = (socket.data as any).userId as string;
    socket.join(`user:${userId}`);
  });

  return io;
};

export const getIO = (): IOServer | null => io;

export const emitToUser = (userId: string, event: string, payload: any) => {
  if (!io) return;
  io.to(`user:${userId}`).emit(event, payload);
};
