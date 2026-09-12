const express = require("express");
const auth = require("../../middleware/auth");
const { allowRoles } = require("../../middleware/roles");
const validate = require("../../middleware/validate");
const { generalLimiter, writeLimiter } = require("../../middleware/rateLimiter");
const { upload, verifyUploadedFiles } = require("../../utils/multer");
const parseFormDataBody = require("../../middleware/parseFormDataBody");
const {
  createApplicationSchema,
  updateApplicationSchema,
  assignJudgersSchema,
  updateJournalEntryStatusSchema,
  updateApplicationStatusSchema,
} = require("../../validators/applicationValidators");
const {
  createApplication,
  updateApplication,
  deleteApplication,
  getApplication,
  assignJudgers,
  updateJournalEntryStatus,
  updateApplicationStatus,
  updateFinancialInfo,
} = require("../../controller/scientificPublishing/application");

const router = express.Router();
router.use(generalLimiter);

const applicationFiles = upload.fields([
  { name: "invoiceFile", maxCount: 1 },
  { name: "confirmationFile", maxCount: 1 },
  { name: "declarationFile", maxCount: 1 },

]);

router.post(
  "/",
  auth,
  allowRoles("applicant"),
  writeLimiter,
  applicationFiles,
  verifyUploadedFiles,
  parseFormDataBody,
  validate(createApplicationSchema),
  createApplication,
);

router.put(
  "/:id",
  auth,
  allowRoles("applicant"),
  writeLimiter,
  applicationFiles,
  verifyUploadedFiles,
  parseFormDataBody,
  validate(updateApplicationSchema),
  updateApplication,
);

router.delete(
  "/:id",
  auth,
  allowRoles("applicant"),
  writeLimiter,
  deleteApplication,
);

router.get("/:id", auth, getApplication);

router.patch(
  "/:id/judges",
  auth,
  allowRoles("admin", "coordinator"),
  writeLimiter,
  applicationFiles,
  verifyUploadedFiles,
  parseFormDataBody,
  validate(assignJudgersSchema),
  assignJudgers,
);

router.patch(
  "/:id/journals/:journalId/status",
  auth,
  allowRoles("judge", "admin"),
  writeLimiter,
  applicationFiles,
  verifyUploadedFiles,
  parseFormDataBody,
  validate(updateJournalEntryStatusSchema),
  updateJournalEntryStatus,
);

router.patch(
  "/:id/status",
  auth,
  allowRoles("admin", "judge"),
  writeLimiter,
  applicationFiles,
  verifyUploadedFiles,
  parseFormDataBody,
  validate(updateApplicationStatusSchema),
  updateApplicationStatus,
);

router.patch(
  "/:id/financial-info/:awardType",
  auth,
  allowRoles("applicant"),
  writeLimiter,
  applicationFiles,
  verifyUploadedFiles,
  updateFinancialInfo,
);

module.exports = router;
