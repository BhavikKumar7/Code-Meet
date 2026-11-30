import { randomBytes } from "node:crypto";
import { db } from "../prisma/db.js";

const currentUserId = (req) => Number(req.user?.userId ?? req.user?.id);
const roomCode = () => randomBytes(4).toString("hex").toUpperCase();

const getSessionById = async (id) =>
  db.orm.public.InterviewSession.where({ id }).first();


const getUserDetails = async (userId) => {
  if (!userId) return null;

  const user = await db.orm.public.User
    .where({ id: userId })
    .first();

  if (!user) return null;

  return {
    id: user.id,
    username: user.username,
  };
};

// Attach interviewer and candidate usernames to session
const attachParticipants = async (session) => {
  if (!session) return null;

  const [interviewer, candidate] = await Promise.all([
    getUserDetails(session.interviewerId),
    getUserDetails(session.candidateId),
  ]);

  return {
    ...session,
    interviewer,
    candidate,
  };
};


const canAccessSession = (session, userId) =>
  session && (session.interviewerId === userId || session.candidateId === userId);


export const createInterviewSession = async (req, res) => {
  try {
    const rawProjectId = req.body.projectId;

    const projectId =
      rawProjectId == null || rawProjectId === ""
        ? null
        : Number(rawProjectId);

    const interviewerId = currentUserId(req);

    // Default interview details
    const problemTitle = "Coding Interview";

    const problemDescription =
      "Collaborative coding interview session. Solve the problem together using the shared code editor.";

    const durationMinutes = Number(req.body.durationMinutes);

    if (
      !Number.isInteger(durationMinutes) ||
      durationMinutes < 20
    ) {
      return res.status(400).json({
        message: "Interview duration must be at least 20 minutes",
      });
    }

    // Validate authenticated user
    if (!interviewerId) {
      return res.status(401).json({
        message: "Authentication required",
      });
    }

    // Validate optional project ID
    if (
      projectId !== null &&
      (!Number.isInteger(projectId) || projectId <= 0)
    ) {
      return res.status(400).json({
        message: "Invalid project ID",
      });
    }

    // Generate unique room code
    let code = null;

    for (let attempt = 0; attempt < 5; attempt++) {
      const generatedCode = roomCode();

      const existing =
        await db.orm.public.InterviewSession
          .where({ roomCode: generatedCode })
          .first();

      if (!existing) {
        code = generatedCode;
        break;
      }
    }

    if (!code) {
      return res.status(503).json({
        message: "Unable to generate interview room code. Try again.",
      });
    }

    // Create interview room
    const session =
      await db.orm.public.InterviewSession.create({
        ...(projectId !== null ? { projectId } : {}),

        interviewerId,
        candidateId: null,

        roomCode: code,

        problemTitle,
        problemDescription,

        durationMinutes,

        status: "WAITING",
      });

    const populatedSession = await attachParticipants(session);

    return res.status(201).json({
      message: "Interview room created successfully",
      session: populatedSession,
    });

  } catch (error) {
    console.error("Create interview session error:", error);

    return res.status(500).json({
      message: error?.message || "Failed to create interview room",
    });
  }
};


export const joinInterviewSession = async (req, res) => {
  try {
    const userId = currentUserId(req);
    const code = String(req.body.code ?? "").trim().toUpperCase();
    if (!userId || !/^[A-F0-9]{8}$/.test(code)) {
      return res.status(400).json({ message: "Enter a valid 8-character interview code" });
    }

    const session = await db.orm.public.InterviewSession.where({ roomCode: code }).first();
    if (!session) return res.status(404).json({ message: "Interview room not found. Check the code and try again." });
    if (session.status === "COMPLETED") return res.status(409).json({ message: "This interview has already ended." });
    if (session.interviewerId === userId || session.candidateId === userId) {
      const populatedSession = await attachParticipants(session);

      return res.status(200).json({
        session: populatedSession,
        message: "You are already in this interview.",
      });
    }
    if (session.candidateId != null) return res.status(409).json({ message: "This interview room already has two participants." });

    const updated = await db.orm.public.InterviewSession.where({ id: session.id }).update({ candidateId: userId });
    const populatedSession = await attachParticipants(updated);

    return res.status(200).json({
      session: populatedSession,
    });
  } catch (error) {
    console.error("Join interview session error:", error?.message);
    return res.status(500).json({ message: error?.message || "Failed to join interview session" });
  }
};

export const getInterviewSession = async (req, res) => {
  try {
    const sessionId = Number(req.params.sessionId);
    const userId = currentUserId(req);
    const session = await getSessionById(sessionId);
    if (!session) return res.status(404).json({ message: "Interview session not found" });
    if (!canAccessSession(session, userId)) return res.status(403).json({ message: "You are not a participant in this interview" });
    const populatedSession = await attachParticipants(session);

    return res.status(200).json({
      session: populatedSession,
    });
  } catch (error) {
    console.error("Get interview session error:", error?.message);
    return res.status(500).json({ message: error?.message || "Failed to fetch interview session" });
  }
};

export const updateInterviewStatus = async (req, res) => {
  try {
    const sessionId = Number(req.params.sessionId);
    const userId = currentUserId(req);
    const { status } = req.body;

    if (!["WAITING", "ACTIVE", "COMPLETED"].includes(status)) {
      return res.status(400).json({
        message: "Invalid interview status",
      });
    }

    const existing = await getSessionById(sessionId);

    if (!existing) {
      return res.status(404).json({
        message: "Interview session not found",
      });
    }

    if (existing.interviewerId !== userId) {
      return res.status(403).json({
        message: "Only the interviewer can change the interview status",
      });
    }

    if (status === "ACTIVE" && existing.candidateId == null) {
      return res.status(409).json({
        message: "Wait for the second participant to join before starting",
      });
    }

    if (existing.status === "COMPLETED" && status !== "COMPLETED") {
      return res.status(409).json({
        message: "A completed interview cannot be restarted",
      });
    }

    // Prepare update fields
    const updateData = { status };

    // Set startedAt only when the interview starts for the first time
    if (status === "ACTIVE" && !existing.startedAt) {
      updateData.startedAt = new Date();
    }

    // Record the completion timestamp
    if (status === "COMPLETED" && existing.status !== "COMPLETED") {
      updateData.endedAt = new Date();
    }

    const session = await db.orm.public.InterviewSession
      .where({ id: sessionId })
      .update(updateData);

    const populatedSession = await attachParticipants(session);

    return res.status(200).json({
      session: populatedSession,
    });
  } catch (error) {
    console.error("Update interview status error:", error?.message);

    return res.status(500).json({
      message: error?.message || "Failed to update interview status",
    });
  }
};

export const createInterviewEvaluation = async (req, res) => {
  try {
    const interviewId = Number(req.params.sessionId);
    const userId = currentUserId(req);
    const { problemSolving, codeQuality, communication, feedback } = req.body;
    const session = await getSessionById(interviewId);
    if (!session) return res.status(404).json({ message: "Interview session not found" });
    if (session.interviewerId !== userId) return res.status(403).json({ message: "Only the interviewer can submit an evaluation" });
    if (session.status !== "COMPLETED") return res.status(409).json({ message: "Complete the interview before submitting an evaluation" });
    const scores = [problemSolving, codeQuality, communication].map(Number);
    if (scores.some((score) => !Number.isInteger(score) || score < 1 || score > 5)) return res.status(400).json({ message: "All evaluation scores must be between 1 and 5" });

    const previous = await db.orm.public.InterviewEvaluation.where({ interviewId }).first();
    if (previous) return res.status(409).json({ message: "An evaluation has already been saved for this interview" });
    const evaluation = await db.orm.public.InterviewEvaluation.create({
      interviewId,
      problemSolving: scores[0],
      codeQuality: scores[1],
      communication: scores[2],
      feedback: feedback?.trim() || null,
    });
    return res.status(201).json({ evaluation });
  } catch (error) {
    console.error("Create interview evaluation error:", error?.message);
    return res.status(500).json({ message: error?.message || "Failed to save evaluation" });
  }
};

export const getInterviewEvaluation = async (req, res) => {
  try {
    const interviewId = Number(req.params.sessionId);
    const session = await getSessionById(interviewId);
    if (!session) return res.status(404).json({ message: "Interview session not found" });
    if (!canAccessSession(session, currentUserId(req))) return res.status(403).json({ message: "You are not a participant in this interview" });
    const evaluation = await db.orm.public.InterviewEvaluation.where({ interviewId }).first();
    if (!evaluation) return res.status(404).json({ message: "Evaluation not found" });
    return res.status(200).json({ evaluation });
  } catch (error) {
    console.error("Get interview evaluation error:", error?.message);
    return res.status(500).json({ message: error?.message || "Failed to fetch evaluation" });
  }
};

export const getMyInterviewHistory = async (req, res) => {
  try {
    const userId = currentUserId(req);

    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(401).json({
        message: "Invalid authenticated user ID",
      });
    }

    if (!userId) {
      return res.status(401).json({
        message: "Authentication required",
      });
    }

    const hostedSessions = await db.orm.public.InterviewSession
      .where({ interviewerId: userId })
      .all();

    const candidateSessions = await db.orm.public.InterviewSession
      .where({ candidateId: userId })
      .all();

    const sessions = [
      ...(hostedSessions || []),
      ...(candidateSessions || []),
    ];

    const uniqueSessions = [
      ...new Map(sessions.map((item) => [item.id, item])).values(),
    ];

    const completedSessions = uniqueSessions
      .filter((item) => item.status === "COMPLETED")
      .sort(
        (a, b) =>
          new Date(b.endedAt || b.createdAt) -
          new Date(a.endedAt || a.createdAt)
      );

    const history = await Promise.all(
      completedSessions.map(async (session) => {
        const [populated, evaluation] = await Promise.all([
          attachParticipants(session),
          db.orm.public.InterviewEvaluation
            .where({ interviewId: session.id })
            .first(),
        ]);

        return {
          ...populated,
          evaluation: evaluation || null,
          role:
            session.interviewerId === userId
              ? "INTERVIEWER"
              : "CANDIDATE",
        };
      })
    );

    return res.status(200).json({ history });
  } catch (error) {
    console.error("Get interview history error:", error);

    return res.status(500).json({
      message: error?.message || "Failed to fetch interview history",
    });
  }
};