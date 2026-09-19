const Category = require("../../models/global/Category");
const Prize = require("../../models/global/Prize");
const FcmRegistration = require("../../models/global/FcmRegistration");
const { sendNotificationToUser } = require("../global/notifications");

const testNotification = async (req, res) => {
  try {
    const userId = req.user._id;

    // 1. تأكد أن المستخدم عنده FID مسجل
    const registration = await FcmRegistration.findOne({
      userId,
    });

    if (!registration) {
      return res.status(404).json({
        message: "No FCM registration found for this user",
      });
    }

    // 2. هات أول Prize موجود
    const prize = await Prize.findOne();

    if (!prize) {
      return res.status(404).json({
        message: "No Prize found in database",
      });
    }

    // 3. هات Category مرتبطة بنفس الـ Prize
    const category = await Category.findOne({
      type: prize._id,
    });

    if (!category) {
      return res.status(404).json({
        message: "No Category found for this Prize",
      });
    }

    // 4. إرسال Notification
    const result = await sendNotificationToUser({
      userId,

      title: "Jayza Test Notification",

      message: "Test notification from notification service 🔔",

      notificationType: "TEST",

      // Category ObjectId
      category: category._id,

      // Prize ObjectId
      type: prize._id,

      awardId: null,

      link: "/",
    });

    return res.status(200).json({
      message: "Test notification sent successfully",
      result: {
        notificationId: result.notification._id,
        push: result.push,
        prize: prize.title,
        category: category.title,
      },
    });
  } catch (error) {
    console.error("Test notification error:", error);

    return res.status(500).json({
      message: "Test notification failed",
      error: error.message,
    });
  }
};

module.exports = {
  testNotification,
};