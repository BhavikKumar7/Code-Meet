import { useCallback, useEffect, useRef, useState } from "react";
import {
  Users,
  Shield,
  User,
  UserPlus,
  Check,
  X,
  RefreshCw,
} from "lucide-react";

import {
  getProjectMembers,
  inviteProjectMember,
  getMyInvitations,
  respondToInvitation,
} from "../services/memberApi";

const panelStyle = {
  background: "#111827",
  border: "1px solid #1f2937",
  borderRadius: "12px",
};

const buttonStyle = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: "7px",
  padding: "10px 14px",
  border: "none",
  borderRadius: "7px",
  fontSize: "13px",
  fontWeight: "600",
  cursor: "pointer",
};

const isPendingInvitation = (invitation) => {
  const status = String(
    invitation.status || invitation.invitationStatus || ""
  ).toUpperCase();

  return ["PENDING", "INVITED"].includes(status);
};

const Members = ({ projectId, token }) => {
  const [members, setMembers] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [username, setUsername] = useState("");

  const [loading, setLoading] = useState(true);
  const [invitationsLoading, setInvitationsLoading] = useState(true);
  const [inviting, setInviting] = useState(false);
  const [respondingId, setRespondingId] = useState(null);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Prevent outdated requests from updating the current project view.
  const membersRequestRef = useRef(0);
  const invitationsRequestRef = useRef(0);

  // Fetch project members.
  const loadMembers = useCallback(async () => {
    const requestId = ++membersRequestRef.current;

    if (!projectId || !token) {
      setMembers([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError("");

      const data = await getProjectMembers(projectId, token);

      if (requestId !== membersRequestRef.current) return;

      setMembers(Array.isArray(data) ? data : []);
    } catch (err) {
      if (requestId !== membersRequestRef.current) return;

      console.error("Failed to load project members:", err);

      setError(
        err.response?.data?.message ||
          "Failed to load project members."
      );
    } finally {
      if (requestId === membersRequestRef.current) {
        setLoading(false);
      }
    }
  }, [projectId, token]);

  // Fetch invitations received by the current user.
  const loadInvitations = useCallback(async () => {
    const requestId = ++invitationsRequestRef.current;

    if (!token) {
      setInvitations([]);
      setInvitationsLoading(false);
      return;
    }

    try {
      setInvitationsLoading(true);

      const data = await getMyInvitations(token);

      if (requestId !== invitationsRequestRef.current) return;

      setInvitations(Array.isArray(data) ? data : []);
    } catch (err) {
      if (requestId !== invitationsRequestRef.current) return;

      console.error("Failed to load invitations:", err);

      setError(
        err.response?.data?.message ||
          "Failed to load invitations."
      );
    } finally {
      if (requestId === invitationsRequestRef.current) {
        setInvitationsLoading(false);
      }
    }
  }, [token]);

  useEffect(() => {
    loadMembers();

    return () => {
      membersRequestRef.current++;
    };
  }, [loadMembers]);

  useEffect(() => {
    loadInvitations();

    return () => {
      invitationsRequestRef.current++;
    };
  }, [loadInvitations]);

  // Send a project invitation.
  const handleInvite = async (event) => {
    event.preventDefault();

    const trimmedUsername = username.trim();

    if (inviting) return;

    setError("");
    setSuccess("");

    if (!projectId || !token) {
      setError("Project or authentication information is missing.");
      return;
    }

    if (!trimmedUsername) {
      setError("Please enter a username.");
      return;
    }

    try {
      setInviting(true);

      await inviteProjectMember(projectId, trimmedUsername, token);

      setUsername("");
      setSuccess(`Invitation sent to @${trimmedUsername}.`);

      // Refresh invitations to reflect the latest backend state.
      await loadInvitations();
    } catch (err) {
      console.error("Failed to invite project member:", err);

      setError(
        err.response?.data?.message ||
          "Failed to send invitation."
      );
    } finally {
      setInviting(false);
    }
  };

  // Accept or reject an invitation.
  const handleInvitationResponse = async (invitationId, action) => {
    if (!invitationId || respondingId !== null || !token) return;

    setRespondingId(invitationId);
    setError("");
    setSuccess("");

    try {
      await respondToInvitation(invitationId, action, token);

      // Reload invitations so frontend state matches backend state.
      await loadInvitations();

      if (action === "ACCEPT") {
        setSuccess("Invitation accepted. You are now a project member.");

        // Refresh members if the accepted invitation belongs to this project.
        await loadMembers();
      } else {
        setSuccess("Invitation rejected.");
      }
    } catch (err) {
      console.error("Failed to respond to invitation:", err);

      setError(
        err.response?.data?.message ||
          "Failed to respond to invitation."
      );
    } finally {
      setRespondingId(null);
    }
  };

  // Only show pending invitations belonging to the selected project.
  const currentProjectInvitations = invitations.filter(
    (invitation) =>
      String(invitation.projectId) === String(projectId) &&
      isPendingInvitation(invitation)
  );

  return (
    <div style={{ width: "100%", maxWidth: "1000px", margin: "0 auto" }}>
      {/* HEADER */}
      <div style={{ marginBottom: "28px" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            marginBottom: "8px",
          }}
        >
          <Users size={24} color="#818cf8" />

          <h1 style={{ margin: 0, fontSize: "24px", color: "#f8fafc" }}>
            Project Members
          </h1>
        </div>

        <p style={{ margin: 0, color: "#64748b", fontSize: "14px" }}>
          Collaborate with people who have access to this project.
        </p>
      </div>

      {/* ERROR MESSAGE */}
      {error && (
        <div
          role="alert"
          style={{
            ...panelStyle,
            padding: "12px 14px",
            marginBottom: "16px",
            color: "#fecaca",
            background: "#450a0a",
            borderColor: "#7f1d1d",
            fontSize: "13px",
          }}
        >
          {error}
        </div>
      )}

      {/* SUCCESS MESSAGE */}
      {success && (
        <div
          role="status"
          style={{
            ...panelStyle,
            padding: "12px 14px",
            marginBottom: "16px",
            color: "#bbf7d0",
            background: "#052e16",
            borderColor: "#166534",
            fontSize: "13px",
          }}
        >
          {success}
        </div>
      )}

      {/* INVITE MEMBER */}
      <section
        style={{
          ...panelStyle,
          padding: "20px",
          marginBottom: "24px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "9px",
            marginBottom: "8px",
          }}
        >
          <UserPlus size={19} color="#818cf8" />

          <h2 style={{ margin: 0, color: "#f8fafc", fontSize: "17px" }}>
            Invite a collaborator
          </h2>
        </div>

        <p style={{ color: "#94a3b8", fontSize: "13px", margin: "0 0 16px" }}>
          Enter their unique username. They must accept your invitation
          before they become a project member.
        </p>

        <form
          onSubmit={handleInvite}
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            flexWrap: "wrap",
          }}
        >
          <div style={{ flex: "1 1 220px", position: "relative" }}>
            <span
              style={{
                position: "absolute",
                left: "12px",
                top: "50%",
                transform: "translateY(-50%)",
                color: "#64748b",
              }}
            >
              @
            </span>

            <input
              type="text"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="username"
              aria-label="Collaborator username"
              autoComplete="off"
              required
              style={{
                width: "100%",
                height: "40px",
                boxSizing: "border-box",
                background: "#020617",
                border: "1px solid #334155",
                borderRadius: "7px",
                padding: "0 12px 0 30px",
                color: "#f8fafc",
                outline: "none",
              }}
            />
          </div>

          <button
            type="submit"
            disabled={!username.trim() || inviting || !projectId || !token}
            style={{
              ...buttonStyle,
              background: inviting ? "#312e81" : "#6366f1",
              color: "#fff",
              cursor: inviting ? "wait" : "pointer",
              opacity: !username.trim() || inviting || !projectId || !token
                ? 0.7
                : 1,
            }}
          >
            <UserPlus size={16} />
            {inviting ? "Sending..." : "Send Invitation"}
          </button>
        </form>
      </section>

      {/* PROJECT MEMBERS */}
      <section style={{ marginBottom: "28px" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            marginBottom: "14px",
          }}
        >
          <h2 style={{ color: "#f8fafc", fontSize: "18px", margin: 0 }}>
            Members
          </h2>

          <button
            type="button"
            onClick={loadMembers}
            disabled={loading || !projectId || !token}
            aria-label="Refresh members"
            style={{
              ...buttonStyle,
              background: "#1e293b",
              color: "#cbd5e1",
              padding: "8px 10px",
              opacity: loading ? 0.6 : 1,
            }}
          >
            <RefreshCw size={14} />
            Refresh
          </button>
        </div>

        {loading ? (
          <p style={{ color: "#94a3b8" }}>Loading members...</p>
        ) : members.length === 0 ? (
          <div
            style={{
              ...panelStyle,
              padding: "40px",
              textAlign: "center",
              color: "#94a3b8",
            }}
          >
            No project members found.
          </div>
        ) : (
          <div style={{ display: "grid", gap: "12px" }}>
            {members.map((member) => {
              const displayName =
                member.user?.name ||
                member.user?.username ||
                `User #${member.userId}`;

              const isOwner = member.role === "OWNER";

              return (
                <div
                  key={member.id}
                  style={{
                    ...panelStyle,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "12px",
                    padding: "18px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "14px",
                      minWidth: 0,
                    }}
                  >
                    <div
                      style={{
                        width: "42px",
                        height: "42px",
                        flexShrink: 0,
                        borderRadius: "50%",
                        background: "#312e81",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <User size={20} color="#c7d2fe" />
                    </div>

                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          color: "#e2e8f0",
                          fontWeight: "600",
                          overflowWrap: "anywhere",
                        }}
                      >
                        {displayName}
                      </div>

                      {member.user?.username && (
                        <div style={{ color: "#94a3b8", fontSize: "12px" }}>
                          @{member.user.username}
                        </div>
                      )}
                    </div>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                      flexShrink: 0,
                      padding: "6px 10px",
                      borderRadius: "999px",
                      background: isOwner ? "#312e81" : "#1e293b",
                      color: isOwner ? "#a5b4fc" : "#cbd5e1",
                      fontSize: "12px",
                      fontWeight: "600",
                    }}
                  >
                    {isOwner && <Shield size={13} />}
                    {member.role || "MEMBER"}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* PENDING INVITATIONS */}
      <section>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            marginBottom: "14px",
          }}
        >
          <h2 style={{ color: "#f8fafc", fontSize: "18px", margin: 0 }}>
            Pending invitations
          </h2>

          <button
            type="button"
            onClick={loadInvitations}
            disabled={invitationsLoading || !token}
            aria-label="Refresh invitations"
            style={{
              ...buttonStyle,
              background: "#1e293b",
              color: "#cbd5e1",
              padding: "8px 10px",
              opacity: invitationsLoading ? 0.6 : 1,
            }}
          >
            <RefreshCw size={14} />
            Refresh
          </button>
        </div>

        {invitationsLoading ? (
          <p style={{ color: "#94a3b8" }}>Loading invitations...</p>
        ) : currentProjectInvitations.length === 0 ? (
          <div
            style={{
              ...panelStyle,
              padding: "22px",
              color: "#94a3b8",
              fontSize: "13px",
            }}
          >
            No pending invitations for this project.
          </div>
        ) : (
          <div style={{ display: "grid", gap: "12px" }}>
            {currentProjectInvitations.map((invitation) => {
              const busy = respondingId === invitation.id;

              return (
                <div
                  key={invitation.id}
                  style={{
                    ...panelStyle,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "12px",
                    padding: "16px",
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ color: "#e2e8f0", fontSize: "13px" }}>
                    Invitation #{invitation.id} · {invitation.status || invitation.invitationStatus}
                  </div>

                  <div style={{ display: "flex", gap: "8px" }}>
                    <button
                      type="button"
                      disabled={respondingId !== null}
                      onClick={() =>
                        handleInvitationResponse(invitation.id, "ACCEPT")
                      }
                      style={{
                        ...buttonStyle,
                        background: "#166534",
                        color: "#dcfce7",
                        opacity: respondingId !== null && !busy ? 0.6 : 1,
                      }}
                    >
                      <Check size={15} />
                      {busy ? "Please wait..." : "Accept"}
                    </button>

                    <button
                      type="button"
                      disabled={respondingId !== null}
                      onClick={() =>
                        handleInvitationResponse(invitation.id, "REJECT")
                      }
                      style={{
                        ...buttonStyle,
                        background: "#7f1d1d",
                        color: "#fee2e2",
                        opacity: respondingId !== null && !busy ? 0.6 : 1,
                      }}
                    >
                      <X size={15} />
                      {busy ? "Please wait..." : "Reject"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

export default Members;