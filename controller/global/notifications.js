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

  const { sent, failed } = await pushMulticast({
    title,
    message,
    link,
    notificationId: notification._id,
    notificationType,
    fids,
  });

  return {
    notification,
    push: {
      sent,
      failed,
    },
  };
};

/* بيبعت على FCM على أكتر من 500 توكن في الطلب الواحد (حد FCM) */
const pushMulticast = async ({
  title,
  message,
  link,
  notificationId,
  notificationType,
  fids,
}) => {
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
        notificationId: String(notificationId),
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
            `[pushMulticast] token[${idx}] (${chunk[idx]}) -> FAILED`,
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

  return { sent, failed };
};

/*
 * إشعار ناس كتير بنفس الرسالة بأقل عدد استعلامات ممكن:
 * insertMany واحدة بدل Notification.create لكل واحد، وبحث FcmRegistration
 * واحد بدل بحث لكل مستخدم. بيرجّع { notifications, push: { sent, failed } }.
 */
const sendNotificationToUsers = async ({
  userIds,
  title,
  message,
  notificationType,
  category,
  type,
  awardId = null,
  link = null,
}) => {
  const uniqueIds = [...new Set(userIds.map(String))];
  if (uniqueIds.length === 0) {
    return { notifications: [], push: { sent: 0, failed: 0 } };
  }

  // 1. إشعارات الداتابيز كلها في عملية واحدة
  const notifications = await Notification.insertMany(
    uniqueIds.map((userId) => ({
      awardId,
      userId,
      category,
      type,
      title,
      message,
      notificationType,
      seen: false,
      link,
    })),
    { ordered: false },
  );

  // 2. كل الأجهزة المسجلة للمستخدمين دول في بحث واحد
  const registrations = await FcmRegistration.find({
    userId: { $in: uniqueIds },
  })
    .select("userId fid")
    .lean();

  if (registrations.length === 0) {
    return { notifications, push: { sent: 0, failed: 0 } };
  }

  // 3. كل توكن بيبعت بالـnotificationId بتاع صاحبه (نداء واحد لكل مستخدم)
  const notificationIdByUser = new Map(
    notifications.map((n) => [String(n.userId), n._id]),
  );

  const fidsByUser = new Map();
  for (const registration of registrations) {
    const key = String(registration.userId);
    if (!fidsByUser.has(key)) fidsByUser.set(key, []);
    fidsByUser.get(key).push(registration.fid);
  }

  let sent = 0;
  let failed = 0;

  for (const [userId, fids] of fidsByUser) {
    const notificationId = notificationIdByUser.get(userId);
    if (!notificationId) continue;

    const result = await pushMulticast({
      title,
      message,
      link,
      notificationId,
      notificationType,
      fids,
    });

    sent += result.sent;
    failed += result.failed;
  }

  return { notifications, push: { sent, failed } };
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
  sendNotificationToUsers,
  sendNotificationByAdmin,
  registerFcmToken,
  unregisterFcmToken,
  listNotifications,
  getUnreadCount,
  markAsSeen,
  markAllAsSeen,
};
