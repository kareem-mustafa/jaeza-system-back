// نموذج Mongoose لـمشترك: model Notification، الحقول: _id، awardId، userId، category، type، title، message، notificationType.
const { Schema, model, Types } = require("mongoose");

const notificationSchema = new Schema(
  {
    _id: { type: Types.ObjectId, auto: true },
    awardId: {
      type: Types.ObjectId,
      ref: "Award",
    },
    userId: {
      type: Types.ObjectId,
      ref: "User",
    },

    category: {
      type: Types.ObjectId,
      ref: "Category",
      default: null,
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

    link: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

 
notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, seen: 1 });

module.exports = model("Notification", notificationSchema);