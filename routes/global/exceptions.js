// مسارات مشترك على /api/admin/exceptions: تعديلات استثنائية (admin/supervisor فقط).
const express = require("express");
const auth = require("../../middleware/auth");
const { allowRoles } = require("../../middleware/auth");
const { writeLimiter, generalLimiter } = require("../../middleware/rateLimiter");
const { createExceptionsController } = require("../../controller/global/exceptions");

const controller = createExceptionsController();

const router = express.Router();
router.use(generalLimiter);
router.use(auth, allowRoles("admin", "supervisor"));

router.get("/counts", controller.getCounts);

router.get("/locks", controller.listLocks);
router.post("/locks", writeLimiter, controller.createLock);
router.get("/locks/:id", controller.getLock);
router.put("/locks/:id", writeLimiter, controller.updateLock);
router.delete("/locks/:id", writeLimiter, controller.deleteLock);

router.get("/applications", controller.listApplications);
router.get("/evaluations", controller.listEvaluations);
router.get("/evaluations/:id", controller.getEvaluation);
router.put("/evaluations/:id", writeLimiter, controller.updateEvaluation);

router.get("/notes", controller.listNotes);
router.post("/notes", writeLimiter, controller.createNote);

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

module.exports = router;
module.exports.applicantNotesRouter = applicantNotesRouter;
