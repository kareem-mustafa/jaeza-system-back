const express = require("express");

const router = express.Router();

const auth = require("../../middleware/auth");

const {
  registerFid,
  sendTestNotification,
} = require("../../controller/global/notifications");





module.exports = router;