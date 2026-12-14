const express = require("express");
const auth = require("../../middleware/auth");
const { allowRoles } = require("../../middleware/auth");
const {
  generalLimiter,
  writeLimiter,
} = require("../../middleware/rateLimiter");
const { createExceptionsController } = require("../../controller/global/exceptions");

const {
  getCounts,
  listEligibility,
  listEligibilityCandidates,
  createEligibility,
  getEligibility,
  updateEligibility,
  listApplications,
  listEvaluations,
  getEvaluation,
  updateEvaluation,
  updateEligibilityParticipation,
  listNotes,
  createNote,
  updateNote,
  deleteNote,
  getRecentHistory,
  restoreHistory,
  getHistory,
  listJudgeNotes,
  listApplicantNotes,
} = createExceptionsController();

const router = express.Router();
router.use(generalLimiter);

// ملاحظات المحكم عن نفسه/تحكيماته
router.get("/notes/mine", auth, allowRoles("judge"), listJudgeNotes);

router.get("/counts", auth, allowRoles("admin", "supervisor"), getCounts);

// أهلية التقديم على applicanteligibilities — مستند منع لكل (متقدم + جائزة + قطاع).
// مفيش حذف نهائي: إلغاء المنع = PUT بـ active:false.
router.get("/eligibility", auth, allowRoles("admin", "supervisor"), listEligibility);
router.get(
  "/eligibility/candidates",
  auth,
  allowRoles("admin", "supervisor"),
  listEligibilityCandidates,
);
router.post(
  "/eligibility",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  createEligibility,
);
router.get("/eligibility/:id", auth, allowRoles("admin", "supervisor"), getEligibility);
router.put(
  "/eligibility/:id",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  updateEligibility,
);

router.put(
  "/eligibility/:id/participations/:participationId",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  updateEligibilityParticipation,
);

router.get("/applications", auth, allowRoles("admin", "supervisor"), listApplications);
router.get("/evaluations", auth, allowRoles("admin", "supervisor"), listEvaluations);
router.get("/evaluations/:id", auth, allowRoles("admin", "supervisor"), getEvaluation);
router.put(
  "/evaluations/:id",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  updateEvaluation,
);

router.get("/notes", auth, allowRoles("admin", "supervisor"), listNotes);
router.post(
  "/notes",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  createNote,
);
router.put(
  "/notes/:id",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  updateNote,
);
router.delete(
  "/notes/:id",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  deleteNote,
);

router.get("/history", auth, allowRoles("admin", "supervisor"), getRecentHistory);
router.post(
  "/history/:id/restore",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  restoreHistory,
);
router.get(
  "/:entityType/:entityId/history",
  auth,
  allowRoles("admin", "supervisor"),
  getHistory,
);

// ملاحظات المتقدم الظاهرة فقط — تُركَّب على /api/application-notes
const applicantNotesRouter = express.Router();
applicantNotesRouter.get(
  "/",
  auth,
  allowRoles("applicant", "judge"),
  listApplicantNotes,
);

// ملاحظات المحكم الظاهرة له — تُركَّب على /api/judge-notes
const judgeNotesRouter = express.Router();
judgeNotesRouter.get("/", auth, allowRoles("judge"), listJudgeNotes);

module.exports = router;
module.exports.applicantNotesRouter = applicantNotesRouter;
module.exports.judgeNotesRouter = judgeNotesRouter;