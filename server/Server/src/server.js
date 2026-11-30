
import "dotenv/config";
import express from "express";
import cors from "cors";
import { createServer } from "http";

// Import all WebSocket servers.
import { collaborationWss } from "./collaborationSocket.js";
import { chatWss } from "./chatSocket.js";
import { notificationWss } from "./notificationSocket.js";
import { callSignalingWss } from "./callSignalingSocket.js";

// Import API routes.
import codeRoutes from "./routes/code.routes.js";
import authRoutes from "./routes/auth.routes.js";
import testRoutes from "./routes/test.routes.js";
import projectRoutes from "./routes/project.routes.js";
import fileRoutes from "./routes/file.routes.js";
import chatRoutes from "./routes/chat.routes.js";
import interviewRoutes from "./routes/interview.routes.js";
import notificationRoutes from "./routes/notification.routes.js";
import invitationRoutes from "./routes/invitation.routes.js";

const app = express();

// Allowed frontend origins.
const allowedOrigins = [
  process.env.FRONTEND_URL,
  process.env.FRONTEND_PROD_URL,
].filter(Boolean);

// CORS configuration.
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(
        new Error(`CORS blocked for origin: ${origin}`)
      );
    },
    methods: [
      "GET",
      "POST",
      "PUT",
      "PATCH",
      "DELETE",
      "OPTIONS",
    ],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
    ],
    credentials: true,
  })
);

app.use(express.json());

// API routes.
app.use("/api/code", codeRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/test", testRoutes);
app.use("/api", projectRoutes);
app.use("/api", fileRoutes);
app.use("/api", chatRoutes);
app.use("/api", interviewRoutes);
app.use("/api", notificationRoutes);
app.use("/api", invitationRoutes);

// Health check.
app.get("/", (req, res) => {
  res.json({
    message: "Code Meet API is running 🚀",
  });
});

// Create one shared HTTP server.
const server = createServer(app);

// WebSocket servers mapped to their paths.
const websocketServers = {
  "/chat": chatWss,
  "/notifications": notificationWss,
  "/signaling": callSignalingWss,
};

// Handle WebSocket upgrade requests.
server.on("upgrade", (request, socket, head) => {
  try {
    const url = new URL(
      request.url,
      "http://localhost"
    );

    const pathname = url.pathname;
    const origin = request.headers.origin;

    // Validate browser origin.
    if (origin && !allowedOrigins.includes(origin)) {
      socket.write(
        "HTTP/1.1 403 Forbidden\r\n\r\n"
      );
      socket.destroy();
      return;
    }

    // Yjs collaboration supports room names in the URL.
    const isCollaboration =
      pathname === "/collaboration" ||
      pathname.startsWith("/collaboration/");

    const wss = isCollaboration
      ? collaborationWss
      : websocketServers[pathname];

    // Reject unknown WebSocket paths.
    if (!wss) {
      socket.write(
        "HTTP/1.1 404 Not Found\r\n\r\n"
      );
      socket.destroy();
      return;
    }

    // Complete WebSocket handshake.
    wss.handleUpgrade(
      request,
      socket,
      head,
      (ws) => {
        wss.emit("connection", ws, request);
      }
    );

  } catch (error) {
    console.error(
      "WebSocket upgrade error:",
      error
    );

    socket.destroy();
  }
});

// Start the shared HTTP and WebSocket server.
const PORT = process.env.PORT || 5000;

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Code Meet server running on port ${PORT}`);
  console.log("WebSocket endpoints:");
  console.log("  /collaboration");
  console.log("  /chat");
  console.log("  /notifications");
  console.log("  /signaling");
});
