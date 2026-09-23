const Notification = require("../../models/global/Notification");
const FcmRegistration = require("../../models/global/FcmRegistration");
const { messaging } = require("../../config/firebase-admin");

const registerFcmToken = async (req, res, next) => {
  try {
    const { fid } = req.body;

    if (!fid) {
      return res.status(400).json({
        success: false,
        message: "FCM token is required",
      });
    }

    const userId = req.user._id;

    const registration = await FcmRegistration.findOneAndUpdate(
      { fid },
      {
        userId,
        fid,
        lastSeenAt: new Date(),
      },
      {
        new: true,
        upsert: true,
        setDefaultsOnInsert: true,
      }
    );

    return res.status(200).json({
      success: true,
      message: "FCM token registered successfully",
      data: registration,
    });
  } catch (error) {
    next(error);
  }
};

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

  console.log("[sendNotificationToUser] userId:", userId);

  // 2. Get all devices for this user
  const registrations = await FcmRegistration.find({
    userId,
  }).lean();

  console.log(
    "[sendNotificationToUser] registrations found:",
    registrations.length,
    registrations.map((r) => r.fid),
  );

  // User has no registered devices
  if (registrations.length === 0) {
    console.log("[sendNotificationToUser] لا يوجد أي FcmRegistration لهذا الـ userId");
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
            ? `http://localhost:4200/${link}`
            : "http://localhost:4200/",
        },
      },

      tokens: chunk,
    };

    console.log(
      "[sendNotificationToUser] sending messagePayload:",
      JSON.stringify(messagePayload, null, 2),
    );

    try {
      const response =
        await messaging.sendEachForMulticast(messagePayload);

      console.log(
        "[sendNotificationToUser] successCount:",
        response.successCount,
        "failureCount:",
        response.failureCount,
      );

      // مهم جدًا: نطبع تفاصيل كل رد لكل توكن على حدة
      response.responses.forEach((r, idx) => {
        if (r.success) {
          console.log(
            `[sendNotificationToUser] token[${idx}] (${chunk[idx]}) -> SUCCESS`,
            r.messageId,
          );
        } else {
          console.error(
            `[sendNotificationToUser] token[${idx}] (${chunk[idx]}) -> FAILED`,
            r.error?.code,
            r.error?.message,
          );
        }
      });

      sent += response.successCount;
      failed += response.failureCount;
    } catch (fcmErr) {
      console.error(
        "[sendNotificationToUser] sendEachForMulticast رمى خطأ:",
        fcmErr,
      );
      throw fcmErr;
    }
  }

  return {
    notification,
    push: {
      sent,
      failed,
    },
  };
};

const unregisterFcmToken = async (req, res, next) => {
  try {
    const { fid } = req.body;

    if (!fid) {
      return res.status(400).json({
        success: false,
        message: "FCM token is required",
      });
    }

    const result = await FcmRegistration.deleteOne({
      userId: req.user._id,
      fid,
    });

    return res.status(200).json({
      success: true,
      message: "FCM token unregistered successfully",
      deleted: result.deletedCount,
    });
  } catch (error) {
    next(error);
  }
};
module.exports = {
  sendNotificationToUser,
  registerFcmToken,
  unregisterFcmToken
};
