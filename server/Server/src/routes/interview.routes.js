import { Router } from "express";

import {
  createInterviewSession,
  joinInterviewSession,
  getInterviewSession,
  updateInterviewStatus,
  createInterviewEvaluation,
  getInterviewEvaluation,
  getMyInterviewHistory,
} from "../controllers/interview.controller.js";

import { authenticate } from "../middleware/auth.middleware.js";

const router = Router();

router.post(
  "/interviews",
  authenticate,
  createInterviewSession
);

router.post(
  "/interviews/join",
  authenticate,
  joinInterviewSession
);

router.get(
  "/interviews/history",
  authenticate,
  getMyInterviewHistory
);

router.get(
  "/interviews/:sessionId",
  authenticate,
  getInterviewSession
);

router.put(
  "/interviews/:sessionId/status",
  authenticate,
  updateInterviewStatus
);

router.post(
  "/interviews/:sessionId/evaluation",
  authenticate,
  createInterviewEvaluation
);

router.get(
  "/interviews/:sessionId/evaluation",
  authenticate,
  getInterviewEvaluation
);

export default router;