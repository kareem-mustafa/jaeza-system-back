const express = require("express");
const auth = require("../../../middleware/auth");
const { allowRoles } = require("../../../middleware/auth");
const validate = require("../../../middleware/validate");
const { generalLimiter, writeLimiter } = require("../../../middleware/rateLimiter");
const { upload, verifyUploadedFiles } = require("../../../utils/multer");
const parseFormDataBody = require("../../../middleware/parseFormDataBody");
const { makeLoadApplicationForUpdate } = require("../../../middleware/loadApplicationForUpdate");
const AppreciationApplication = require("../../../models/appreciation/general/application");
const { makeAwardNotOpenGate } = require("../../../utils/awardStatus");
const {
  createAppreciationApplicationSchema,
  updateAppreciationApplicationSchema,
  assignAppreciationJudgersSchema,
  updateAppreciationApplicationStatusSchema,
} = require("../../../validators/appreciation/generalApplicationValidators");
const {
  createApplication,
  updateApplication,
  deleteApplication,
  getApplication,
  getAllApplications,
  getJudgeApplications,
  getApplicationByUserId,
  assignJudgers,
  startJudging,
  finishJudging,
  updateApplicationStatus,
} = require("../../../controller/appreciation/general/application");
const {
  getSuggestedGrades,
  createEvaluation,
  updateEvaluation,
  updateJudgmentStatus,
  deleteEvaluation,
  getAllEvaluations,
  getMyEvaluation,
  getEvaluationSummary,
} = require("../../../controller/appreciation/general/evaluation");
const {
  createAppreciationEvaluationSchema,
  updateAppreciationEvaluationSchema,
  updateAppreciationJudgmentStatusSchema,
} = require("../../../validators/appreciation/generalEvaluationValidators");
const { judgeEvaluationPdf, supervisorEvaluationPdf } = require("../../../controller/appreciation/general/generalEvaluationPdf");

const router = express.Router();
router.use(generalLimiter);

const loadApplicationForUpdate = makeLoadApplicationForUpdate(AppreciationApplication);
const awardNotOpenGate = makeAwardNotOpenGate(AppreciationApplication);
const allFiles = upload.any();

router.post(
  "/",
  auth,
  allowRoles("applicant", "judge"),
  writeLimiter,
  allFiles,
  verifyUploadedFiles,
  parseFormDataBody,
  validate(createAppreciationApplicationSchema),
  createApplication,
);

router.put(
  "/:id",
  auth,
  allowRoles("applicant", "judge", "admin", "supervisor"),
  writeLimiter,
  loadApplicationForUpdate,
  allFiles,
  verifyUploadedFiles,
  parseFormDataBody,
  validate(updateAppreciationApplicationSchema),
  updateApplication,
);

router.get("/user/:userId", auth, allowRoles("admin", "supervisor", "applicant", "judge"), getApplicationByUserId);
router.get("/all", auth, allowRoles("admin", "supervisor"), getAllApplications);
router.get("/judge", auth, allowRoles("judge"), getJudgeApplications);
router.get("/:id", auth, getApplication);

router.delete(
  "/:id",
  auth,
  allowRoles("applicant", "judge", "admin", "supervisor"),
  writeLimiter,
  loadApplicationForUpdate,
  deleteApplication,
);

router.patch(
  "/:id/judges",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  awardNotOpenGate,
  parseFormDataBody,
  validate(assignAppreciationJudgersSchema),
  assignJudgers,
);

router.patch(
  "/:id/judges/me/start",
  auth,
  allowRoles("judge"),
  writeLimiter,
  awardNotOpenGate,
  parseFormDataBody,
  startJudging,
);

router.patch(
  "/:id/judges/me/finish",
  auth,
  allowRoles("judge"),
  writeLimiter,
  awardNotOpenGate,
  parseFormDataBody,
  finishJudging,
);

router.patch(
  "/:id/status",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  loadApplicationForUpdate,
  parseFormDataBody,
  validate(updateAppreciationApplicationStatusSchema),
  updateApplicationStatus,
);

// Evaluation routes
// قائمة كل التقييمات للأدوار الإدارية فقط — المحكّم لتقييمه هو /evaluations/me
router.get("/:id/evaluations", auth, allowRoles("admin", "supervisor"), getAllEvaluations);
router.get("/:id/evaluations/summary", auth, allowRoles("admin", "supervisor", "judge", "applicant"), getEvaluationSummary);
router.get("/:id/evaluations/me", auth, allowRoles("judge"), getMyEvaluation);
router.get("/:id/grades/suggested", auth, allowRoles("admin", "supervisor", "judge", "applicant"), getSuggestedGrades);

router.post(
  "/:id/evaluations",
  auth,
  allowRoles("judge"),
  writeLimiter,
  awardNotOpenGate,
  parseFormDataBody,
  validate(createAppreciationEvaluationSchema),
  createEvaluation,
);

router.put(
  "/:id/evaluations/:evaluationId",
  auth,
  allowRoles("judge"),
  writeLimiter,
  awardNotOpenGate,
  parseFormDataBody,
  validate(updateAppreciationEvaluationSchema),
  updateEvaluation,
);

router.patch(
  "/:id/evaluations/:evaluationId/status",
  auth,
  allowRoles("supervisor", "admin"),
  writeLimiter,
  awardNotOpenGate,
  parseFormDataBody,
  validate(updateAppreciationJudgmentStatusSchema),
  updateJudgmentStatus,
);

router.delete(
  "/:id/evaluations/:evaluationId",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  awardNotOpenGate,
  deleteEvaluation,
);

router.get("/:id/evaluation/pdf", auth, allowRoles("judge"), judgeEvaluationPdf);
router.get("/:id/evaluation/supervisor/pdf", auth, allowRoles("admin", "supervisor"), supervisorEvaluationPdf);

module.exports = router;
