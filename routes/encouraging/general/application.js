const express = require("express");
const auth = require("../../../middleware/auth");
const { allowRoles } = require("../../../middleware/auth");
const validate = require("../../../middleware/validate");
const {
  generalLimiter,
  writeLimiter,
} = require("../../../middleware/rateLimiter");
const { upload, verifyUploadedFiles } = require("../../../utils/encouraging/general/multer");
const parseFormDataBody = require("../../../middleware/parseFormDataBody");
const { makeEligibilityGate } = require("../../../middleware/eligibilityGate");
const {
  makeFourthArbitratorEvaluationGate,
} = require("../../../middleware/fourthArbitratorGate");
const {
  makeFourthArbitratorController,
} = require("../../../controller/global/fourthArbitrator");
const { getModuleByApplicationModel } = require("../../../services/awardRegistry");
const {
  activateFourthArbitratorSchema,
} = require("../../../validators/fourthArbitratorValidators");
const {
  makeLoadApplicationForUpdate,
} = require("../../../middleware/loadApplicationForUpdate");
const Application = require("../../../models/encouraging/general/application");
const { uploadedProofItemPaths } = require("../../../utils/encouraging/general/generalSectorFiles");
const { makeAwardNotOpenGate } = require("../../../utils/encouraging/general/awardStatus");
const {
  buildCreateGeneralApplicationSchema,
  buildUpdateGeneralApplicationSchema,
  assignGeneralJudgersSchema,
  updateGeneralApplicationStatusSchema,
} = require("../../../validators/encouraging/generalApplicationValidators");
const {
  createApplication,
  updateApplication,
  deleteResearchEntry,
  deleteProof,
  deleteApplication,
  getApplication,
  getAllApplications,
  getJudgeApplications,
  getApplicationByUserId,
  assignJudgers,
  startJudging,
  finishJudging,
  updateApplicationStatus,
} = require("../../../controller/encouraging/general/application");
const {
  createEvaluation,
  updateEvaluation,
  updateJudgmentStatus,
  deleteEvaluation,
  getAllEvaluations,
  getMyEvaluation,
  getEvaluationSummary,
} = require("../../../controller/encouraging/general/evaluation");
const {
  createEvaluationSchema,
  updateEvaluationSchema,
  updateJudgmentStatusSchema,
} = require("../../../validators/encouraging/generalEvaluationValidators");
const {
  judgeEvaluationPdf,
  supervisorEvaluationPdf,
} = require("../../../controller/encouraging/general/evaluationPdf");
const router = express.Router();
router.use(generalLimiter);

const loadApplicationForUpdate = makeLoadApplicationForUpdate(Application);
const awardNotOpenGate = makeAwardNotOpenGate(Application);
const eligibilityGate = makeEligibilityGate();
const fourthArbitratorEvaluationGate = makeFourthArbitratorEvaluationGate(Application);
const fourthArbitrator = makeFourthArbitratorController({
  Application,
  Evaluation: getModuleByApplicationModel(Application).Evaluation,
});

// المسودة حرة والتقديم صارم: نمرّر حالة الطلب المحمّل إلى مخطط Zod دون أن تظهر
// في البيانات نفسها (خاصية غير قابلة للعدّ، فيتجاهلها الموديل والـ JSON).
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
    (req) => buildCreateGeneralApplicationSchema(req.user?.role, uploadedProofItemPaths(req.files)),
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
    (req) => buildUpdateGeneralApplicationSchema(req.user?.role, uploadedProofItemPaths(req.files)),
    "body",
  ),
  eligibilityGate,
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

router.delete(
  "/:id/proofs",
  auth,
  allowRoles("applicant", "judge", "admin", "supervisor"),
  writeLimiter,
  deleteProof,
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
  fourthArbitratorEvaluationGate,
  parseFormDataBody,
  validate(createEvaluationSchema),
  createEvaluation,
);
router.put(
  "/:id/evaluations/:evaluationId",
  auth,
  allowRoles("judge"),
  writeLimiter,
  awardNotOpenGate,
  fourthArbitratorEvaluationGate,
  parseFormDataBody,
  validate(updateEvaluationSchema),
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
/* المحكم الرابع: استعلام الأهلية ثم التفعيل بعد اكتمال المحكّمين الثلاثة */
router.get(
  "/:id/fourth-arbitrator",
  auth,
  allowRoles("admin", "supervisor"),
  fourthArbitrator.status,
);
router.post(
  "/:id/fourth-arbitrator",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  awardNotOpenGate,
  parseFormDataBody,
  validate(activateFourthArbitratorSchema),
  fourthArbitrator.activate,
);

module.exports = router;
