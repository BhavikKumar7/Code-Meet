import { WebSocketServer, WebSocket } from "ws";
import jwt from "jsonwebtoken";
import { db } from "./prisma/db.js";

const PORT = Number(process.env.CALL_SIGNALING_PORT || 1237);

const MAX_PROJECT_PARTICIPANTS = 4;
const MAX_INTERVIEW_PARTICIPANTS = 2;

const rooms = new Map();

// Send a message to one connected client.
const send = (socket, data) => {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(data));
  }
};

// Broadcast a message to all participants except the sender.
const broadcast = (room, data, excludedSocket = null) => {
  for (const sockets of room.values()) {
    for (const client of sockets) {
      if (client !== excludedSocket) {
        send(client, data);
      }
    }
  }
};

// Verify whether a user can access a particular call room.
const verifyRoomAccess = async ({
  roomType,
  roomId,
  userId,
}) => {
  // PROJECT CALL
  if (roomType === "project") {
    const projectId = Number(roomId);

    if (!Number.isInteger(projectId) || projectId <= 0) {
      throw new Error("Invalid project ID");
    }

    const membership =
      await db.orm.public.ProjectMember
        .where({ projectId, userId })
        .first();

    if (!membership) {
      throw new Error("You are not a member of this project");
    }

    return {
      roomKey: `project:${projectId}`,
      maxParticipants: MAX_PROJECT_PARTICIPANTS,
    };
  }

  // INTERVIEW CALL
  if (roomType === "interview") {
    const code = roomId.trim().toUpperCase();

    if (!/^[A-F0-9]{8}$/.test(code)) {
      throw new Error("Invalid interview room code");
    }

    const session =
      await db.orm.public.InterviewSession
        .where({ roomCode: code })
        .first();

    if (!session) {
      throw new Error("Interview room not found");
    }

    const isParticipant = [
      session.interviewerId,
      session.candidateId,
    ].includes(userId);

    if (!isParticipant) {
      throw new Error("You are not an interview participant");
    }

    if (session.status === "COMPLETED") {
      throw new Error("This interview has ended");
    }

    return {
      roomKey: `interview:${code}`,
      maxParticipants: MAX_INTERVIEW_PARTICIPANTS,
    };
  }

  throw new Error("Invalid room type");
};

// Get all connected participant IDs except current user.
const getPeerIds = (room, userId) => {
  return [...room.keys()].filter(
    (id) => id !== userId
  );
};

const wss = new WebSocketServer({
  port: PORT,
  maxPayload: 1024 * 1024,
});

wss.on("connection", async (socket, request) => {
  let roomKey = null;
  let userId = null;

  try {
    const url = new URL(
      request.url,
      `http://localhost:${PORT}`
    );

    const token = url.searchParams.get("token");

    const roomType = String(
      url.searchParams.get("roomType") || ""
    ).toLowerCase();

    const roomId = String(
      url.searchParams.get("roomId") || ""
    ).trim();

    if (!token || !roomType || !roomId) {
      throw new Error("Missing connection details");
    }

    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is not configured");
    }

    // Authenticate user.
    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET
    );

    userId = Number(decoded.userId ?? decoded.id);

    if (!Number.isInteger(userId) || userId <= 0) {
      throw new Error("Invalid user authentication");
    }

    // Verify database permissions.
    const access = await verifyRoomAccess({
      roomType,
      roomId,
      userId,
    });

    if (socket.readyState !== WebSocket.OPEN) {
      return;
    }

    roomKey = access.roomKey;

    // Create room if it does not exist.
    if (!rooms.has(roomKey)) {
      rooms.set(roomKey, new Map());
    }

    const room = rooms.get(roomKey);

    // Enforce participant limit.
    if (
      !room.has(userId) &&
      room.size >= access.maxParticipants
    ) {
      send(socket, {
        type: "error",
        code: "ROOM_FULL",
        message: "Call room has reached its participant limit",
      });

      socket.close(1008, "Room full");
      return;
    }

    // Get existing peers before adding current user.
    const existingPeers = getPeerIds(room, userId);

    if (!room.has(userId)) {
      room.set(userId, new Set());
    }

    room.get(userId).add(socket);

    socket.callRoomKey = roomKey;
    socket.callUserId = userId;

    // Notify joining participant.
    send(socket, {
      type: "room-joined",
      roomType,
      roomId,
      selfId: userId,
      peers: existingPeers,
      participantCount: room.size,
      maxParticipants: access.maxParticipants,
    });

    // Notify existing participants.
    broadcast(
      room,
      {
        type: "peer-joined",
        userId,
        participantCount: room.size,
      },
      socket
    );

    // Receive WebRTC signaling messages.
    socket.on("message", (raw) => {
      let payload;

      try {
        payload = JSON.parse(raw.toString());
      } catch {
        send(socket, {
          type: "error",
          code: "INVALID_JSON",
          message: "Invalid JSON message",
        });
        return;
      }

      if (!payload || payload.type !== "signal") {
        return;
      }

      const targetUserId = Number(payload.targetUserId);
      const signalType = payload.signalType;

      const allowedTypes = [
        "offer",
        "answer",
        "ice-candidate",
      ];

      if (
        !Number.isInteger(targetUserId) ||
        !allowedTypes.includes(signalType)
      ) {
        send(socket, {
          type: "error",
          code: "INVALID_SIGNAL",
          message: "Invalid signaling request",
        });
        return;
      }

      if (
        targetUserId === userId ||
        !room.has(targetUserId)
      ) {
        send(socket, {
          type: "error",
          code: "PEER_NOT_FOUND",
          message: "Participant is not connected",
        });
        return;
      }

      const signal = payload.signal;

      if (
        !signal ||
        typeof signal !== "object" ||
        Array.isArray(signal)
      ) {
        send(socket, {
          type: "error",
          code: "INVALID_SIGNAL",
          message: "Signal data is required",
        });
        return;
      }

      // Forward signal only to the intended participant.
      for (const peerSocket of room.get(targetUserId)) {
        send(peerSocket, {
          type: "signal",
          signalType,
          fromUserId: userId,
          signal,
        });
      }
    });

    // Handle participant disconnection.
    socket.on("close", () => {
      const activeRoom = rooms.get(roomKey);

      if (!activeRoom) return;

      const userSockets = activeRoom.get(userId);

      userSockets?.delete(socket);

      // Remove user only after all their tabs disconnect.
      if (userSockets?.size === 0) {
        activeRoom.delete(userId);

        if (activeRoom.size === 0) {
          rooms.delete(roomKey);
        } else {
          broadcast(activeRoom, {
            type: "peer-left",
            userId,
            participantCount: activeRoom.size,
          });
        }
      }
    });

    socket.on("error", (error) => {
      console.error(
        "Call signaling client error:",
        error.message
      );
    });

  } catch (error) {
    console.warn(
      "Call connection rejected:",
      error.message
    );

    send(socket, {
      type: "error",
      code: "UNAUTHORIZED",
      message: error.message || "Connection rejected",
    });

    socket.close(1008, "Invalid call connection");
  }
});

wss.on("listening", () => {
  console.log(
    `WebRTC signaling server running on ws://localhost:${PORT}`
  );
});

wss.on("error", (error) => {
  console.error("WebRTC signaling server error:", error);
});

export { wss as callSignalingWss };
