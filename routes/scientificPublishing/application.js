const express = require("express");
const auth = require("../../middleware/auth");
const { allowRoles } = require("../../middleware/roles");
const validate = require("../../middleware/validate");
const {
  generalLimiter,
  writeLimiter,
} = require("../../middleware/rateLimiter");
const { upload, verifyUploadedFiles } = require("../../utils/multer");
const parseFormDataBody = require("../../middleware/parseFormDataBody");
const loadApplicationForUpdate = require("../../middleware/loadApplicationForUpdate");
const {
  createApplicationSchema,
  updateApplicationSchema,
  assignJudgersSchema,
  updateJournalEntryStatusSchema,
  updateApplicationStatusSchema,
  submitGrievanceSchema,
} = require("../../validators/scientificPublishing/applicationValidators");
const {
  createApplication,
  updateApplication,
  deleteJournalEntry,
  deleteApplication,
  getApplication,
  getAllApplications,
  getJudgeApplications,
  getApplicationByUserId,
  assignJudgers,
  updateJournalEntryStatus,
  updateApplicationStatus,
  submitGrievance,
  listGrievanceApplications,
} = require("../../controller/scientificPublishing/application");
const {
  generateApplicationReportPDF,
} = require("../../controller/scientificPublishing/Generateapplicationreportpdf");

const router = express.Router();
router.use(generalLimiter);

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
  validate(createApplicationSchema),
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
  validate(updateApplicationSchema),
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
  validate(submitGrievanceSchema),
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
  "/:id/journals/:journal_ISSN",
  auth,
  allowRoles("applicant", "judge", "admin", "supervisor"),
  writeLimiter,
  deleteJournalEntry,
);

/* -------------------------------- تعيين محكم -------------------------------- */
router.patch(
  "/:id/judges",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  parseFormDataBody,
  validate(assignJudgersSchema),
  assignJudgers,
);

/* -------------------------------- تغيير حالة بحث -------------------------------- */
router.patch(
  "/:id/journals/:journal_ISSN/status",
  auth,
  allowRoles("judge", "admin", "supervisor"),
  writeLimiter,
  parseFormDataBody,
  validate(updateJournalEntryStatusSchema),
  updateJournalEntryStatus,
);

/* -------------------------------- تغيير حالة الطلب -------------------------------- */
router.patch(
  "/:id/status",
  auth,
  allowRoles("admin", "judge", "supervisor"),
  writeLimiter,
  parseFormDataBody,
  validate(updateApplicationStatusSchema),
  updateApplicationStatus,
);

/* -------------------------------- توليد تقرير PDF -------------------------------- */
router.get(
  "/:applicationId/report",
  auth,
  allowRoles("admin", "supervisor", "judge"),
  generateApplicationReportPDF,
);

module.exports = router;
