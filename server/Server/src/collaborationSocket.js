import { WebSocketServer } from "ws";
import { setupWSConnection } from "y-websocket/bin/utils";

export const collaborationWss = new WebSocketServer({
  noServer: true,
  maxPayload: 10 * 1024 * 1024,
});

collaborationWss.on("connection", (socket, request) => {
  try {
    setupWSConnection(socket, request);
  } catch (error) {
    console.error("Yjs collaboration connection error:", error);

    socket.close(1011, "Collaboration connection failed");
  }
});

collaborationWss.on("error", (error) => {
  console.error("Yjs WebSocket server error:", error);
});

console.log("Yjs collaboration WebSocket initialized");
