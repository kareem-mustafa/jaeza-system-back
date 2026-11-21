const express = require("express");
const auth = require("../../../middleware/auth");
const { allowRoles } = require("../../../middleware/auth");
const validate = require("../../../middleware/validate");
const {
  generalLimiter,
  writeLimiter,
} = require("../../../middleware/rateLimiter");
const { upload, verifyUploadedFiles } = require("../../../utils/multer");
const parseFormDataBody = require("../../../middleware/parseFormDataBody");
const {
  makeLoadApplicationForUpdate,
} = require("../../../middleware/loadApplicationForUpdate");
const GeneralApplication = require("../../../models/superiority/general/application");
const { makeAwardNotOpenGate } = require("../../../utils/awardStatus");
const {
  createGeneralApplicationSchema,
  updateGeneralApplicationSchema,
  assignGeneralJudgersSchema,
  updateGeneralApplicationStatusSchema,
} = require("../../../validators/superiority/generalApplicationValidators");
const {
  createApplication,
  updateApplication,
  deleteResearchEntry,
  deleteApplication,
  getApplication,
  getAllApplications,
  getJudgeApplications,
  getApplicationByUserId,
  assignJudgers,
  startJudging,
  finishJudging,
  updateApplicationStatus,
} = require("../../../controller/superiority/general/application");
const {
  getSuggestedGrades,
  createEvaluation,
  updateEvaluation,
  updateJudgmentStatus,
  deleteEvaluation,
  getAllEvaluations,
  getMyEvaluation,
  getEvaluationSummary,
} = require("../../../controller/superiority/general/evaluation");
const {
  createGeneralEvaluationSchema,
  updateGeneralEvaluationSchema,
  updateJudgmentStatusSchema,
} = require("../../../validators/superiority/generalEvaluationValidators");
const { judgeEvaluationPdf, supervisorEvaluationPdf } = require("../../../controller/superiority/general/generalEvaluationPdf");
const router = express.Router();
router.use(generalLimiter);

const loadApplicationForUpdate = makeLoadApplicationForUpdate(GeneralApplication);
const awardNotOpenGate = makeAwardNotOpenGate(GeneralApplication);

const allFiles = upload.any();

router.post(
  "/",
  auth,
  allowRoles("applicant", "judge"),
  writeLimiter,
  allFiles,
  verifyUploadedFiles,
  parseFormDataBody,
  validate(createGeneralApplicationSchema),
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
  validate(updateGeneralApplicationSchema),
  updateApplication,
);

router.get(
  "/user/:userId",
  auth,
  allowRoles("admin", "supervisor", "applicant", "judge"),
  getApplicationByUserId,
);
router.get("/all", auth, allowRoles("admin", "supervisor"), getAllApplications);
router.get("/judge", auth, allowRoles("judge"), getJudgeApplications);
router.get("/:id", auth, getApplication);

router.delete(
  "/:id",
  auth,
  allowRoles("applicant", "judge", "admin", "supervisor"),
  writeLimiter,
  deleteApplication,
);

router.delete(
  "/:id/researches/:research_id",
  auth,
  allowRoles("applicant", "judge", "admin", "supervisor"),
  writeLimiter,
  deleteResearchEntry,
);

router.patch(
  "/:id/judges",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  awardNotOpenGate,
  parseFormDataBody,
  validate(assignGeneralJudgersSchema),
  assignJudgers,
);

router.patch(
  "/:id/judges/me/start",
  auth,
  allowRoles("judge"),
  writeLimiter,
  awardNotOpenGate,
  startJudging,
);

router.patch(
  "/:id/judges/me/finish",
  auth,
  allowRoles("judge"),
  writeLimiter,
  awardNotOpenGate,
  finishJudging,
);

router.patch(
  "/:id/status",
  auth,
  allowRoles("admin", "judge", "supervisor"),
  writeLimiter,
  parseFormDataBody,
  validate(updateGeneralApplicationStatusSchema),
  updateApplicationStatus,
);

router.get(
  "/:id/grades",
  auth,
  allowRoles("admin", "supervisor", "judge", "applicant"),
  getSuggestedGrades,
);

router.get(
  "/:id/evaluations/summary",
  auth,
  allowRoles("admin", "supervisor", "judge"),
  getEvaluationSummary,
);
router.get(
  "/:id/evaluations/mine",
  auth,
  allowRoles("judge"),
  getMyEvaluation,
);
router.get(
  "/:id/evaluations",
  auth,
  allowRoles("admin", "supervisor"),
  getAllEvaluations,
);
router.post(
  "/:id/evaluations",
  auth,
  allowRoles("judge"),
  writeLimiter,
  awardNotOpenGate,
  parseFormDataBody,
  validate(createGeneralEvaluationSchema),
  createEvaluation,
);
router.put(
  "/:id/evaluations/:evaluationId",
  auth,
  allowRoles("judge"),
  writeLimiter,
  awardNotOpenGate,
  parseFormDataBody,
  validate(updateGeneralEvaluationSchema),
  updateEvaluation,
);
router.patch(
  "/:id/evaluations/:evaluationId/status",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  awardNotOpenGate,
  parseFormDataBody,
  validate(updateJudgmentStatusSchema),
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
router.get(
  "/:applicationId/judge-pdf",
  auth, allowRoles("judge"), judgeEvaluationPdf
);
router.get(
  "/:applicationId/supervisor-pdf",
  auth, allowRoles("admin", "supervisor"), supervisorEvaluationPdf
);
module.exports = router;
