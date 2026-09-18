const Notification = require("../../models/global/Notification");
const FcmRegistration = require("../../models/global/FcmRegistration");
const { messaging } = require("../../config/firebase-admin");

const sendNotificationToUser = async ({
  userId,
  title,
  message,
  notificationType,
  category,
  type,
  awardId = null,
  link = null,
}) => {
  // 1. Save notification in MongoDB
  const notification = await Notification.create({
    userId,
    awardId,
    category,
    type,
    title,
    message,
    notificationType,
    seen: false,
    link,
  });

  // 2. Get all devices for this user
  const registrations = await FcmRegistration.find({
    userId,
  }).lean();

  // User has no registered devices
  if (registrations.length === 0) {
    return {
      notification,
      push: {
        sent: 0,
        failed: 0,
      },
    };
  }

  const fids = registrations.map(
    (registration) => registration.fid,
  );

  let sent = 0;
  let failed = 0;

  // FCM supports up to 500 FIDs per multicast request
  for (let i = 0; i < fids.length; i += 500) {
    const chunk = fids.slice(i, i + 500);

    const messagePayload = {
      notification: {
        title,
        body: message,
      },

      data: {
        notificationId: String(notification._id),
        notificationType: notificationType || "",
        link: link || "",
      },

      webpush: {
        fcmOptions: {
          link: link
            ? `http://127.0.0.1:8080${link}`
            : "http://127.0.0.1:8080/",
        },
      },

      fids: chunk,
    };

    const response =
      await messaging.sendEachForMulticast(messagePayload);

    sent += response.successCount;
    failed += response.failureCount;
  }

  return {
    notification,
    push: {
      sent,
      failed,
    },
  };
};

module.exports = {
  sendNotificationToUser,
};