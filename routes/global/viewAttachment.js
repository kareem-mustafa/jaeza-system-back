const express = require("express");
const auth = require("../../middleware/auth");
const { viewAttachment, downloadAttachment } = require("../../controller/global/viewAttachment");

const router = express.Router();

router.get("/view", auth, viewAttachment);
router.get("/download", auth, downloadAttachment);

module.exports = router;
