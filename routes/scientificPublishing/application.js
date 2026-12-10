// مسارات جائزة النشر العلمي على /api/scientific-publishing/applications: POST /، PUT /:id، GET /grievance/list، PATCH /:id/grievance، GET /user/:userId، GET /all، GET /judge، GET /:id، وغيرها (14 مسارًا).
const express = require("express");
const auth = require("../../middleware/auth");
const { allowRoles } = require("../../middleware/auth");
const validate = require("../../middleware/validate");
const {
  generalLimiter,
  writeLimiter,
} = require("../../middleware/rateLimiter");
const { upload, verifyUploadedFiles } = require("../../utils/multer");
const parseFormDataBody = require("../../middleware/parseFormDataBody");
const loadApplicationForUpdate = require("../../middleware/loadApplicationForUpdate");
const Application = require("../../models/scientificPublishing/Application");
const { makeAwardNotOpenGate } = require("../../utils/awardStatus");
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
} = require("../../controller/scientificPublishing/GenerateApplicationReportPdf");

const router = express.Router();
router.use(generalLimiter);
const awardNotOpenGate = makeAwardNotOpenGate(Application);

const allFiles = upload.any();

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
  "/:id/journals/:journal_id",
  auth,
  allowRoles("applicant", "judge", "admin", "supervisor"),
  writeLimiter,
  deleteJournalEntry,
);

router.patch(
  "/:id/judges",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  awardNotOpenGate,
  parseFormDataBody,
  validate(assignJudgersSchema),
  assignJudgers,
);

router.patch(
  "/:id/journals/:journal_id/status",
  auth,
  allowRoles("judge", "admin", "supervisor"),
  writeLimiter,
  awardNotOpenGate,
  parseFormDataBody,
  validate(updateJournalEntryStatusSchema),
  updateJournalEntryStatus,
);


const judgeAwardNotOpenGate = async (req, res, next) => {
  if (req.user?.role !== "judge") return next();
  return awardNotOpenGate(req, res, next);
};

router.patch(
  "/:id/status",
  auth,
  allowRoles("admin", "judge", "supervisor"),
  writeLimiter,
  judgeAwardNotOpenGate,
  parseFormDataBody,
  validate(updateApplicationStatusSchema),
  updateApplicationStatus,
);

router.get(
  "/:applicationId/report",
  auth,
  allowRoles("admin", "supervisor", "judge"),
  generateApplicationReportPDF,
);

module.exports = router;
