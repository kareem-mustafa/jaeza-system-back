const mongoose = require("mongoose");
const Notification = require("../../models/global/Notification");
const FcmRegistration = require("../../models/global/FcmRegistration");
const { messaging } = require("../../config/firebase-admin");

// رابط الفرونت اللي بتفتح عليه الإشعار؛ قابل للتغيير في الـ.env
const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:4200";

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
        returnDocument: "after",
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
    awardId,
    userId,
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
          link: link ? `${FRONTEND_URL}/${link}` : FRONTEND_URL,
        },
      },

      tokens: chunk,
    };


    try {
      const response =
        await messaging.sendEachForMulticast(messagePayload);


      // مهم جدًا: نطبع تفاصيل كل رد لكل توكن على حدة
      response.responses.forEach((r, idx) => {
        if (r.success) {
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
/* =============================================================
   In-App Notifications — قراءة + تعليم كمقروء
   -------------------------------------------------------------
   ملاحظات أمنية مهمة:
   - كل الـqueries معتمدة على `req.user._id` من الـ auth middleware.
     مافيش أي endpoint بياخد userId من الـbody/الـquery، فالمستخدم
     مش بيقدر يعرض إشعارات حد تاني ولا يعدّلها.
   - `markAsSeen` بيتأكد إن الإشعار نفسه تابع للمستخدم قبل التعديل.
   - التواريخ: `createdAt: -1` (الأحدث أولاً).
   ============================================================= */

const getRequesterId = (req) => req.user && req.user._id;

const listNotifications = async (req, res, next) => {
  try {
    const userId = getRequesterId(req);
    if (!userId) {
      return res
        .status(401)
        .json({ success: false, message: "You must be logged in" });
    }

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(
      50,
      Math.max(1, parseInt(req.query.limit, 10) || 20),
    );

    //  الفلتر ثابت على userId بتاع الـtoken — مافيش مدخل من المستخدم
    const filter = { userId };

    const [data, total] = await Promise.all([
      Notification.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Notification.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      data,
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (error) {
    next(error);
  }
};

const getUnreadCount = async (req, res, next) => {
  try {
    const userId = getRequesterId(req);
    if (!userId) {
      return res
        .status(401)
        .json({ success: false, message: "You must be logged in" });
    }

    const count = await Notification.countDocuments({
      userId,
      seen: false,
    });

    return res.status(200).json({ success: true, count });
  } catch (error) {
    next(error);
  }
};

const markAsSeen = async (req, res, next) => {
  try {
    const userId = getRequesterId(req);
    if (!userId) {
      return res
        .status(401)
        .json({ success: false, message: "You must be logged in" });
    }

    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid notification id" });
    }

    //  `userId` جوّه الفلتر: حتى لو حد عرف id إشعار حد تاني،
    // الـupdate مش هيحصل ومش هيتبعتلوش بيانات.
    const notification = await Notification.findOneAndUpdate(
      { _id: id, userId },
      { seen: true },
      { returnDocument: "after" },
    ).lean();

    if (!notification) {
      return res
        .status(404)
        .json({ success: false, message: "Notification not found" });
    }

    return res.status(200).json({ success: true, data: notification });
  } catch (error) {
    next(error);
  }
};

const markAllAsSeen = async (req, res, next) => {
  try {
    const userId = getRequesterId(req);
    if (!userId) {
      return res
        .status(401)
        .json({ success: false, message: "You must be logged in" });
    }

    const result = await Notification.updateMany(
      { userId, seen: false },
      { seen: true },
    );

    return res.status(200).json({
      success: true,
      message: "All notifications marked as seen",
      modifiedCount: result.modifiedCount,
    });
  } catch (error) {
    next(error);
  }
};

/* ------------------------------ إرسال إشعار من الأدمن ------------------------------ */

/*
 * Express handler لـ POST /send-notification-to-user:
 * بياخد البيانات من الـbody، بيتأكد من صحتها، وبيمررها لـ sendNotificationToUser.
 * (sendNotificationToUser نفسها دالة مساعدة مش handler، فكانت الـroute بتبوظ بيه 500).
 */
const sendNotificationByAdmin = async (req, res, next) => {
  try {
    const {
      userId,
      title,
      message,
      notificationType,
      category,
      type,
      awardId,
      link,
    } = req.body;

    if (!userId || !title || !message || !type) {
      return res.status(400).json({
        success: false,
        message: "userId و title و message و type مطلوبون",
      });
    }
    if (!mongoose.isValidObjectId(userId)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف المستخدم غير صالح" });
    }
    if (!mongoose.isValidObjectId(type)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف نوع الجائزة غير صالح" });
    }
    if (category && !mongoose.isValidObjectId(category)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف الفئة غير صالح" });
    }
    if (awardId && !mongoose.isValidObjectId(awardId)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف الجائزة غير صالح" });
    }

    const result = await sendNotificationToUser({
      userId,
      title,
      message,
      notificationType,
      category,
      type,
      awardId,
      link,
    });

    return res.status(201).json({
      success: true,
      message: "تم إرسال الإشعار بنجاح",
      data: {
        notification: result.notification,
        push: result.push,
      },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  sendNotificationToUser,
  sendNotificationByAdmin,
  registerFcmToken,
  unregisterFcmToken,
  listNotifications,
  getUnreadCount,
  markAsSeen,
  markAllAsSeen,
};
