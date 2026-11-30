import { WebSocketServer, WebSocket } from "ws";
import jwt from "jsonwebtoken";
import { db } from "./prisma/db.js";

export const callSignalingWss = new WebSocketServer({
  noServer: true,
  maxPayload: 1024 * 1024,
});

const MAX_PROJECT_PARTICIPANTS = 4;
const MAX_INTERVIEW_PARTICIPANTS = 2;

const MAX_SDP_LENGTH = 256 * 1024;
const MAX_ICE_CANDIDATE_LENGTH = 10 * 1024;

// roomKey -> userId -> Set of WebSocket connections
const rooms = new Map();

const send = (socket, data) => {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(data));
  }
};

const sendError = (socket, code, message) => {
  send(socket, {
    type: "error",
    code,
    message,
  });
};

const broadcast = (room, data, excludedSocket = null) => {
  for (const sockets of room.values()) {
    for (const client of sockets) {
      if (client !== excludedSocket) {
        send(client, data);
      }
    }
  }
};

const verifyRoomAccess = async ({
  roomType,
  roomId,
  userId,
}) => {
  if (roomType === "project") {
    const projectId = Number(roomId);

    if (!Number.isSafeInteger(projectId) || projectId <= 0) {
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
    ].some((id) => Number(id) === userId);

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

const getPeerIds = (room, userId) => {
  return [...room.keys()].filter((id) => id !== userId);
};

// Validate SDP and ICE payloads before forwarding.
const validateSignal = (signalType, signal) => {
  if (
    !signal ||
    typeof signal !== "object" ||
    Array.isArray(signal)
  ) {
    return false;
  }

  if (signalType === "offer" || signalType === "answer") {
    return (
      signal.type === signalType &&
      typeof signal.sdp === "string" &&
      signal.sdp.length > 0 &&
      signal.sdp.length <= MAX_SDP_LENGTH
    );
  }

  if (signalType === "ice-candidate") {
    return (
      typeof signal.candidate === "string" &&
      signal.candidate.length <= MAX_ICE_CANDIDATE_LENGTH
    );
  }

  return false;
};

callSignalingWss.on("error", (error) => {
  console.error("WebRTC signaling server error:", error);
});

callSignalingWss.on("connection", async (socket, request) => {
  let roomKey = null;
  let userId = null;

  try {
    const url = new URL(request.url, "http://localhost");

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

    userId = Number(
      decoded.userId ?? decoded.id ?? decoded.sub
    );

    if (!Number.isSafeInteger(userId) || userId <= 0) {
      throw new Error("Invalid user authentication");
    }

    // Verify room permissions.
    const access = await verifyRoomAccess({
      roomType,
      roomId,
      userId,
    });

    // Client may disconnect during database verification.
    if (socket.readyState !== WebSocket.OPEN) {
      return;
    }

    roomKey = access.roomKey;

    if (!rooms.has(roomKey)) {
      rooms.set(roomKey, new Map());
    }

    const room = rooms.get(roomKey);

    // Enforce participant limit using unique users.
    if (
      !room.has(userId) &&
      room.size >= access.maxParticipants
    ) {
      sendError(
        socket,
        "ROOM_FULL",
        "Call room has reached its participant limit"
      );

      socket.close(1008, "Room full");
      return;
    }

    // Allow only one active signaling connection per user per room.
    const existingSockets = room.get(userId);

    if (existingSockets) {
      for (const oldSocket of existingSockets) {
        oldSocket.isActiveCallSocket = false;

        if (
          oldSocket.readyState === WebSocket.OPEN ||
          oldSocket.readyState === WebSocket.CONNECTING
        ) {
          oldSocket.close(4001, "Replaced by a newer connection");
        }
      }

      existingSockets.clear();
    }

    // Capture existing participants before adding this user.
    const existingPeers = getPeerIds(room, userId);

    if (!room.has(userId)) {
      room.set(userId, new Set());
    }

    room.get(userId).add(socket);

    socket.callRoomKey = roomKey;
    socket.callUserId = userId;
    socket.isActiveCallSocket = true;

    // Tell the joining client about existing participants.
    send(socket, {
      type: "room-joined",
      roomType,
      roomId,
      selfId: userId,
      peers: existingPeers,
      participantCount: room.size,
      maxParticipants: access.maxParticipants,
    });

    // Notify existing participants only when this is a new user.
    if (!existingSockets) {
      broadcast(
        room,
        {
          type: "peer-joined",
          userId,
          participantCount: room.size,
        },
        socket
      );
    }

    socket.on("message", (raw) => {
      if (!socket.isActiveCallSocket) {
        return;
      }

      let payload;

      try {
        payload = JSON.parse(raw.toString());
      } catch {
        sendError(
          socket,
          "INVALID_JSON",
          "Invalid JSON message"
        );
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
        !Number.isSafeInteger(targetUserId) ||
        !allowedTypes.includes(signalType)
      ) {
        sendError(
          socket,
          "INVALID_SIGNAL",
          "Invalid signaling request"
        );
        return;
      }

      if (
        targetUserId === userId ||
        !room.has(targetUserId)
      ) {
        sendError(
          socket,
          "PEER_NOT_FOUND",
          "Participant is not connected"
        );
        return;
      }

      if (!validateSignal(signalType, payload.signal)) {
        sendError(
          socket,
          "INVALID_SIGNAL",
          "Invalid signaling data"
        );
        return;
      }

      // Forward only to the intended participant.
      for (const peerSocket of room.get(targetUserId)) {
        send(peerSocket, {
          type: "signal",
          signalType,
          fromUserId: userId,
          signal: payload.signal,
        });
      }
    });

    socket.on("close", () => {
      const activeRoom = rooms.get(roomKey);

      if (!activeRoom) {
        return;
      }

      const userSockets = activeRoom.get(userId);

      if (!userSockets) {
        return;
      }

      userSockets.delete(socket);

      // Keep the user in the room while another socket remains.
      if (userSockets.size === 0) {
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

      console.log(
        `Call participant disconnected: user ${userId}, room ${roomKey}`
      );
    });

    socket.on("error", (error) => {
      console.error(
        `Call signaling client error (user ${userId}):`,
        error.message
      );
    });

    console.log(
      `Call participant connected: user ${userId}, room ${roomKey}`
    );
  } catch (error) {
    console.warn(
      "Call connection rejected:",
      error.message
    );

    sendError(
      socket,
      "UNAUTHORIZED",
      error.message || "Connection rejected"
    );

    if (
      socket.readyState === WebSocket.OPEN ||
      socket.readyState === WebSocket.CONNECTING
    ) {
      socket.close(1008, "Invalid call connection");
    }
  }
});

console.log("WebRTC signaling WebSocket initialized");