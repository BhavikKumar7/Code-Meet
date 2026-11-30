import { useEffect, useState } from "react";
import {
  Play,
  Clock3,
  User,
  Code2,
  Copy,
  Users,
  ArrowRight,
  MessageSquare,
  PhoneCall,
} from "lucide-react";

import VideoCallRoom from "./VideoCallRoom";
import CodeEditor from "./CodeEditor";
import InterviewChat from "./InterviewChat";
import axios from "axios";

import {
  createInterview,
  joinInterview,
  getInterview,
  updateInterviewStatus,
  createInterviewEvaluation,
  getInterviewEvaluation,
} from "../services/interviewApi";

const MIN_DURATION = 20;
const DEFAULT_DURATION = 30;

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

const getTokenUserId = (token) => {
  try {
    const payload = token?.split(".")[1];
    if (!payload) return null;

    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");

    return Number(JSON.parse(atob(normalized)).userId);
  } catch {
    return null;
  }
};

const Interview = ({ projectId, token, onNavigate }) => {
  const currentUserId = getTokenUserId(token);

  const [activeRightTab, setActiveRightTab] = useState("chat");

  // Entry and configuration
  const [durationMinutes, setDurationMinutes] = useState(DEFAULT_DURATION);
  const [entryMode, setEntryMode] = useState("choose");
  const [joinCode, setJoinCode] = useState("");

  // Interview session
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(false);
  const [statusLoading, setStatusLoading] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Timer
  const [timeLeft, setTimeLeft] = useState(0);

  // Editor
  const [code, setCode] = useState(`public class Main {
    public static void main(String[] args) {
        // Write your solution here
    }
}`);

  const [output, setOutput] = useState("");
  const [stdin, setStdin] = useState("");
  const [isRunning, setIsRunning] = useState(false);

  // Evaluation
  const [evaluation, setEvaluation] = useState({
    problemSolving: 0,
    codeQuality: 0,
    communication: 0,
    feedback: "",
  });

  const [savedEvaluation, setSavedEvaluation] = useState(null);

  const isValidDuration =
    Number.isInteger(Number(durationMinutes)) &&
    Number(durationMinutes) >= MIN_DURATION;

  const isInterviewer =
    session?.interviewerId === currentUserId;

  // --------------------------------------------------
  // TIMER
  // --------------------------------------------------

  useEffect(() => {
    if (!session || session.status !== "ACTIVE") {
      setTimeLeft(0);
      return;
    }

    const calculateRemainingTime = () => {
      // Preferred: calculate using the server's start timestamp.
      if (session.startedAt) {
        const endTime =
          new Date(session.startedAt).getTime() +
          Number(session.durationMinutes) * 60 * 1000;

        return Math.max(
          0,
          Math.ceil((endTime - Date.now()) / 1000)
        );
      }

      // Fallback for existing sessions without startedAt.
      return null;
    };

    const updateTimer = () => {
      const remaining = calculateRemainingTime();

      if (remaining !== null) {
        setTimeLeft(remaining);
      }
    };

    updateTimer();

    // Shared timestamp keeps countdown consistent after refresh.
    if (session.startedAt) {
      const interval = window.setInterval(updateTimer, 1000);

      return () => window.clearInterval(interval);
    }

    // Fallback: local countdown.
    setTimeLeft(Number(session.durationMinutes) * 60);

    const interval = window.setInterval(() => {
      setTimeLeft((previous) => Math.max(0, previous - 1));
    }, 1000);

    return () => window.clearInterval(interval);
  }, [
    session?.status,
    session?.durationMinutes,
    session?.startedAt,
  ]);

  // --------------------------------------------------
  // REFRESH SESSION
  // --------------------------------------------------

  useEffect(() => {
    if (!session?.id || session.status === "COMPLETED") {
      return undefined;
    }

    let active = true;

    const refreshSession = async () => {
      try {
        const latest = await getInterview(session.id, token);

        if (active) {
          setSession((current) => {
            if (!current || current.id !== latest.id) {
              return current;
            }

            return {
              ...current,
              ...latest,
            };
          });
        }
      } catch (error) {
        if (
          error.response?.status === 403 ||
          error.response?.status === 404
        ) {
          console.error(
            "Unable to refresh interview session:",
            error.response?.data?.message
          );
        }
      }
    };

    const interval = window.setInterval(refreshSession, 2500);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [session?.id, session?.status, token]);

  // --------------------------------------------------
  // LOAD EVALUATION
  // --------------------------------------------------

  useEffect(() => {
    if (!session || session.status !== "COMPLETED") {
      return;
    }

    let active = true;

    const loadEvaluation = async () => {
      try {
        const data = await getInterviewEvaluation(session.id, token);

        if (active) {
          setSavedEvaluation(data);
        }
      } catch {
        if (active) {
          setSavedEvaluation(null);
        }
      }
    };

    loadEvaluation();

    return () => {
      active = false;
    };
  }, [session?.id, session?.status, token]);

  // --------------------------------------------------
  // CREATE INTERVIEW
  // --------------------------------------------------

  const handleCreateInterview = async () => {
    if (!isValidDuration) {
      alert("Interview duration must be at least 20 minutes.");
      return;
    }

    try {
      setLoading(true);

      const newSession = await createInterview(
        {
          ...(projectId ? { projectId } : {}),
          durationMinutes: Number(durationMinutes),
        },
        token
      );

      setSession(newSession);

      console.log("Interview room created:", newSession);
    } catch (error) {
      console.error("Create interview error:", error);

      alert(
        error.response?.data?.message ||
        "Failed to create interview"
      );
    } finally {
      setLoading(false);
    }
  };

  // --------------------------------------------------
  // JOIN INTERVIEW
  // --------------------------------------------------

  const handleJoinInterview = async () => {
    try {
      setLoading(true);

      const joinedSession = await joinInterview(joinCode, token);

      setSession(joinedSession);
    } catch (error) {
      console.error("Join interview error:", error);

      alert(
        error.response?.data?.message ||
        "Failed to join interview"
      );
    } finally {
      setLoading(false);
    }
  };

  // --------------------------------------------------
  // COPY ROOM CODE
  // --------------------------------------------------

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(session.roomCode);

      setCopiedCode(true);

      window.setTimeout(() => {
        setCopiedCode(false);
      }, 1800);
    } catch {
      alert(`Interview code: ${session.roomCode}`);
    }
  };

  // --------------------------------------------------
  // START INTERVIEW
  // --------------------------------------------------

  const handleStartInterview = async () => {
    if (!session || !isInterviewer) return;

    try {
      setStatusLoading(true);

      const updatedSession = await updateInterviewStatus(
        session.id,
        "ACTIVE",
        token
      );

      setSession(updatedSession);
    } catch (error) {
      console.error("Start interview error:", error);

      alert(
        error.response?.data?.message ||
        "Failed to start interview"
      );
    } finally {
      setStatusLoading(false);
    }
  };

  // --------------------------------------------------
  // COMPLETE INTERVIEW
  // --------------------------------------------------

  const handleCompleteInterview = async () => {
    if (!session || !isInterviewer) return;

    try {
      setStatusLoading(true);

      const updatedSession = await updateInterviewStatus(
        session.id,
        "COMPLETED",
        token
      );

      setSession(updatedSession);
    } catch (error) {
      console.error("Complete interview error:", error);

      alert(
        error.response?.data?.message ||
        "Failed to complete interview"
      );
    } finally {
      setStatusLoading(false);
    }
  };

  // --------------------------------------------------
  // RUN CODE
  // --------------------------------------------------

  const handleRunCode = async () => {
    try {
      setIsRunning(true);
      setOutput("");

      const response = await axios.post(
        `${API_URL}/code/run`,
        {
          code,
          language: "java",
          fileName: "Main.java",
          stdin: stdin,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (response.data.error) {
        setOutput(response.data.error);
      } else {
        setOutput(
          response.data.output ||
          "Program finished with no output."
        );
      }
    } catch (error) {
      console.error("Interview code execution error:", error);

      setOutput(
        error.response?.data?.error ||
        error.response?.data?.message ||
        "Code execution failed"
      );
    } finally {
      setIsRunning(false);
    }
  };

  // --------------------------------------------------
  // SAVE EVALUATION
  // --------------------------------------------------

  const handleSaveEvaluation = async () => {
    try {
      if (
        !evaluation.problemSolving ||
        !evaluation.codeQuality ||
        !evaluation.communication
      ) {
        alert("Please select all evaluation scores.");
        return;
      }

      const saved = await createInterviewEvaluation(
        session.id,
        evaluation,
        token
      );

      setSavedEvaluation(saved);

      alert("Evaluation saved successfully!");

      // Redirect host to Interview History after saving evaluation
      onNavigate?.("interview-history");

    } catch (error) {
      console.error("Save evaluation error:", error);

      alert(
        error.response?.data?.message ||
        "Failed to save evaluation"
      );
    }
  };

  // --------------------------------------------------
  // REDIRECT BOTH PARTICIPANTS AFTER COMPLETION
  // --------------------------------------------------

  useEffect(() => {
    if (session?.status !== "COMPLETED") return;

    // Candidate can go directly to interview history.
    if (session.candidateId === getTokenUserId(token)) {
      onNavigate?.("interview-history");
    }

    // Interviewer stays here to complete the evaluation.
  }, [session?.status, session?.candidateId, token, onNavigate]);

  // --------------------------------------------------
  // RENDER
  // --------------------------------------------------

  return (
    <div
      style={{
        padding: "32px",
        color: "#ffffff",
        minHeight: "100%",
      }}
    >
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
          <Code2 size={26} color="#6366f1" />

          <h1 style={{ margin: 0, fontSize: "28px" }}>
            Interview
          </h1>
        </div>

        <p style={{ margin: 0, color: "#94a3b8" }}>
          Conduct a structured coding interview.
        </p>
      </div>

      {/* CREATE OR JOIN */}

      {!session ? (
        <div style={{ maxWidth: "760px", margin: "0 auto" }}>

          {/* CHOOSE ENTRY MODE */}

          {entryMode === "choose" && (
            <>
              <h2 style={{ marginTop: 0, marginBottom: 8 }}>
                Start an interview
              </h2>

              <p style={{ color: "#94a3b8", marginBottom: 22 }}>
                Create a private room for a candidate, or join an
                interview with an 8-character code.
              </p>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
                  gap: 16,
                }}
              >
                <button
                  onClick={() => setEntryMode("create")}
                  style={{
                    ...entryCardStyle,
                    textAlign: "left",
                  }}
                >
                  <Play size={22} color="#a5b4fc" />

                  <h3 style={{ margin: "14px 0 6px", color: "#fff" }}>
                    Create interview
                  </h3>

                  <p style={{ margin: 0, color: "#94a3b8", lineHeight: 1.6 }}>
                    Configure the duration and create a new interview room.
                  </p>
                </button>

                <button
                  onClick={() => setEntryMode("join")}
                  style={{
                    ...entryCardStyle,
                    textAlign: "left",
                  }}
                >
                  <Users size={22} color="#a5b4fc" />

                  <h3 style={{ margin: "14px 0 6px", color: "#fff" }}>
                    Join interview
                  </h3>

                  <p style={{ margin: 0, color: "#94a3b8", lineHeight: 1.6 }}>
                    Join an existing interview using its room code.
                  </p>
                </button>
              </div>
            </>
          )}

          {/* CREATE CONFIGURATION */}

          {entryMode === "create" && (
            <div
              style={{
                ...entryPanelStyle,
                maxWidth: 460,
                margin: "0 auto",
              }}
            >
              <button
                onClick={() => setEntryMode("choose")}
                style={backButtonStyle}
              >
                ← Back
              </button>

              <h2 style={{ marginTop: 18 }}>
                Configure Interview
              </h2>

              <p style={{ color: "#94a3b8", lineHeight: 1.6 }}>
                Select how long your coding interview should last.
              </p>

              <div style={{ marginTop: 25 }}>
                <label style={{ fontWeight: 600 }}>
                  Interview Duration (minutes)
                </label>

                <input
                  type="number"
                  min={MIN_DURATION}
                  step="1"
                  value={durationMinutes}
                  onChange={(e) => {
                    const value = e.target.value;

                    setDurationMinutes(
                      value === "" ? "" : Number(value)
                    );
                  }}
                  style={{
                    ...inputStyle,
                    fontSize: 18,
                    fontWeight: 600,
                    marginTop: 10,
                  }}
                />

                <p
                  style={{
                    color: "#94a3b8",
                    fontSize: 13,
                    marginTop: 8,
                  }}
                >
                  Minimum duration: {MIN_DURATION} minutes.
                </p>

                {durationMinutes !== "" && !isValidDuration && (
                  <p
                    style={{
                      color: "#f87171",
                      fontSize: 13,
                      marginTop: 8,
                    }}
                  >
                    Please enter a whole number of at least 20 minutes.
                  </p>
                )}
              </div>

              <div
                style={{
                  background: "#0f172a",
                  border: "1px solid #334155",
                  borderRadius: 10,
                  padding: 15,
                  marginTop: 20,
                }}
              >
                <div style={{ color: "#94a3b8", fontSize: 12 }}>
                  SELECTED INTERVIEW DURATION
                </div>

                <div
                  style={{
                    fontSize: 25,
                    fontWeight: 700,
                    marginTop: 6,
                  }}
                >
                  {durationMinutes || 0} Minutes
                </div>
              </div>

              <button
                onClick={handleCreateInterview}
                disabled={loading || !isValidDuration}
                style={{
                  ...buttonStyle,
                  width: "100%",
                  marginTop: 22,
                  opacity: loading || !isValidDuration ? 0.5 : 1,
                  cursor: loading || !isValidDuration
                    ? "not-allowed"
                    : "pointer",
                }}
              >
                <Play size={17} />

                {loading
                  ? "Creating Interview..."
                  : "Create Interview Room"}
              </button>
            </div>
          )}

          {/* JOIN CONFIGURATION */}

          {entryMode === "join" && (
            <div
              style={{
                ...entryPanelStyle,
                maxWidth: 460,
                margin: "0 auto",
              }}
            >
              <button
                onClick={() => setEntryMode("choose")}
                style={backButtonStyle}
              >
                ← Back
              </button>

              <h2 style={{ marginTop: 12 }}>
                Join interview room
              </h2>

              <p style={{ color: "#94a3b8", lineHeight: 1.6 }}>
                Ask the interviewer for the room code and enter it below.
              </p>

              <label>Interview code</label>

              <input
                value={joinCode}
                onChange={(e) =>
                  setJoinCode(
                    e.target.value
                      .toUpperCase()
                      .replace(/[^A-F0-9]/g, "")
                      .slice(0, 8)
                  )
                }
                placeholder="e.g. 4A8F2C1D"
                maxLength={8}
                autoCapitalize="characters"
                style={{
                  ...inputStyle,
                  letterSpacing: 3,
                  fontSize: 18,
                  fontWeight: 700,
                  textAlign: "center",
                }}
              />

              <button
                onClick={handleJoinInterview}
                disabled={loading || joinCode.length !== 8}
                style={{
                  ...buttonStyle,
                  width: "100%",
                  marginTop: 18,
                  opacity: loading || joinCode.length !== 8 ? 0.6 : 1,
                }}
              >
                <ArrowRight size={17} />

                {loading ? "Joining..." : "Join interview"}
              </button>
            </div>
          )}
        </div>
      ) : (

        /* INTERVIEW CONSOLE */

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr) 340px",
            gap: "16px",
            alignItems: "stretch",
            minWidth: 0,
            height: "calc(100vh - 150px)",
            minHeight: "600px",
          }}
        >
          {/* LEFT SIDE */}

          <div
            style={{
              background: "#111827",
              border: "1px solid #1f2937",
              borderRadius: "14px",
              padding: "28px",
              minWidth: 0,
              minHeight: 0,
              overflowY: "auto",
            }}
          >
            <h2 style={{ marginTop: 0 }}>
              {session.problemTitle}
            </h2>

            {/* ROOM CODE */}

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                padding: 14,
                marginBottom: 18,
                background: "#0f172a",
                border: "1px solid #334155",
                borderRadius: 10,
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: 12,
                    color: "#94a3b8",
                    marginBottom: 5,
                  }}
                >
                  INTERVIEW ROOM CODE
                </div>

                <div
                  style={{
                    fontSize: 21,
                    fontWeight: 800,
                    letterSpacing: 3,
                  }}
                >
                  {session.roomCode}
                </div>

                <div
                  style={{
                    fontSize: 12,
                    color: "#94a3b8",
                    marginTop: 5,
                  }}
                >
                  {session.candidateId
                    ? "2 participants connected"
                    : "Waiting for the second participant"}
                </div>
              </div>

              <button onClick={handleCopyCode} style={buttonStyle}>
                <Copy size={15} />

                {copiedCode ? "Copied" : "Copy code"}
              </button>
            </div>

            <p style={{ color: "#cbd5e1", lineHeight: 1.7 }}>
              {session.problemDescription}
            </p>

            {/* INTERVIEW DETAILS */}

            <div
              style={{
                background: "#111827",
                border: "1px solid #1f2937",
                borderRadius: "14px",
                padding: "22px",
                height: "fit-content",
              }}
            >
              <h3 style={{ marginTop: 0 }}>
                Interview Details
              </h3>

              <InfoRow
                icon={<Clock3 size={17} />}
                label="Duration"
                value={`${session.durationMinutes} minutes`}
              />

              <InfoRow
                icon={<User size={17} />}
                label="Interviewer"
                value={session.interviewer?.username || "Loading..."}
              />

              <InfoRow
                icon={<User size={17} />}
                label="Candidate"
                value={session.candidate?.username || "Waiting to join"}
              />

              <InfoRow
                icon={<Code2 size={17} />}
                label="Status"
                value={session.status}
              />

              {/* TIMER */}

              {session.status === "ACTIVE" && (
                <div
                  style={{
                    marginTop: 20,
                    padding: 16,
                    background: "#0f172a",
                    borderRadius: 10,
                    textAlign: "center",
                  }}
                >
                  <div
                    style={{
                      fontSize: 12,
                      color: "#64748b",
                      marginBottom: 6,
                    }}
                  >
                    Time Remaining
                  </div>

                  <div
                    style={{
                      fontSize: 28,
                      fontWeight: 700,
                      color: timeLeft <= 60 ? "#ef4444" : "#ffffff",
                    }}
                  >
                    {Math.floor(timeLeft / 60)
                      .toString()
                      .padStart(2, "0")}
                    :
                    {(timeLeft % 60)
                      .toString()
                      .padStart(2, "0")}
                  </div>
                </div>
              )}

              {/* START INTERVIEW */}

              {session.status === "WAITING" &&
                session.candidateId &&
                isInterviewer && (
                  <button
                    onClick={handleStartInterview}
                    disabled={statusLoading}
                    style={{
                      ...buttonStyle,
                      width: "100%",
                      marginTop: 20,
                      opacity: statusLoading ? 0.6 : 1,
                    }}
                  >
                    <Play size={17} />

                    {statusLoading ? "Starting..." : "Start Interview"}
                  </button>
                )}

              {/* COMPLETE INTERVIEW */}

              {session.status === "ACTIVE" && isInterviewer && (
                <button
                  onClick={handleCompleteInterview}
                  disabled={statusLoading}
                  style={{
                    ...buttonStyle,
                    width: "100%",
                    marginTop: 12,
                    background: "#dc2626",
                    opacity: statusLoading ? 0.6 : 1,
                  }}
                >
                  {statusLoading ? "Completing..." : "Complete Interview"}
                </button>
              )}

              {/* COMPLETED INTERVIEW */}

              {session.status === "COMPLETED" && isInterviewer && (
                <div
                  style={{
                    marginTop: 24,
                    paddingTop: 20,
                    borderTop: "1px solid #1f2937",
                  }}
                >
                  {savedEvaluation ? (
                    <>
                      <h3 style={{ marginTop: 0 }}>
                        Interview Report
                      </h3>

                      <InfoRow
                        label="Problem Solving"
                        value={`${savedEvaluation.problemSolving} / 5`}
                      />

                      <InfoRow
                        label="Code Quality"
                        value={`${savedEvaluation.codeQuality} / 5`}
                      />

                      <InfoRow
                        label="Communication"
                        value={`${savedEvaluation.communication} / 5`}
                      />

                      <div style={{ marginTop: 18 }}>
                        <div
                          style={{
                            fontSize: 12,
                            color: "#64748b",
                            marginBottom: 8,
                          }}
                        >
                          Feedback
                        </div>

                        <div
                          style={{
                            color: "#cbd5e1",
                            background: "#0f172a",
                            padding: 12,
                            borderRadius: 8,
                          }}
                        >
                          {savedEvaluation.feedback ||
                            "No feedback provided."}
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <h3 style={{ marginTop: 0 }}>
                        Evaluation
                      </h3>

                      {[
                        {
                          key: "problemSolving",
                          label: "Problem Solving",
                        },
                        {
                          key: "codeQuality",
                          label: "Code Quality",
                        },
                        {
                          key: "communication",
                          label: "Communication",
                        },
                      ].map((item) => (
                        <div key={item.key} style={{ marginBottom: 16 }}>
                          <label>{item.label}</label>

                          <select
                            value={evaluation[item.key]}
                            onChange={(e) =>
                              setEvaluation((previous) => ({
                                ...previous,
                                [item.key]: Number(e.target.value),
                              }))
                            }
                            style={inputStyle}
                          >
                            <option value={0}>Select score</option>
                            <option value={1}>1 - Poor</option>
                            <option value={2}>2 - Needs Improvement</option>
                            <option value={3}>3 - Average</option>
                            <option value={4}>4 - Good</option>
                            <option value={5}>5 - Excellent</option>
                          </select>
                        </div>
                      ))}

                      <label>Feedback</label>

                      <textarea
                        value={evaluation.feedback}
                        onChange={(e) =>
                          setEvaluation((previous) => ({
                            ...previous,
                            feedback: e.target.value,
                          }))
                        }
                        rows={4}
                        placeholder="Write interview feedback..."
                        style={{
                          ...inputStyle,
                          resize: "vertical",
                        }}
                      />

                      <button
                        onClick={handleSaveEvaluation}
                        style={{
                          ...buttonStyle,
                          width: "100%",
                          marginTop: 12,
                        }}
                      >
                        Save Evaluation
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* CODE EDITOR */}

            <div
              style={{
                marginTop: 28,
                height: 400,
                border: "1px solid #1f2937",
                borderRadius: 10,
                overflow: "hidden",
              }}
            >
              <CodeEditor
                projectId={`interview-${session.roomCode}`}
                fileId="shared-editor"
                token={token}
                value={code}
                language="java"
                onChange={setCode}
              />
            </div>


            {/* CUSTOM INPUT / STDIN */}

            <div
              style={{
                marginTop: 18,
                padding: 16,
                background: "#0f172a",
                border: "1px solid #1f2937",
                borderRadius: 10,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 10,
                }}
              >
                <label
                  style={{
                    color: "#e2e8f0",
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  CUSTOM INPUT (STDIN)
                </label>

                <button
                  type="button"
                  onClick={() => setStdin("")}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "#818cf8",
                    cursor: "pointer",
                    fontSize: 12,
                  }}
                >
                  Clear
                </button>
              </div>

              <textarea
                value={stdin}
                onChange={(e) => setStdin(e.target.value)}
                placeholder={"Enter input values here...\nExample:\n5\n10"}
                rows={4}
                spellCheck={false}
                style={{
                  width: "100%",
                  boxSizing: "border-box",
                  resize: "vertical",
                  background: "#020617",
                  color: "#e2e8f0",
                  border: "1px solid #334155",
                  borderRadius: 8,
                  padding: 12,
                  outline: "none",
                  fontFamily: "monospace",
                  fontSize: 13,
                  lineHeight: 1.6,
                }}
              />

              <p
                style={{
                  color: "#64748b",
                  fontSize: 11,
                  margin: "8px 0 0",
                }}
              >
                Enter test-case values that your program reads from System.in.
              </p>
            </div>


            {/* RUN CODE */}

            <button
              onClick={handleRunCode}
              disabled={isRunning}
              style={{
                ...buttonStyle,
                marginTop: 12,
                opacity: isRunning ? 0.6 : 1,
              }}
            >
              <Play size={16} />

              {isRunning ? "Running..." : "Run Code"}
            </button>

            {/* OUTPUT */}

            <div
              style={{
                marginTop: 12,
                background: "#020617",
                borderRadius: 8,
                padding: 14,
                minHeight: 80,
                color: "#cbd5e1",
                fontFamily: "monospace",
                whiteSpace: "pre-wrap",
              }}
            >
              <div
                style={{
                  color: "#64748b",
                  fontSize: 12,
                  marginBottom: 8,
                }}
              >
                OUTPUT
              </div>

              {output || "Run your code to see the output here."}
            </div>
          </div>

          {/* RIGHT SIDE - COLLABORATION PANEL */}

          <aside
            style={{
              minWidth: 0,
              minHeight: 0,
              height: "100%",
              display: "flex",
              flexDirection: "column",
              background: "#0b1120",
              border: "1px solid #1e293b",
              borderRadius: "12px",
              overflow: "hidden",
              color: "#e2e8f0",
            }}
          >
            {/* PANEL HEADER */}

            <div
              style={{
                height: "48px",
                flexShrink: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "0 14px",
                background: "#0f172a",
                borderBottom: "1px solid #1e293b",
              }}
            >
              <span style={{ fontSize: "13px", fontWeight: 700 }}>
                Collaboration
              </span>

              <span
                style={{
                  fontSize: "11px",
                  color: session.candidateId ? "#86efac" : "#fbbf24",
                }}
              >
                {session.candidateId
                  ? "2 participants"
                  : "Waiting for participant"}
              </span>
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
                onClick={() => setActiveRightTab("chat")}
                style={panelButtonStyle(activeRightTab === "chat")}
              >
                <MessageSquare size={15} />
                Chat
              </button>

              <button
                type="button"
                onClick={() => setActiveRightTab("call")}
                style={panelButtonStyle(activeRightTab === "call")}
              >
                <PhoneCall size={15} />
                Call
              </button>
            </div>

            {/* CHAT PANEL */}

            {activeRightTab === "chat" ? (
              <div
                style={{
                  flex: 1,
                  minHeight: 0,
                  overflow: "hidden",
                }}
              >
                <InterviewChat
                  roomCode={session.roomCode}
                  token={token}
                />
              </div>
            ) : (

              /* AUDIO / VIDEO CALL PANEL */

              <div
                style={{
                  flex: 1,
                  minHeight: 0,
                  overflowY: "auto",
                  padding: "12px",
                }}
              >
                <VideoCallRoom
                  roomType="interview"
                  roomId={session.roomCode}
                  token={token}
                  maxParticipants={2}
                />
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
};

// --------------------------------------------------
// INFO ROW
// --------------------------------------------------

const InfoRow = ({ icon, label, value }) => (
  <div
    style={{
      display: "flex",
      alignItems: "center",
      gap: 10,
      marginBottom: 18,
      color: "#cbd5e1",
    }}
  >
    {icon}

    <div>
      <div
        style={{
          fontSize: 12,
          color: "#64748b",
        }}
      >
        {label}
      </div>

      <div>{value}</div>
    </div>
  </div>
);

// --------------------------------------------------
// STYLES
// --------------------------------------------------

const entryCardStyle = {
  background: "#111827",
  border: "1px solid #334155",
  borderRadius: 14,
  padding: 24,
  cursor: "pointer",
  color: "#fff",
};

const entryPanelStyle = {
  background: "#111827",
  border: "1px solid #1f2937",
  borderRadius: 14,
  padding: 24,
};

const backButtonStyle = {
  background: "transparent",
  border: 0,
  color: "#a5b4fc",
  cursor: "pointer",
  padding: 0,
  fontSize: 14,
};

const inputStyle = {
  width: "100%",
  marginTop: 8,
  padding: "11px 12px",
  background: "#0f172a",
  border: "1px solid #334155",
  borderRadius: 8,
  color: "#ffffff",
  outline: "none",
  boxSizing: "border-box",
};

const buttonStyle = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
  padding: "11px 18px",
  background: "#4f46e5",
  color: "#ffffff",
  border: "none",
  borderRadius: 8,
  cursor: "pointer",
  fontWeight: 600,
};

const panelButtonStyle = (active) => ({
  flex: 1,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: "7px",
  padding: "12px 8px",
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

export default Interview;