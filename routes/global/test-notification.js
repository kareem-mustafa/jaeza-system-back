const express = require("express");
const router = express.Router();

const auth = require("../../middleware/auth");

const {
  testNotification,
} = require("../../controller/global/test-notification");

router.post("/test", auth, testNotification);

module.exports = router;