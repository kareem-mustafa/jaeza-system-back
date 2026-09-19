const express = require("express");
const auth = require("../../middleware/auth");
const {
  getReportById,
  getAllReports,
  getReportsByJudge,
  getReportsByUser,
  getReportsByJournal,
  getReportsByAward,
} = require("../../controller/global/reports");

const router = express.Router();

router.get("/judge/:judgeId", auth, getReportsByJudge);
router.get("/user/:userId", auth, getReportsByUser);
router.get("/journal/:journalId", auth, getReportsByJournal);
router.get("/award/:awardId", auth, getReportsByAward);
router.get("/:id", auth, getReportById);
router.get("/", auth, getAllReports);

module.exports = router;