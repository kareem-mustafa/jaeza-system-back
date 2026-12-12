// مسارات الجائزة التقديرية للقطاع العام: POST /، PUT /:id، GET /user/:userId، GET /all، GET /judge، GET /:id، DELETE /:id، PATCH /:id/judges، وغيرها (20 مسارًا).
const express = require("express");
const auth = require("../../../middleware/auth");
const { allowRoles } = require("../../../middleware/auth");
const validate = require("../../../middleware/validate");
const { generalLimiter, writeLimiter } = require("../../../middleware/rateLimiter");
const { upload, verifyUploadedFiles } = require("../../../utils/appreciation/general/multer");
const parseFormDataBody = require("../../../middleware/parseFormDataBody");
const { makeEligibilityGate, makeEligibilityHandler } = require("../../../middleware/eligibilityGate");
const {
  makeLoadApplicationForUpdate,
} = require("../../../middleware/loadApplicationForUpdate");
const Application = require("../../../models/appreciation/general/application");
const { uploadedProofItemPaths } = require("../../../utils/appreciation/general/files");
const { makeAwardNotOpenGate } = require("../../../utils/appreciation/general/status");
const {
  buildCreateAppreciationApplicationSchema,
  buildUpdateAppreciationApplicationSchema,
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
const {
  judgeEvaluationPdf,
  supervisorEvaluationPdf,
} = require("../../../controller/appreciation/general/evaluationPdf");

const router = express.Router();
router.use(generalLimiter);

const loadApplicationForUpdate = makeLoadApplicationForUpdate(Application);
const awardNotOpenGate = makeAwardNotOpenGate(Application);
const eligibilityGate = makeEligibilityGate();
const eligibilityHandler = makeEligibilityHandler();



const markExistingStatusForValidation = (req, _res, next) => {
  const status = req._existingApplication?.status;
  if (status && req.body && typeof req.body === "object") {
    Object.defineProperty(req.body, "__existingStatus", {
      value: status,
      enumerable: false,
      configurable: true,
    });
  }
  next();
};

// حالة الطلب في إنشاء/تعديل الطلب تتبع صاحبه لا دور المحكّم:
// المحكّم الذي يقدّم طلبه الخاص يُعامل كمتقدّم، والمحكّم المُسنَد فقط يُعامل كمحكّم.
const statusValidationRole = (req) =>
  req._editorRole === "owner" ? "applicant" : req.user?.role;

const allFiles = upload.any();

router.post(
  "/",
  auth,
  allowRoles("applicant", "judge"),
  writeLimiter,
  allFiles,
  verifyUploadedFiles,
  parseFormDataBody,
  validate(
    (req) => buildCreateAppreciationApplicationSchema("applicant", uploadedProofItemPaths(req.files)),
    "body",
  ),
  eligibilityGate,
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
  markExistingStatusForValidation,
  validate(
    (req) => buildUpdateAppreciationApplicationSchema(statusValidationRole(req), uploadedProofItemPaths(req.files)),
    "body",
  ),
  eligibilityGate,
  updateApplication,
);

router.get("/user/:userId", auth, allowRoles("admin", "supervisor", "applicant", "judge"), getApplicationByUserId);
router.get("/all", auth, allowRoles("admin", "supervisor"), getAllApplications);
router.get("/judge", auth, allowRoles("judge"), getJudgeApplications);
router.get("/eligibility", auth, allowRoles("applicant", "judge"), eligibilityHandler);
router.get("/:id", auth, getApplication);

router.delete(
  "/:id",
  auth,
  allowRoles("applicant", "judge", "admin", "supervisor"),
  writeLimiter,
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
  validate(updateAppreciationApplicationStatusSchema),
  updateApplicationStatus,
);


router.get(
  "/:id/evaluations/summary",
  auth,
  allowRoles("admin", "supervisor", "judge", "applicant"),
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
  allowRoles("admin", "supervisor"),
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

router.get(
  "/:applicationId/judge-pdf",
  auth,
  allowRoles("judge"),
  judgeEvaluationPdf,
);
router.get(
  "/:applicationId/supervisor-pdf",
  auth,
  allowRoles("admin", "supervisor"),
  supervisorEvaluationPdf,
);

module.exports = router;
