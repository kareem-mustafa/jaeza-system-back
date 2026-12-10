// نموذج Mongoose لـمشترك: model FcmRegistration، الحقول: _id، userId، fid، lastSeenAt.
const { Schema, model } = require("mongoose");

const fcmRegistrationSchema = new Schema(
  {
    _id: { type: Schema.Types.ObjectId, auto: true },
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    fid: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },

    lastSeenAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  },
);

module.exports = model("FcmRegistration", fcmRegistrationSchema);