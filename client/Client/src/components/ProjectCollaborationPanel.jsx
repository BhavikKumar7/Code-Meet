import { useCallback, useEffect, useRef, useState } from "react";
import {
  MessageSquare,
  Users,
  Send,
  PanelRightClose,
  Circle,
  Shield,
  RefreshCw,
  PhoneCall,
} from "lucide-react";

import VideoCallRoom from "./VideoCallRoom";

import {
  getProjectMessages,
  sendProjectMessage,
} from "../services/chatApi";

import {
  getProjectMembers,
} from "../services/memberApi";

const panelButtonStyle = (active) => ({
  flex: 1,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: "7px",
  padding: "10px 8px",
  border: "none",
  borderBottom: active
    ? "2px solid #818cf8"
    : "2px solid transparent",
  background: active ? "#172033" : "transparent",
  color: active ? "#e0e7ff" : "#94a3b8",
  fontSize: "12px",
  fontWeight: 600,
  cursor: "pointer",
});

const ProjectCollaborationPanel = ({
  projectId,
  token,
  collaboratorCount = 0,
  activeUsers = [],
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState("chat");

  const [messages, setMessages] = useState([]);
  const [members, setMembers] = useState([]);

  const [message, setMessage] = useState("");

  const [loadingMessages, setLoadingMessages] = useState(true);
  const [loadingMembers, setLoadingMembers] = useState(true);

  const [sending, setSending] = useState(false);

  const [chatError, setChatError] = useState("");
  const [membersError, setMembersError] = useState("");

  const messagesEndRef = useRef(null);
  const messagesContainerRef = useRef(null);

  // Prevent outdated API responses from overwriting newer data.
  const messagesRequestRef = useRef(0);
  const membersRequestRef = useRef(0);

  // Track whether the user is already near the bottom of the chat.
  const shouldAutoScrollRef = useRef(true);

  // Check whether a project member is currently online.
  const isMemberOnline = useCallback(
    (member) => {
      const user = member.user || member.User || {};

      const memberUserId =
        user.id ??
        user.userId ??
        member.userId ??
        ((!member.user && !member.User) ? member.id : null);

      if (memberUserId == null) return false;

      return activeUsers.some((activeUser) => {
        const activeUserId =
          activeUser.id ??
          activeUser.userId;

        return (
          activeUserId != null &&
          String(activeUserId) === String(memberUserId)
        );
      });
    },
    [activeUsers]
  );

  // Fetch project messages.
  const loadMessages = useCallback(
    async (showLoading = false) => {
      const requestId = ++messagesRequestRef.current;

      if (!projectId || !token) {
        setMessages([]);
        setLoadingMessages(false);
        setChatError("");
        return;
      }

      if (showLoading) {
        setLoadingMessages(true);
      }

      try {
        const result = await getProjectMessages(projectId, token);

        if (requestId !== messagesRequestRef.current) return;

        const nextMessages = Array.isArray(result) ? result : [];

        setMessages(nextMessages);
        setChatError("");
      } catch (error) {
        if (requestId !== messagesRequestRef.current) return;

        console.error("Failed to load project messages:", error);

        setChatError(
          error.response?.data?.message ||
            "Unable to load project chat."
        );
      } finally {
        if (requestId === messagesRequestRef.current && showLoading) {
          setLoadingMessages(false);
        }
      }
    },
    [projectId, token]
  );

  // Fetch project members.
  const loadMembers = useCallback(async () => {
    const requestId = ++membersRequestRef.current;

    if (!projectId || !token) {
      setMembers([]);
      setLoadingMembers(false);
      setMembersError("");
      return;
    }

    setLoadingMembers(true);
    setMembersError("");

    try {
      const result = await getProjectMembers(projectId, token);

      if (requestId !== membersRequestRef.current) return;

      setMembers(Array.isArray(result) ? result : []);
    } catch (error) {
      if (requestId !== membersRequestRef.current) return;

      console.error("Failed to load project members:", {
        status: error.response?.status,
        data: error.response?.data,
        message: error.message,
      });

      setMembersError(
        error.response?.data?.message ||
          "Unable to load project members."
      );
    } finally {
      if (requestId === membersRequestRef.current) {
        setLoadingMembers(false);
      }
    }
  }, [projectId, token]);

  // Initial loading and periodic chat refresh.
  useEffect(() => {
    setMessages([]);
    setMembers([]);

    setChatError("");
    setMembersError("");

    shouldAutoScrollRef.current = true;

    loadMessages(true);
    loadMembers();

    // Refresh chat history every five seconds.
    const intervalId = window.setInterval(() => {
      loadMessages(false);
    }, 5000);

    return () => {
      window.clearInterval(intervalId);

      // Invalidate pending requests when switching projects/unmounting.
      messagesRequestRef.current++;
      membersRequestRef.current++;
    };
  }, [loadMessages, loadMembers]);

  // Track whether the user is near the bottom of the chat.
  const handleMessagesScroll = () => {
    const container = messagesContainerRef.current;

    if (!container) return;

    const distanceFromBottom =
      container.scrollHeight -
      container.scrollTop -
      container.clientHeight;

    shouldAutoScrollRef.current = distanceFromBottom < 100;
  };

  // Scroll only when the user was already near the bottom.
  useEffect(() => {
    if (!shouldAutoScrollRef.current) return;

    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "end",
    });
  }, [messages]);

  // Send a project message.
  const handleSend = async () => {
    const trimmedMessage = message.trim();

    if (!trimmedMessage || sending) return;

    if (!projectId || !token) {
      setChatError("Project or authentication information is missing.");
      return;
    }

    setSending(true);
    setChatError("");

    try {
      const created = await sendProjectMessage(
        projectId,
        trimmedMessage,
        token
      );

      if (created) {
        setMessages((current) => {
          const alreadyExists = current.some(
            (item) =>
              item.id != null &&
              created.id != null &&
              String(item.id) === String(created.id)
          );

          if (alreadyExists) return current;

          return [...current, created];
        });
      } else {
        await loadMessages(false);
      }

      setMessage("");
      shouldAutoScrollRef.current = true;
    } catch (error) {
      console.error("Failed to send project message:", error);

      setChatError(
        error.response?.data?.message ||
          "Message could not be sent."
      );
    } finally {
      setSending(false);
    }
  };

  // Send message using Enter; Shift + Enter inserts a new line.
  const handleKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      handleSend();
    }
  };

  // Get member display name.
  const getMemberName = (member) => {
    const user = member.user || member.User || {};

    return (
      user.username ||
      user.name ||
      user.fullName ||
      member.username ||
      user.email ||
      (member.userId
        ? `User #${member.userId}`
        : `Member #${member.id}`)
    );
  };

  return (
    <aside
      aria-label="Project collaboration panel"
      style={{
        width: "320px",
        minWidth: "280px",
        maxWidth: "40vw",
        flexShrink: 0,
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
        background: "#0b1120",
        borderLeft: "1px solid #1e293b",
        color: "#e2e8f0",
      }}
    >
      {/* HEADER */}
      <div
        style={{
          height: "48px",
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 12px",
          borderBottom: "1px solid #1e293b",
          background: "#0f172a",
        }}
      >
        <div style={{ fontSize: "13px", fontWeight: 700 }}>
          Collaboration
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span
            title="People currently detected by the editor presence system"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
              color: "#86efac",
              fontSize: "11px",
            }}
          >
            <Circle size={7} fill="#22c55e" color="#22c55e" />
            {collaboratorCount} active
          </span>

          <button
            type="button"
            onClick={onClose}
            title="Collapse collaboration panel"
            aria-label="Collapse collaboration panel"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              border: "none",
              background: "transparent",
              color: "#94a3b8",
              cursor: "pointer",
              padding: "5px",
            }}
          >
            <PanelRightClose size={17} />
          </button>
        </div>
      </div>

      {/* TABS */}
      <div
        style={{
          display: "flex",
          flexShrink: 0,
          borderBottom: "1px solid #1e293b",
        }}
      >
        <button
          type="button"
          style={panelButtonStyle(activeTab === "chat")}
          onClick={() => setActiveTab("chat")}
          aria-pressed={activeTab === "chat"}
        >
          <MessageSquare size={15} />
          Chat
        </button>

        <button
          type="button"
          style={panelButtonStyle(activeTab === "call")}
          onClick={() => setActiveTab("call")}
          aria-pressed={activeTab === "call"}
        >
          <PhoneCall size={15} />
          Call
        </button>

        <button
          type="button"
          style={panelButtonStyle(activeTab === "members")}
          onClick={() => setActiveTab("members")}
          aria-pressed={activeTab === "members"}
        >
          <Users size={15} />
          Members ({members.length})
        </button>
      </div>

      {/* CHAT TAB */}
      {activeTab === "chat" ? (
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div
            style={{
              padding: "10px 12px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              color: "#64748b",
              fontSize: "11px",
              borderBottom: "1px solid #172033",
            }}
          >
            <span>Project messages</span>

            <button
              type="button"
              onClick={() => loadMessages(true)}
              disabled={loadingMessages}
              title="Refresh messages"
              aria-label="Refresh messages"
              style={{
                background: "transparent",
                border: 0,
                color: "#94a3b8",
                cursor: loadingMessages ? "wait" : "pointer",
              }}
            >
              <RefreshCw size={13} />
            </button>
          </div>

          <div
            ref={messagesContainerRef}
            onScroll={handleMessagesScroll}
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: "auto",
              padding: "12px",
            }}
          >
            {loadingMessages ? (
              <p style={{ color: "#64748b", fontSize: "12px" }}>
                Loading messages…
              </p>
            ) : messages.length === 0 ? (
              <div
                style={{
                  padding: "30px 8px",
                  textAlign: "center",
                  color: "#64748b",
                  fontSize: "12px",
                  lineHeight: 1.6,
                }}
              >
                No messages yet. Start the conversation.
              </div>
            ) : (
              messages.map((item, index) => {
                const user = item.user || item.User || {};

                const author =
                  user.username ||
                  user.name ||
                  user.fullName ||
                  user.email ||
                  (item.userId
                    ? `User #${item.userId}`
                    : "Project member");

                return (
                  <div
                    key={item.id ?? `${item.createdAt}-${index}`}
                    style={{
                      display: "flex",
                      gap: "8px",
                      marginBottom: "15px",
                    }}
                  >
                    <div
                      style={{
                        width: "28px",
                        height: "28px",
                        flexShrink: 0,
                        borderRadius: "50%",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        background: "#312e81",
                        color: "#c7d2fe",
                        fontSize: "11px",
                        fontWeight: 700,
                      }}
                    >
                      {author.slice(0, 1).toUpperCase()}
                    </div>

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "baseline",
                          gap: "6px",
                          marginBottom: "4px",
                        }}
                      >
                        <span
                          style={{
                            color: "#e2e8f0",
                            fontSize: "11px",
                            fontWeight: 700,
                          }}
                        >
                          {author}
                        </span>

                        {item.createdAt && (
                          <span
                            style={{
                              color: "#475569",
                              fontSize: "10px",
                            }}
                          >
                            {new Date(item.createdAt).toLocaleTimeString(
                              [],
                              {
                                hour: "2-digit",
                                minute: "2-digit",
                              }
                            )}
                          </span>
                        )}
                      </div>

                      <div
                        style={{
                          color: "#cbd5e1",
                          fontSize: "12px",
                          lineHeight: 1.5,
                          whiteSpace: "pre-wrap",
                          overflowWrap: "anywhere",
                        }}
                      >
                        {item.message}
                      </div>
                    </div>
                  </div>
                );
              })
            )}

            <div ref={messagesEndRef} />
          </div>

          {chatError && (
            <div
              role="alert"
              style={{
                padding: "8px 12px",
                color: "#fca5a5",
                fontSize: "11px",
              }}
            >
              {chatError}
            </div>
          )}

          {/* MESSAGE INPUT */}
          <div
            style={{
              padding: "10px",
              borderTop: "1px solid #1e293b",
              display: "flex",
              alignItems: "flex-end",
              gap: "7px",
            }}
          >
            <textarea
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Message this project…"
              aria-label="Project message"
              rows={2}
              maxLength={5000}
              style={{
                flex: 1,
                minWidth: 0,
                resize: "none",
                background: "#111827",
                border: "1px solid #334155",
                borderRadius: "8px",
                padding: "9px",
                color: "#f8fafc",
                outline: "none",
                fontSize: "12px",
                fontFamily: "inherit",
              }}
            />

            <button
              type="button"
              onClick={handleSend}
              disabled={sending || !message.trim() || !projectId || !token}
              title="Send message"
              aria-label="Send message"
              style={{
                width: "34px",
                height: "34px",
                flexShrink: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                border: 0,
                borderRadius: "8px",
                background:
                  sending || !message.trim()
                    ? "#312e81"
                    : "#4f46e5",
                color: "white",
                cursor:
                  sending || !message.trim()
                    ? "not-allowed"
                    : "pointer",
                opacity:
                  sending || !message.trim() ? 0.55 : 1,
              }}
            >
              <Send size={15} />
            </button>
          </div>
        </div>
      ) : activeTab === "members" ? (
        /* MEMBERS TAB */
        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            padding: "12px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: "12px",
            }}
          >
            <div
              style={{
                color: "#e2e8f0",
                fontSize: "12px",
                fontWeight: 700,
              }}
            >
              Project members
            </div>

            <button
              type="button"
              onClick={loadMembers}
              disabled={loadingMembers}
              title="Refresh members"
              aria-label="Refresh members"
              style={{
                background: "transparent",
                border: 0,
                color: "#94a3b8",
                cursor: loadingMembers ? "wait" : "pointer",
              }}
            >
              <RefreshCw size={13} />
            </button>
          </div>

          <div
            style={{
              padding: "10px",
              marginBottom: "14px",
              border: "1px solid #1e293b",
              borderRadius: "8px",
              background: "#0f172a",
            }}
          >
            <div
              style={{
                color: "#86efac",
                fontSize: "12px",
                fontWeight: 700,
              }}
            >
              {collaboratorCount} active in editor
            </div>

            <div
              style={{
                marginTop: "4px",
                color: "#64748b",
                fontSize: "11px",
                lineHeight: 1.5,
              }}
            >
              This count comes from the editor presence callback.
              Individual online identities require user-aware presence
              events from the collaboration server.
            </div>
          </div>

          {loadingMembers ? (
            <p style={{ color: "#64748b", fontSize: "12px" }}>
              Loading members…
            </p>
          ) : membersError ? (
            <div
              role="alert"
              style={{
                color: "#fca5a5",
                fontSize: "12px",
                lineHeight: 1.5,
              }}
            >
              {membersError}
            </div>
          ) : members.length === 0 ? (
            <div
              style={{
                padding: "20px 8px",
                textAlign: "center",
                color: "#64748b",
                fontSize: "12px",
              }}
            >
              No project members found.
            </div>
          ) : (
            members.map((member, index) => {
              const name = getMemberName(member);
              const role = member.role || "MEMBER";
              const online = isMemberOnline(member);

              return (
                <div
                  key={member.id ?? member.userId ?? index}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "9px",
                    padding: "10px 2px",
                    borderBottom: "1px solid #172033",
                  }}
                >
                  <div
                    style={{
                      position: "relative",
                      width: "32px",
                      height: "32px",
                      flexShrink: 0,
                      borderRadius: "50%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      background: "#312e81",
                      color: "#c7d2fe",
                      fontSize: "12px",
                      fontWeight: 700,
                    }}
                  >
                    {name.slice(0, 1).toUpperCase()}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "7px",
                        color: "#e2e8f0",
                        fontSize: "12px",
                        fontWeight: 600,
                        overflow: "hidden",
                      }}
                    >
                      <span
                        aria-label={online ? "Online" : "Offline"}
                        title={online ? "Online" : "Offline"}
                        style={{
                          width: "8px",
                          height: "8px",
                          flexShrink: 0,
                          borderRadius: "50%",
                          background: online ? "#22c55e" : "#64748b",
                          boxShadow: online
                            ? "0 0 6px #22c55e80"
                            : "none",
                        }}
                      />

                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {name}
                      </span>
                    </div>

                    <div
                      style={{
                        color: "#64748b",
                        fontSize: "10px",
                        marginTop: "3px",
                      }}
                    >
                      Project member
                    </div>
                  </div>

                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      padding: "4px 6px",
                      borderRadius: "6px",
                      background:
                        role === "OWNER" ? "#312e81" : "#1e293b",
                      color:
                        role === "OWNER" ? "#c7d2fe" : "#cbd5e1",
                      fontSize: "9px",
                      fontWeight: 700,
                    }}
                  >
                    {role === "OWNER" && <Shield size={10} />}
                    {role}
                  </span>
                </div>
              );
            })
          )}
        </div>
      ) : (
        /* VIDEO CALL TAB */
        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            padding: "12px",
          }}
        >
          <VideoCallRoom
            roomType="project"
            roomId={String(projectId)}
            token={token}
            maxParticipants={4}
          />
        </div>
      )}
    </aside>
  );
};

export default ProjectCollaborationPanel;