import { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";

const CHAT_URL =
  import.meta.env.VITE_CHAT_URL ||
  "ws://localhost:5000/chat";

const InterviewChat = ({ roomCode, token }) => {
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [connected, setConnected] = useState(false);
  const [participantCount, setParticipantCount] = useState(1);
  const [connectionError, setConnectionError] = useState(false);

  const socketRef = useRef(null);
  const listRef = useRef(null);

  // Establish interview chat connection.
  useEffect(() => {
    if (!roomCode || !token) {
      setConnected(false);
      return undefined;
    }

    let isActive = true;

    setConnected(false);
    setConnectionError(false);
    setMessages([]);
    setParticipantCount(1);

    const socketUrl =
      `${CHAT_URL}?interviewCode=${encodeURIComponent(roomCode)}` +
      `&token=${encodeURIComponent(token)}`;

    const socket = new WebSocket(socketUrl);

    socketRef.current = socket;

    socket.addEventListener("open", () => {
      if (!isActive) return;

      setConnected(true);
      setConnectionError(false);

      console.log("Interview chat connected");
    });

    socket.addEventListener("close", () => {
      if (!isActive) return;

      setConnected(false);
      console.log("Interview chat disconnected");
    });

    socket.addEventListener("error", (error) => {
      if (!isActive) return;

      console.error("Interview chat WebSocket error:", error);
      setConnectionError(true);
      setConnected(false);
    });

    socket.addEventListener("message", (event) => {
      if (!isActive) return;

      try {
        const payload = JSON.parse(event.data);

        if (payload.type === "presence") {
          setParticipantCount(payload.participantCount ?? 1);
          return;
        }

        if (payload.type === "chat") {
          setMessages((current) => [...current, payload]);
        }
      } catch (error) {
        console.error("Invalid interview chat message:", error);
      }
    });

    return () => {
      isActive = false;

      if (socket.readyState === WebSocket.OPEN ||
          socket.readyState === WebSocket.CONNECTING) {
        socket.close();
      }

      if (socketRef.current === socket) {
        socketRef.current = null;
      }
    };
  }, [roomCode, token]);

  // Automatically scroll to the latest message.
  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages]);

  // Send message to the interview chat server.
  const sendMessage = (event) => {
    event.preventDefault();

    const message = draft.trim();
    const socket = socketRef.current;

    if (
      !message ||
      !socket ||
      socket.readyState !== WebSocket.OPEN
    ) {
      return;
    }

    try {
      socket.send(
        JSON.stringify({
          type: "chat",
          message,
        })
      );

      setDraft("");
    } catch (error) {
      console.error("Failed to send interview message:", error);
    }
  };

  return (
    <section
      style={{
        height: "100%",
        minHeight: 0,
        background: "#0b1120",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      {/* CHAT STATUS */}

      <div
        style={{
          padding: "11px 12px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottom: "1px solid #1e293b",
        }}
      >
        <span style={{ fontSize: "12px", fontWeight: 600 }}>
          Interview messages
        </span>

        <span
          style={{
            color: connected
              ? "#34d399"
              : connectionError
              ? "#f87171"
              : "#fbbf24",
            fontSize: "11px",
          }}
        >
          {connected
            ? `Connected · ${participantCount}/2`
            : connectionError
            ? "Connection failed"
            : "Connecting..."}
        </span>
      </div>

      {/* MESSAGES */}

      <div
        ref={listRef}
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          padding: "12px",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
        }}
      >
        {messages.length === 0 ? (
          <div
            style={{
              textAlign: "center",
              color: "#64748b",
              fontSize: "12px",
              lineHeight: 1.6,
              marginTop: "25px",
            }}
          >
            {connected
              ? "No messages yet. Start the interview conversation."
              : "Waiting for chat connection..."}
          </div>
        ) : (
          messages.map((item, index) => (
            <div
              key={item.id ?? `${item.createdAt}-${index}`}
              style={{
                background: "#111827",
                border: "1px solid #1e293b",
                borderRadius: "9px",
                padding: "10px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: "8px",
                  marginBottom: "6px",
                }}
              >
                <strong
                  style={{
                    fontSize: "11px",
                    color: "#a5b4fc",
                  }}
                >
                  {item.username || "Participant"}
                </strong>

                <span
                  style={{
                    fontSize: "10px",
                    color: "#64748b",
                  }}
                >
                  {item.createdAt
                    ? new Date(item.createdAt).toLocaleTimeString(
                        [],
                        {
                          hour: "2-digit",
                          minute: "2-digit",
                        }
                      )
                    : ""}
                </span>
              </div>

              <div
                style={{
                  color: "#e2e8f0",
                  fontSize: "12px",
                  lineHeight: 1.6,
                  whiteSpace: "pre-wrap",
                  overflowWrap: "anywhere",
                }}
              >
                {item.message}
              </div>
            </div>
          ))
        )}
      </div>

      {/* MESSAGE INPUT */}

      <form
        onSubmit={sendMessage}
        style={{
          display: "flex",
          alignItems: "center",
          gap: "8px",
          padding: "10px",
          borderTop: "1px solid #1e293b",
          background: "#0f172a",
        }}
      >
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={2000}
          placeholder={
            connected ? "Message..." : "Waiting for connection..."
          }
          disabled={!connected}
          style={{
            flex: 1,
            minWidth: 0,
            padding: "10px",
            background: "#111827",
            border: "1px solid #334155",
            borderRadius: "8px",
            color: "#fff",
            outline: "none",
            fontSize: "12px",
          }}
        />

        <button
          type="submit"
          disabled={!connected || !draft.trim()}
          aria-label="Send message"
          style={{
            width: "36px",
            height: "36px",
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "#4f46e5",
            border: "none",
            borderRadius: "8px",
            color: "white",
            cursor: "pointer",
            opacity: !connected || !draft.trim() ? 0.5 : 1,
          }}
        >
          <Send size={16} />
        </button>
      </form>
    </section>
  );
};

export default InterviewChat;