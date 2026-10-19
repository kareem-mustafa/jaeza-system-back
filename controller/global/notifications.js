const mongoose = require("mongoose");
const Notification = require("../../models/global/Notification");
const FcmRegistration = require("../../models/global/FcmRegistration");
const { messaging } = require("../../config/firebase-admin");

// رابط الفرونت اللي بتفتح عليه الإشعار؛ قابل للتغيير في الـ.env
const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:4200";

const UNAUTHORIZED = "يجب تسجيل الدخول أولاً";
const SERVER_ERROR = "حدث خطأ في الخادم";

/* تسجيل جهاز المستخدم لاستقبال إشعارات FCM */
const registerFcmToken = async (req, res) => {
  try {
    const { fid } = req.body;

    if (!fid) {
      return res
        .status(400)
        .json({ success: false, message: "معرّف الجهاز (FCM token) مطلوب" });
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
      },
    );

    return res.status(200).json({
      success: true,
      message: "تم تسجيل الجهاز للإشعارات بنجاح",
      data: registration,
    });
  } catch (error) {
    console.error("notifications registerFcmToken:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
  }
};

/* إشعار مستخدم واحد: حفظ الإشعار في الداتابيز + بعته على كل أجهزته */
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

  const registrations = await FcmRegistration.find({ userId }).lean();

  // المستخدم مالوش أجهزة مسجّلة
  if (registrations.length === 0) {
    return { notification, push: { sent: 0, failed: 0 } };
  }

  const fids = registrations.map((registration) => registration.fid);

  const { sent, failed } = await pushMulticast({
    title,
    message,
    link,
    notificationId: notification._id,
    notificationType,
    fids,
  });

  return { notification, push: { sent, failed } };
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
  // وضع القياس فقط: بيوقف إرسال FCM عشان البنش مايبعتش إشعارات حقيقية
  if (process.env.DISABLE_FCM === "true") return { sent: 0, failed: 0 };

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

    const response = await messaging.sendEachForMulticast(messagePayload);

    // نطبع تفاصيل كل رد لكل توكن على حدة
    response.responses.forEach((r, idx) => {
      if (!r.success) {
        console.error(
          `[pushMulticast] token[${idx}] (${chunk[idx]}) -> FAILED`,
          r.error?.code,
          r.error?.message,
        );
      }
    });

    sent += response.successCount;
    failed += response.failureCount;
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

  // الإرسال على FCM بيتم في الخلفية لأن الرد مايعتمدش على نتيجة الإرسال،
  // والكتابة في الداتابيز (فوق) خلصت بالفعل. فشل الإرسال بيتسجّل بس.
  const push = pushByUser({
    title,
    message,
    link,
    notificationType,
    fidsByUser,
    notificationIdByUser,
  }).catch((error) => {
    console.error("notifications pushByUser (background):", error?.message);
    return { sent: 0, failed: 0 };
  });

  return { notifications, push };
};

/* إرسال التوكنات لكل مستخدم على حدة (كل توكن بالفعل مجمّع جوّه fidsByUser) */
const pushByUser = async ({
  title,
  message,
  link,
  notificationType,
  fidsByUser,
  notificationIdByUser,
}) => {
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

  return { sent, failed };
};

/* إلغاء تسجيل جهاز المستخدم */
const unregisterFcmToken = async (req, res) => {
  try {
    const { fid } = req.body;

    if (!fid) {
      return res
        .status(400)
        .json({ success: false, message: "معرّف الجهاز (FCM token) مطلوب" });
    }

    const result = await FcmRegistration.deleteOne({
      userId: req.user._id,
      fid,
    });

    return res.status(200).json({
      success: true,
      message: "تم إلغاء تسجيل الجهاز بنجاح",
      deleted: result.deletedCount,
    });
  } catch (error) {
    console.error("notifications unregisterFcmToken:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
  }
};

/*
 * In-App Notifications — قراءة + تعليم كمقروء.
 * ملاحظات أمنية: كل الـqueries معتمدة على req.user._id من الـauth middleware،
 * وsendNotificationByAdmin بياخد userId من الـbody وبيتفحص قبل الاستخدام.
 * markAsSeen بيتأكد إن الإشعار نفسه تابع للمستخدم قبل التعديل. التواريخ: createdAt -1.
 */

const getRequesterId = (req) => req.user && req.user._id;

const listNotifications = async (req, res) => {
  try {
    const userId = getRequesterId(req);
    if (!userId) {
      return res
        .status(401)
        .json({ success: false, message: UNAUTHORIZED });
    }

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(
      50,
      Math.max(1, parseInt(req.query.limit, 10) || 20),
    );

    // الفلتر ثابت على userId بتاع الـtoken — مافيش مدخل من المستخدم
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
    console.error("notifications listNotifications:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
  }
};

const getUnreadCount = async (req, res) => {
  try {
    const userId = getRequesterId(req);
    if (!userId) {
      return res
        .status(401)
        .json({ success: false, message: UNAUTHORIZED });
    }

    const count = await Notification.countDocuments({
      userId,
      seen: false,
    });

    return res.status(200).json({ success: true, count });
  } catch (error) {
    console.error("notifications getUnreadCount:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
  }
};

const markAsSeen = async (req, res) => {
  try {
    const userId = getRequesterId(req);
    if (!userId) {
      return res
        .status(401)
        .json({ success: false, message: UNAUTHORIZED });
    }

    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "معرّف الإشعار غير صالح" });
    }

    // `userId` جوّه الفلتر: حتى لو حد عرف id إشعار حد تاني،
    // الـupdate مش هيحصل ومش هيتبعتلوش بيانات.
    const notification = await Notification.findOneAndUpdate(
      { _id: id, userId },
      { seen: true },
      { returnDocument: "after" },
    ).lean();

    if (!notification) {
      return res
        .status(404)
        .json({ success: false, message: "الإشعار غير موجود" });
    }

    return res.status(200).json({ success: true, data: notification });
  } catch (error) {
    console.error("notifications markAsSeen:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
  }
};

const markAllAsSeen = async (req, res) => {
  try {
    const userId = getRequesterId(req);
    if (!userId) {
      return res
        .status(401)
        .json({ success: false, message: UNAUTHORIZED });
    }

    const result = await Notification.updateMany(
      { userId, seen: false },
      { seen: true },
    );

    return res.status(200).json({
      success: true,
      message: "تم تعليم كل الإشعارات كمقروءة",
      modifiedCount: result.modifiedCount,
    });
  } catch (error) {
    console.error("notifications markAllAsSeen:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
  }
};

/*
 * Express handler لـ POST /send-notification-to-user:
 * بياخد البيانات من الـbody، بيتأكد من صحتها، وبيمررها لـ sendNotificationToUser.
 * (sendNotificationToUser نفسها دالة مساعدة مش handler، فكانت الـroute بتبوظ بيه 500).
 */
const sendNotificationByAdmin = async (req, res) => {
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
    if (error?.name === "ValidationError") {
      const first = Object.values(error.errors || {})[0];
      return res
        .status(400)
        .json({ success: false, message: first?.message || "بيانات غير صالحة" });
    }
    console.error("notifications sendNotificationByAdmin:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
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
