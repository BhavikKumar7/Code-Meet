
import { useEffect, useState } from "react";
import {
  History,
  CalendarDays,
  Clock3,
  User,
  Award,
  RefreshCw,
} from "lucide-react";
import { getMyInterviewHistory } from "../services/interviewApi";

const InterviewHistory = ({ token }) => {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadHistory = async () => {
    try {
      setLoading(true);
      setError("");

      const data = await getMyInterviewHistory(token);
      setHistory(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("Interview history error:", err);
      setError(
        err.response?.data?.message ||
        "Unable to load interview history."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [token]);

  const formatDate = (date) => {
    if (!date) return "Not available";

    return new Date(date).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  };

  return (
    <div style={{ color: "#fff", padding: "4px 0" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 16,
          flexWrap: "wrap",
          marginBottom: 28,
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <History size={27} color="#818cf8" />
            <h1 style={{ margin: 0, fontSize: 28 }}>
              Interview History
            </h1>
          </div>

          <p style={{ color: "#94a3b8", marginBottom: 0 }}>
            View your completed interviews and evaluation reports.
          </p>
        </div>

        <button
          onClick={loadHistory}
          disabled={loading}
          style={buttonStyle}
        >
          <RefreshCw size={16} />
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      {loading ? (
        <p style={{ color: "#94a3b8" }}>
          Loading interview history...
        </p>
      ) : error ? (
        <div style={emptyStyle}>
          <p style={{ color: "#f87171" }}>{error}</p>
          <button onClick={loadHistory} style={buttonStyle}>
            Try again
          </button>
        </div>
      ) : history.length === 0 ? (
        <div style={emptyStyle}>
          <History size={42} color="#64748b" />

          <h3>No completed interviews yet</h3>

          <p style={{ color: "#94a3b8" }}>
            Your completed interviews will appear here.
          </p>
        </div>
      ) : (
        <>
          <p style={{ color: "#94a3b8", marginBottom: 18 }}>
            {history.length} completed interview
            {history.length !== 1 ? "s" : ""}
          </p>

          <div style={{ display: "grid", gap: 16 }}>
            {history.map((item) => {
              const isInterviewer = item.role === "INTERVIEWER";

              const otherParticipant = isInterviewer
                ? item.candidate?.username
                : item.interviewer?.username;

              return (
                <div
                  key={item.id}
                  style={cardStyle}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: 14,
                      flexWrap: "wrap",
                    }}
                  >
                    <div>
                      <h3 style={{ margin: "0 0 8px", fontSize: 19 }}>
                        {item.problemTitle}
                      </h3>

                      <div style={{ color: "#94a3b8", fontSize: 13 }}>
                        Room code: {item.roomCode}
                      </div>
                    </div>

                    <span style={completedBadgeStyle}>
                      COMPLETED
                    </span>
                  </div>

                  <div style={detailsGridStyle}>
                    <Detail
                      icon={<User size={16} />}
                      label="Your role"
                      value={isInterviewer ? "Interviewer" : "Candidate"}
                    />

                    <Detail
                      icon={<User size={16} />}
                      label={isInterviewer ? "Candidate" : "Interviewer"}
                      value={otherParticipant || "Not available"}
                    />

                    <Detail
                      icon={<Clock3 size={16} />}
                      label="Duration"
                      value={`${item.durationMinutes} minutes`}
                    />

                    <Detail
                      icon={<CalendarDays size={16} />}
                      label="Completed on"
                      value={formatDate(item.endedAt || item.createdAt)}
                    />
                  </div>

                  {item.evaluation && (
                    <div style={evaluationStyle}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          marginBottom: 12,
                        }}
                      >
                        <Award size={18} color="#a5b4fc" />
                        <strong>Evaluation Report</strong>
                      </div>

                      <div style={scoreGridStyle}>
                        <Score
                          label="Problem Solving"
                          value={item.evaluation.problemSolving}
                        />
                        <Score
                          label="Code Quality"
                          value={item.evaluation.codeQuality}
                        />
                        <Score
                          label="Communication"
                          value={item.evaluation.communication}
                        />
                      </div>

                      {item.evaluation.feedback && (
                        <div style={{ marginTop: 14 }}>
                          <div style={{ color: "#94a3b8", fontSize: 12 }}>
                            FEEDBACK
                          </div>
                          <p
                            style={{
                              color: "#cbd5e1",
                              lineHeight: 1.6,
                              marginBottom: 0,
                            }}
                          >
                            {item.evaluation.feedback}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};

const Detail = ({ icon, label, value }) => (
  <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
    <span style={{ color: "#818cf8" }}>{icon}</span>
    <div>
      <div style={{ color: "#64748b", fontSize: 12 }}>{label}</div>
      <div style={{ color: "#e2e8f0", marginTop: 4 }}>{value}</div>
    </div>
  </div>
);

const Score = ({ label, value }) => (
  <div>
    <div style={{ color: "#94a3b8", fontSize: 12 }}>{label}</div>
    <strong style={{ display: "block", fontSize: 19, marginTop: 5 }}>
      {value} / 5
    </strong>
  </div>
);

const cardStyle = {
  background: "#111827",
  border: "1px solid #293548",
  borderRadius: 14,
  padding: 22,
};

const detailsGridStyle = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
  gap: 20,
  marginTop: 24,
};

const scoreGridStyle = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
  gap: 16,
};

const evaluationStyle = {
  borderTop: "1px solid #293548",
  marginTop: 22,
  paddingTop: 18,
};

const emptyStyle = {
  background: "#111827",
  border: "1px solid #293548",
  borderRadius: 14,
  padding: 45,
  textAlign: "center",
};

const buttonStyle = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
  padding: "10px 15px",
  background: "#4f46e5",
  color: "#fff",
  border: 0,
  borderRadius: 8,
  cursor: "pointer",
  fontWeight: 600,
};

const completedBadgeStyle = {
  background: "#14532d",
  color: "#86efac",
  padding: "6px 10px",
  borderRadius: 20,
  fontSize: 11,
  fontWeight: 700,
};

export default InterviewHistory;
