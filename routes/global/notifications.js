// مسارات مشترك على /api/notifications: POST /register-fcm-token، POST /send-notification-to-user، DELETE /unregister، GET /، GET /unread-count، PATCH /mark-all-seen، PATCH /:id/seen.
const express = require("express");

const router = express.Router();

const auth = require("../../middleware/auth");
const { allowRoles } = require("../../middleware/auth");
const { writeLimiter } = require("../../middleware/rateLimiter");

const {
  registerFcmToken,
  sendNotificationByAdmin,
  unregisterFcmToken,
  listNotifications,
  getUnreadCount,
  markAsSeen,
  markAllAsSeen,
} = require("../../controller/global/notifications");

router.post("/register-fcm-token", auth, registerFcmToken);
router.post(
  "/send-notification-to-user",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  sendNotificationByAdmin,
);
router.delete("/unregister", auth, unregisterFcmToken);


router.get("/", auth, listNotifications);
router.get("/unread-count", auth, getUnreadCount);
router.patch("/mark-all-seen", auth, markAllAsSeen);
router.patch("/:id/seen", auth, markAsSeen);

module.exports = router;