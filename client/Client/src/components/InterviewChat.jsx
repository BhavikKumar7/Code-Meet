import { useEffect, useRef, useState } from "react";
import { MessageCircle, Send } from "lucide-react";

const InterviewChat = ({ roomCode, token }) => {
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [connected, setConnected] = useState(false);
  const [participantCount, setParticipantCount] = useState(1);
  const socketRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    if (!roomCode || !token) return undefined;
    const socket = new WebSocket(
      `ws://localhost:1235/?interviewCode=${encodeURIComponent(roomCode)}&token=${encodeURIComponent(token)}`
    );
    socketRef.current = socket;
    socket.addEventListener("open", () => setConnected(true));
    socket.addEventListener("close", () => setConnected(false));
    socket.addEventListener("message", (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload.type === "presence") setParticipantCount(payload.participantCount);
        if (payload.type === "chat") setMessages((current) => [...current, payload]);
      } catch (error) {
        console.error("Invalid interview chat message", error);
      }
    });
    return () => {
      socket.close();
      socketRef.current = null;
    };
  }, [roomCode, token]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages]);

  const sendMessage = (event) => {
    event.preventDefault();
    const message = draft.trim();
    if (!message || socketRef.current?.readyState !== WebSocket.OPEN) return;
    socketRef.current.send(JSON.stringify({ type: "chat", message }));
    setDraft("");
  };

  return (
    <section style={{ background: "#111827", border: "1px solid #1f2937", borderRadius: 14, padding: 18, display: "flex", flexDirection: "column", minHeight: 300 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 14 }}>
        <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8 }}><MessageCircle size={18} /> Interview chat</h3>
        <span style={{ color: connected ? "#34d399" : "#fbbf24", fontSize: 12 }}>{connected ? `Connected · ${participantCount}/2` : "Connecting…"}</span>
      </div>
      <div ref={listRef} style={{ flex: 1, minHeight: 170, maxHeight: 300, overflowY: "auto", display: "flex", flexDirection: "column", gap: 10, marginBottom: 12 }}>
        {messages.length === 0 ? <p style={{ color: "#94a3b8", fontSize: 13 }}>Messages sent here are visible to both interview participants.</p> : messages.map((item) => (
          <div key={item.id} style={{ background: "#0f172a", borderRadius: 8, padding: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 4 }}>
              <strong style={{ fontSize: 12, color: "#a5b4fc" }}>{item.username}</strong>
              <span style={{ fontSize: 11, color: "#64748b" }}>{new Date(item.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
            </div>
            <div style={{ color: "#e2e8f0", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{item.message}</div>
          </div>
        ))}
      </div>
      <form onSubmit={sendMessage} style={{ display: "flex", gap: 8 }}>
        <input value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={2000} placeholder="Send a message…" style={{ flex: 1, minWidth: 0, padding: "10px 12px", background: "#0f172a", border: "1px solid #334155", borderRadius: 8, color: "#fff" }} />
        <button type="submit" disabled={!connected || !draft.trim()} aria-label="Send message" style={{ padding: "10px 12px", background: "#4f46e5", border: 0, borderRadius: 8, color: "white", cursor: "pointer" }}><Send size={16} /></button>
      </form>
    </section>
  );
};

export default InterviewChat;
