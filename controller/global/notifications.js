const mongoose = require("mongoose");
const { GLOBAL_ERRORS } = require("../../config/formRules");
const Notification = require("../../models/global/Notification");
const FcmRegistration = require("../../models/global/FcmRegistration");
const { messaging } = require("../../config/firebase-admin");

const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:4200";

const registerFcmToken = async (req, res, next) => {
  try {
    const { fid } = req.body;

    if (!fid) {
      return res.status(400).json({ success: false, code: "FCM_TOKEN_REQUIRED", ...GLOBAL_ERRORS.FCM_TOKEN_REQUIRED });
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
    return next(error);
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

const pushMulticast = async ({
  title,
  message,
  link,
  notificationId,
  notificationType,
  fids,
}) => {

  // Firebase مُعطّل: messaging بيكون null من config/firebase-admin (الكود الأصلي هناك كتعليقات)
  if (!messaging || process.env.DISABLE_FCM === "true") return { sent: 0, failed: 0 };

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

  const notificationIdByUser = new Map(
    notifications.map((n) => [String(n.userId), n._id]),
  );

  const fidsByUser = new Map();
  for (const registration of registrations) {
    const key = String(registration.userId);
    if (!fidsByUser.has(key)) fidsByUser.set(key, []);
    fidsByUser.get(key).push(registration.fid);
  }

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

  // لكل مستخدم إشعار مختلف فلا يمكن دمج multicast واحد — لكن عبر المستخدمين
  // مستقلة تمامًا: دفعات متوازية محدودة العدد (10) بدل مستخدمًا مستخدمًا.
  const entries = [...fidsByUser.entries()].filter(([userId]) =>
    notificationIdByUser.get(userId),
  );
  const PUSH_CONCURRENCY = 10;
  for (let i = 0; i < entries.length; i += PUSH_CONCURRENCY) {
    const batch = entries.slice(i, i + PUSH_CONCURRENCY);
    const results = await Promise.all(
      batch.map(([userId, fids]) =>
        pushMulticast({
          title,
          message,
          link,
          notificationId: notificationIdByUser.get(userId),
          notificationType,
          fids,
        }).catch(() => ({ sent: 0, failed: 0 })),
      ),
    );
    for (const result of results) {
      sent += result.sent;
      failed += result.failed;
    }
  }

  return { sent, failed };
};

const unregisterFcmToken = async (req, res, next) => {
  try {
    const { fid } = req.body;

    if (!fid) {
      return res.status(400).json({ success: false, code: "FCM_TOKEN_REQUIRED", ...GLOBAL_ERRORS.FCM_TOKEN_REQUIRED });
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
    return next(error);
  }
};

const getRequesterId = (req) => req.user && req.user._id;

const listNotifications = async (req, res, next) => {
  try {
    const userId = getRequesterId(req);
    if (!userId) {
      return res.status(401).json({ success: false, code: "UNAUTHENTICATED", ...GLOBAL_ERRORS.UNAUTHENTICATED });
    }

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(
      50,
      Math.max(1, parseInt(req.query.limit, 10) || 20),
    );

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
    return next(error);
  }
};

const getUnreadCount = async (req, res, next) => {
  try {
    const userId = getRequesterId(req);
    if (!userId) {
      return res.status(401).json({ success: false, code: "UNAUTHENTICATED", ...GLOBAL_ERRORS.UNAUTHENTICATED });
    }

    const count = await Notification.countDocuments({
      userId,
      seen: false,
    });

    return res.status(200).json({ success: true, count });
  } catch (error) {
    return next(error);
  }
};

const markAsSeen = async (req, res, next) => {
  try {
    const userId = getRequesterId(req);
    if (!userId) {
      return res.status(401).json({ success: false, code: "UNAUTHENTICATED", ...GLOBAL_ERRORS.UNAUTHENTICATED });
    }

    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }

    const notification = await Notification.findOneAndUpdate(
      { _id: id, userId },
      { seen: true },
      { returnDocument: "after" },
    ).lean();

    if (!notification) {
      return res.status(404).json({ success: false, code: "NOTIFICATION_NOT_FOUND", ...GLOBAL_ERRORS.NOTIFICATION_NOT_FOUND });
    }

    return res.status(200).json({ success: true, data: notification });
  } catch (error) {
    return next(error);
  }
};

const markAllAsSeen = async (req, res, next) => {
  try {
    const userId = getRequesterId(req);
    if (!userId) {
      return res.status(401).json({ success: false, code: "UNAUTHENTICATED", ...GLOBAL_ERRORS.UNAUTHENTICATED });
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
    return next(error);
  }
};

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
      return res.status(400).json({ success: false, code: "NOTIFICATION_FIELDS_REQUIRED", ...GLOBAL_ERRORS.NOTIFICATION_FIELDS_REQUIRED });
    }
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    if (!mongoose.isValidObjectId(type)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    if (category && !mongoose.isValidObjectId(category)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    if (awardId && !mongoose.isValidObjectId(awardId)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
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
    return next(error);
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