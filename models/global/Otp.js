// نموذج Mongoose لـمشترك: model Otp، الحقول: _id، userId، email، otp، type، expiresAt، consumed، attempts.
const { Schema, model, Types } = require("mongoose");

const OTP_TTL_MINUTES = 10;

const otpSchema = new Schema(
  {
    _id: { type: Types.ObjectId, auto: true },
    userId: { type: Types.ObjectId, ref: "User", required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    otp: { type: String, required: true },
    type: {
      type: String,
      enum: ["email_verification", "password_reset"],
      default: "email_verification",
    },
    expiresAt: {
      type: Date,
      required: true,
      default: () => new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000),
    },
    consumed: { type: Boolean, default: false },
    attempts: { type: Number, default: 0 },
  },
  { timestamps: true },
);

otpSchema.index({ userId: 1, type: 1, createdAt: -1 });
otpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 }); 

module.exports = model("Otp", otpSchema);
