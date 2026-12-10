// مسارات مشترك على /api/reports: GET /judge/:judgeId، GET /user/:userId، GET /application/:applicationId، GET /award/:awardId، GET /:id، GET /، DELETE /:id، POST /application/:applicationId.
const express = require("express");
const auth = require("../../middleware/auth");
const { allowRoles } = require("../../middleware/auth");
const { writeLimiter } = require("../../middleware/rateLimiter");
const { verifyUploadedFiles } = require("../../utils/multer");
const parseFormDataBody = require("../../middleware/parseFormDataBody");
const validate = require("../../middleware/validate");
const { z } = require("zod");
const {
  getReportById,
  getAllReports,
  getReportsByJudge,
  getReportsByUser,
  getReportsByApplication,
  getReportsByAward,
  deleteReportById,
  signedReportUpload,
  prepareSignedReportUpload,
  uploadApplicationReport,
} = require("../../controller/global/reports");

const router = express.Router();

const reportsQuerySchema = z.object({
  page: z.coerce
    .number({ error: "رقم الصفحة يجب أن يكون رقماً" })
    .int({ error: "رقم الصفحة يجب أن يكون رقماً صحيحاً" })
    .min(1, { error: "رقم الصفحة يبدأ من 1" })
    .optional(),
  limit: z.coerce
    .number({ error: "حدود الصفحة يجب أن يكون رقماً" })
    .int({ error: "حدود الصفحة يجب أن يكون رقماً صحيحاً" })
    .min(1, { error: "حدود الصفحة يجب ألا تقل عن 1" })
    .max(100, { error: "حدود الصفحة يجب ألا تزيد عن 100" })
    .optional(),
   
  awardId: z.string().trim().optional(),
  uploaderName: z.string().trim().optional(),
  refNumber: z.string().trim().optional(),
});

const validateReportsQuery = validate(reportsQuerySchema, "query");

router.get("/judge/:judgeId", auth, validateReportsQuery, getReportsByJudge);
router.get("/user/:userId", auth, validateReportsQuery, getReportsByUser);
router.get("/application/:applicationId", auth, validateReportsQuery, getReportsByApplication);
router.get("/award/:awardId", auth, validateReportsQuery, getReportsByAward);
router.get("/:id", auth, getReportById);
router.get("/", auth, validateReportsQuery, getAllReports);
router.delete(
  "/:id",
  auth,
  allowRoles("admin", "supervisor", "judge"),
  deleteReportById,
);

 
router.post(
  "/application/:applicationId",
  auth,
  allowRoles("admin", "supervisor", "judge"),
  writeLimiter,
  prepareSignedReportUpload,
  signedReportUpload.any(),
  verifyUploadedFiles,
  parseFormDataBody,
  uploadApplicationReport,
);

module.exports = router;