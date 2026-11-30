
import { WebSocketServer, WebSocket } from "ws";
import jwt from "jsonwebtoken";
import { db } from "./prisma/db.js";

// Shared HTTP server handles the actual network port.
// Main server routes /chat connections to this WebSocket server.
export const chatWss = new WebSocketServer({
  noServer: true,
  maxPayload: 64 * 1024,
});

// Interview rooms:
// interviewCode -> userId -> Set of WebSocket connections
const rooms = new Map();

chatWss.on("error", (error) => {
  console.error("Interview chat WebSocket error:", error);
});

chatWss.on("connection", async (socket, request) => {
  let interviewCode = null;
  let userId = null;
  let room = null;

  try {
    const url = new URL(request.url, "http://localhost");

    interviewCode = String(
      url.searchParams.get("interviewCode") ?? ""
    )
      .trim()
      .toUpperCase();

    const token = url.searchParams.get("token");

    // Validate connection details.
    if (!interviewCode || !token) {
      throw new Error("Missing interview code or token");
    }

    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is not configured");
    }

    // Authenticate user.
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    userId = Number(decoded.userId ?? decoded.id);

    if (!Number.isInteger(userId) || userId <= 0) {
      throw new Error("Invalid user authentication");
    }

    // Verify interview exists.
    const session = await db.orm.public.InterviewSession
      .where({ roomCode: interviewCode })
      .first();

    if (!session) {
      throw new Error("Interview room not found");
    }

    // Verify user is an interview participant.
    const isParticipant = [
      session.interviewerId,
      session.candidateId,
    ].includes(userId);

    if (!isParticipant) {
      throw new Error("Not an interview participant");
    }

    if (session.status === "COMPLETED") {
      throw new Error("This interview has ended");
    }

    // Check whether socket is still connected.
    if (socket.readyState !== WebSocket.OPEN) {
      return;
    }

    // Create room if it does not exist.
    if (!rooms.has(interviewCode)) {
      rooms.set(interviewCode, new Map());
    }

    room = rooms.get(interviewCode);

    // Maximum two unique participants.
    if (!room.has(userId) && room.size >= 2) {
      socket.close(1008, "Interview room is full");
      return;
    }

    // Register participant.
    if (!room.has(userId)) {
      room.set(userId, new Set());
    }

    room.get(userId).add(socket);

    socket.userId = userId;
    socket.interviewCode = interviewCode;

    console.log(
      `Interview chat connected: user ${userId}, room ${interviewCode}`
    );

    // Broadcast message to all room participants.
    const broadcast = (payload) => {
      if (!room) return;

      const message = JSON.stringify(payload);

      for (const sockets of room.values()) {
        for (const client of sockets) {
          if (client.readyState === WebSocket.OPEN) {
            client.send(message);
          }
        }
      }
    };

    // Notify participants about current presence.
    broadcast({
      type: "presence",
      participantCount: room.size,
    });

    // Handle incoming chat messages.
    socket.on("message", (raw) => {
      let payload;

      try {
        payload = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (
        !payload ||
        payload.type !== "chat" ||
        typeof payload.message !== "string"
      ) {
        return;
      }

      const message = payload.message.trim().slice(0, 2000);

      if (!message) return;

      broadcast({
        type: "chat",
        id: `${Date.now()}-${userId}`,
        userId,
        username: String(
          decoded.username ??
          decoded.name ??
          `User ${userId}`
        ),
        message,
        createdAt: new Date().toISOString(),
      });
    });

    // Handle disconnection.
    socket.on("close", () => {
      const activeRoom = rooms.get(interviewCode);

      if (!activeRoom) return;

      const userSockets = activeRoom.get(userId);

      userSockets?.delete(socket);

      // Remove participant only when all their connections close.
      if (userSockets?.size === 0) {
        activeRoom.delete(userId);
      }

      // Remove empty room.
      if (activeRoom.size === 0) {
        rooms.delete(interviewCode);
        console.log(
          `Interview chat room closed: ${interviewCode}`
        );
        return;
      }

      // Notify remaining participants.
      const presenceMessage = JSON.stringify({
        type: "presence",
        participantCount: activeRoom.size,
      });

      for (const sockets of activeRoom.values()) {
        for (const client of sockets) {
          if (client.readyState === WebSocket.OPEN) {
            client.send(presenceMessage);
          }
        }
      }

      console.log(
        `Interview chat disconnected: user ${userId}, room ${interviewCode}`
      );
    });

    socket.on("error", (error) => {
      console.error(
        `Interview chat client error (user ${userId}):`,
        error.message
      );
    });

  } catch (error) {
    console.warn(
      "Interview chat connection rejected:",
      error.message
    );

    if (socket.readyState === WebSocket.OPEN) {
      socket.close(1008, "Invalid interview connection");
    }
  }
});

console.log("Interview chat WebSocket initialized");
