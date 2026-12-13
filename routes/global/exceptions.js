const express = require("express");
const auth = require("../../middleware/auth");
const { allowRoles } = require("../../middleware/auth");
const { writeLimiter, generalLimiter } = require("../../middleware/rateLimiter");
const { createExceptionsController } = require("../../controller/global/exceptions");

const controller = createExceptionsController();

const router = express.Router();
router.use(generalLimiter);
// ملاحظات المحكم عن نفسه/تحكيماته — تسبق حارس الأدمن لأن المحكم ليس أدمن.
router.get("/notes/mine", auth, allowRoles("judge"), controller.listJudgeNotes);
router.use(auth, allowRoles("admin", "supervisor"));

router.get("/counts", controller.getCounts);

// أهلية التقديم على applicanteligibilities — الوحدة الوحيدة لقفل الخمس سنين.
// (مسارات /locks السابقة أُزيلت؛ نفس المستندات تُخدم من /eligibility فقط.)
router.get("/eligibility", controller.listEligibility);
router.get("/eligibility/candidates", controller.listLockCandidates);
router.post("/eligibility", writeLimiter, controller.createEligibility);
router.get("/eligibility/:id", controller.getEligibility);
router.put("/eligibility/:id", writeLimiter, controller.updateEligibility);
router.delete("/eligibility/:id", writeLimiter, controller.deleteEligibility);

router.get("/applications", controller.listApplications);
router.get("/evaluations", controller.listEvaluations);
router.get("/evaluations/:id", controller.getEvaluation);
router.put("/evaluations/:id", writeLimiter, controller.updateEvaluation);

router.get("/notes", controller.listNotes);
router.post("/notes", writeLimiter, controller.createNote);
router.put("/notes/:id", writeLimiter, controller.updateNote);
router.delete("/notes/:id", writeLimiter, controller.deleteNote);

router.get("/history", controller.getRecentHistory);
router.post("/history/:id/restore", writeLimiter, controller.restoreHistory);
router.get("/:entityType/:entityId/history", controller.getHistory);

// ملاحظات المتقدم الظاهرة فقط — تُركَّب على /api/application-notes
const applicantNotesRouter = express.Router();
applicantNotesRouter.get(
  "/",
  auth,
  allowRoles("applicant", "judge"),
  controller.listApplicantNotes,
);

// ملاحظات المحكم الظاهرة له — تُركَّب على /api/judge-notes
const judgeNotesRouter = express.Router();
judgeNotesRouter.get("/", auth, allowRoles("judge"), controller.listJudgeNotes);

module.exports = router;
module.exports.applicantNotesRouter = applicantNotesRouter;
module.exports.judgeNotesRouter = judgeNotesRouter;
