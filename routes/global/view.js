const express = require("express");
const auth = require("../../middleware/auth");
const {
  viewAttachment,
  downloadAttachment,
  viewReport,
  downloadReport,
} = require("../../controller/global/view");

const router = express.Router();

router.get("/view", auth, viewAttachment);
router.get("/download", auth, downloadAttachment);
router.get("/report/view", auth, viewReport);
router.get("/report/download", auth, downloadReport);

module.exports = router;