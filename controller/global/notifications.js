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
    ).lean();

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
  const [notification, registrations] = await Promise.all([
    Notification.create({
      awardId,
      userId,
      category,
      type,
      title,
      message,
      notificationType,
      seen: false,
      link,
    }),
    FcmRegistration.find({ userId }).select("fid").lean(),
  ]);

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

/* بيبعت على FCM بحد أقصى 500 توكن في الطلب الواحد (حد FCM)، والدفعات بتتبعت مع بعض */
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

  const payload = {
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
  };

  const chunks = [];
  for (let i = 0; i < fids.length; i += 500) {
    chunks.push(fids.slice(i, i + 500));
  }

  const responses = await Promise.all(
    chunks.map((tokens) =>
      messaging.sendEachForMulticast({ ...payload, tokens }),
    ),
  );

  let sent = 0;
  let failed = 0;

  responses.forEach((response, chunkIndex) => {
    response.responses.forEach((r, idx) => {
      if (!r.success) {
        console.error(
          `[pushMulticast] token (${chunks[chunkIndex][idx]}) -> FAILED`,
          r.error?.code,
          r.error?.message,
        );
      }
    });

    sent += response.successCount;
    failed += response.failureCount;
  });

  return { sent, failed };
};

/*
 * إشعار ناس كتير بنفس الرسالة بأقل عدد استعلامات ممكن:
 * insertMany واحدة بدل create لكل واحد، وبحث FcmRegistration واحد (مع الإدخال بالتوازي).
 * بيرجّع { notifications, push: { sent, failed } }.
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

  const [notifications, registrations] = await Promise.all([
    Notification.insertMany(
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
    ),
    FcmRegistration.find({ userId: { $in: uniqueIds } })
      .select("userId fid")
      .lean(),
  ]);

  if (registrations.length === 0) {
    return { notifications, push: { sent: 0, failed: 0 } };
  }

  // كل مستخدم بيتبعتله الإشعار بالـnotificationId بتاعه
  const notificationIdByUser = new Map(
    notifications.map((n) => [String(n.userId), n._id]),
  );

  const fidsByUser = new Map();
  for (const registration of registrations) {
    const key = String(registration.userId);
    if (!fidsByUser.has(key)) fidsByUser.set(key, []);
    fidsByUser.get(key).push(registration.fid);
  }

  // الإرسال على FCM في الخلفية لأن الرد مايعتمدش عليه، وفشله بيتسجّل بس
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
 * إشعارات داخل التطبيق: قراءة + تعليم كمقروء.
 * كل الاستعلامات معتمدة على req.user._id من الـauth middleware، وmarkAsSeen
 * بيتأكد إن الإشعار تابع للمستخدم قبل التعديل.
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

    // الفلتر ثابت على userId بتاع الـtoken، مافيش مدخل من المستخدم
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

    // userId جوّه الفلتر: حتى لو حد عرف id إشعار حد تاني مش هيتعدّل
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

/* Handler لـ POST /send-notification-to-user، بيفحص البيانات وبيمررها لـ sendNotificationToUser */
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