const express = require("express");

const router = express.Router();

const auth = require("../../middleware/auth");

const {registerFcmToken, sendNotificationToUser,unregisterFcmToken} = require("../../controller/global/notifications");

router.post("/register-fcm-token", auth, registerFcmToken);
router.post("/send-notification-to-user", auth, sendNotificationToUser);
router.delete("/unregister", auth, unregisterFcmToken);
module.exports = router;