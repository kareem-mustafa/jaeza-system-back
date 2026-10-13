const express = require("express");
const auth = require("../../middleware/auth");
const { allowRoles } = require("../../middleware/roles");
const { writeLimiter } = require("../../middleware/rateLimiter");
const { verifyUploadedFiles } = require("../../utils/multer");
const parseFormDataBody = require("../../middleware/parseFormDataBody");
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

router.get("/judge/:judgeId", auth, getReportsByJudge);
router.get("/user/:userId", auth, getReportsByUser);
router.get("/application/:applicationId", auth, getReportsByApplication);
router.get("/award/:awardId", auth, getReportsByAward);
router.get("/:id", auth, getReportById);
router.get("/", auth, getAllReports);
router.delete(
  "/:id",
  auth,
  allowRoles("admin", "supervisor", "judge"),
  deleteReportById,
);

/* ------------------------- رفع التقرير الموقّع ------------------------- */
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