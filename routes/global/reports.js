const express = require("express");
const auth = require("../../middleware/auth");
const { allowRoles } = require("../../middleware/roles");
const {
  getReportById,
  getAllReports,
  getReportsByJudge,
  getReportsByUser,
  getReportsByApplication,
  getReportsByAward,
  deleteReportById,
} = require("../../controller/global/reports");

const router = express.Router();

router.get("/judge/:judgeId", auth, getReportsByJudge);
router.get("/user/:userId", auth, getReportsByUser);
router.get("/application/:applicationId", auth, getReportsByApplication);
router.get("/award/:awardId", auth, getReportsByAward);
router.get("/:id", auth, getReportById);
router.get("/", auth, getAllReports);
router.delete("/:id", auth, allowRoles("admin", "supervisor"), deleteReportById);

module.exports = router;