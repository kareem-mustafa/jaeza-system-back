const express = require("express");
const auth = require("../../../middleware/auth");
const { allowRoles } = require("../../../middleware/roles");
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
const {
  createGeneralApplicationSchema,
  updateGeneralApplicationSchema,
  assignGeneralJudgersSchema,
  updateResearchEntryStatusSchema,
  updateGeneralApplicationStatusSchema,
  submitGeneralGrievanceSchema,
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
  updateResearchEntryStatus,
  updateApplicationStatus,
  submitGrievance,
  listGrievanceApplications,
} = require("../../../controller/superiority/general/application");
const {
  getSuggestedGrades,
  createEvaluation,
  updateEvaluation,
  deleteEvaluation,
  getAllEvaluations,
  getMyEvaluation,
  getEvaluationSummary,
} = require("../../../controller/superiority/general/evaluation");
const {
  createGeneralEvaluationSchema,
  updateGeneralEvaluationSchema,
} = require("../../../validators/superiority/generalEvaluationValidators");

const router = express.Router();
router.use(generalLimiter);

/* نفس المنطق المشترك في النشر العلمي، بس على موديل القطاع العام */
const loadApplicationForUpdate = makeLoadApplicationForUpdate(GeneralApplication);

const allFiles = upload.any();

/* -------------------------------- إنشاء طلب -------------------------------- */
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

/* -------------------------------- تعديل طلب -------------------------------- */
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

/* -------------------------------- التظلم -------------------------------- */
router.get(
  "/grievance/list",
  auth,
  allowRoles("applicant", "judge", "admin", "supervisor"),
  generalLimiter,
  listGrievanceApplications,
);

router.patch(
  "/:id/grievance",
  auth,
  allowRoles("applicant", "judge", "admin", "supervisor"),
  writeLimiter,
  parseFormDataBody,
  validate(submitGeneralGrievanceSchema),
  submitGrievance,
);

/* -------------------------------- عرض الطلبات -------------------------------- */
router.get(
  "/user/:userId",
  auth,
  allowRoles("admin", "supervisor", "applicant", "judge"),
  getApplicationByUserId,
);
router.get("/all", auth, allowRoles("admin", "supervisor"), getAllApplications);
router.get("/judge", auth, allowRoles("judge"), getJudgeApplications);
router.get("/:id", auth, getApplication);

/* -------------------------------- حذف طلب -------------------------------- */
router.delete(
  "/:id",
  auth,
  allowRoles("applicant", "judge", "admin", "supervisor"),
  writeLimiter,
  deleteApplication,
);

/* -------------------------------- حذف بحث من طلب -------------------------------- */
router.delete(
  "/:id/researches/:research_id",
  auth,
  allowRoles("applicant", "judge", "admin", "supervisor"),
  writeLimiter,
  deleteResearchEntry,
);

/* -------------------------------- تعيين محكمين -------------------------------- */
router.patch(
  "/:id/judges",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  parseFormDataBody,
  validate(assignGeneralJudgersSchema),
  assignJudgers,
);

/* -------------------------------- تغيير حالة بحث -------------------------------- */
router.patch(
  "/:id/researches/:research_id/status",
  auth,
  allowRoles("judge", "admin", "supervisor"),
  writeLimiter,
  parseFormDataBody,
  validate(updateResearchEntryStatusSchema),
  updateResearchEntryStatus,
);

/* -------------------------------- تغيير حالة الطلب -------------------------------- */
router.patch(
  "/:id/status",
  auth,
  allowRoles("admin", "judge", "supervisor"),
  writeLimiter,
  parseFormDataBody,
  validate(updateGeneralApplicationStatusSchema),
  updateApplicationStatus,
);

/* -------------------------------- الدرجات المقترحة -------------------------------- */
router.get(
  "/:id/grades",
  auth,
  allowRoles("admin", "supervisor", "judge", "applicant"),
  getSuggestedGrades,
);

/* -------------------------------- التقييمات -------------------------------- */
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
  parseFormDataBody,
  validate(createGeneralEvaluationSchema),
  createEvaluation,
);
router.put(
  "/:id/evaluations/:evaluationId",
  auth,
  allowRoles("judge"),
  writeLimiter,
  parseFormDataBody,
  validate(updateGeneralEvaluationSchema),
  updateEvaluation,
);
router.delete(
  "/:id/evaluations/:evaluationId",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  deleteEvaluation,
);

module.exports = router;
