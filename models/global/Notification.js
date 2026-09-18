//الاشعارات
const { Schema, model, Types } = require("mongoose");

const notificationSchema = new Schema(
  {
    userId: {
      type: Types.ObjectId,
      ref: "User",
    },

    awardId: {
      type: Types.ObjectId,
      ref: "Award",
    },

    category: {
      type: Types.ObjectId,
      ref: "Category",
      required: true,
    },

    type: {
      type: Types.ObjectId,
      ref: "Prize",
      required: true,
    },

    title: {
      type: String,
    },

    message: {
      type: String,
    },

    notificationType: {
      type: String,
    },

    seen: {
      type: Boolean,
      default: false,
    },

    // الصفحة التي سيتم فتحها عند الضغط على الإشعار
    link: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

module.exports = model("Notification", notificationSchema);