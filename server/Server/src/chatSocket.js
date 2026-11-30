import { WebSocketServer } from "ws";
import jwt from "jsonwebtoken";
import { db } from "./prisma/db.js";

const chatWss = new WebSocketServer({ port: 1235 });
chatWss.on("listening", () => {
  console.log("Interview chat WebSocket listening on port 1235");
});

chatWss.on("error", (error) => {
  console.error("Interview chat WebSocket error:", error);
});
const rooms = new Map();

chatWss.on("connection", async (socket, request) => {
  const url = new URL(request.url, "http://localhost:1235");
  const interviewCode = String(url.searchParams.get("interviewCode") ?? "").trim().toUpperCase();
  const token = url.searchParams.get("token");

  try {
    if (!interviewCode || !token) throw new Error("Missing interview code or token");
    const user = jwt.verify(token, process.env.JWT_SECRET);
    const userId = Number(user.userId ?? user.id);
    const session = await db.orm.public.InterviewSession.where({ roomCode: interviewCode }).first();
    if (!session || ![session.interviewerId, session.candidateId].includes(userId)) {
      socket.close(1008, "Not an interview participant");
      return;
    }

    if (!rooms.has(interviewCode)) rooms.set(interviewCode, new Map());
    const room = rooms.get(interviewCode);
    if (!room.has(userId) && room.size >= 2) {
      socket.close(1008, "Interview room is full");
      return;
    }

    socket.userId = userId;
    socket.interviewCode = interviewCode;
    if (!room.has(userId)) room.set(userId, new Set());
    room.get(userId).add(socket);

    const broadcast = (payload) => {
      const message = JSON.stringify(payload);
      for (const sockets of room.values()) {
        for (const client of sockets) {
          if (client.readyState === 1) client.send(message);
        }
      }
    };

    broadcast({ type: "presence", participantCount: room.size });
    socket.on("message", (raw) => {
      let payload;
      try { payload = JSON.parse(raw.toString()); } catch { return; }
      if (payload.type !== "chat" || typeof payload.message !== "string") return;
      const message = payload.message.trim().slice(0, 2000);
      if (!message) return;
      broadcast({
        type: "chat",
        id: `${Date.now()}-${userId}`,
        userId,
        username: String(user.username ?? user.name ?? `User ${userId}`),
        message,
        createdAt: new Date().toISOString(),
      });
    });

    socket.on("close", () => {
      const activeRoom = rooms.get(interviewCode);
      const sockets = activeRoom?.get(userId);
      sockets?.delete(socket);
      if (sockets?.size === 0) activeRoom.delete(userId);
      if (activeRoom?.size === 0) rooms.delete(interviewCode);
      else if (activeRoom) {
        const message = JSON.stringify({ type: "presence", participantCount: activeRoom.size });
        for (const userSockets of activeRoom.values()) {
          for (const client of userSockets) if (client.readyState === 1) client.send(message);
        }
      }
    });
  } catch (error) {
    console.warn("Interview chat connection rejected:", error?.message);
    socket.close(1008, "Invalid interview connection");
  }
});

console.log("Interview chat WebSocket running on ws://localhost:1235");
