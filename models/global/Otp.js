const { Schema, model, Types } = require("mongoose");

const OTP_TTL_MINUTES = 15;

const otpSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", required: true, index: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    otp: { type: String, required: true },
    type: {
      type: String,
      enum: ["email_verification", "password_reset"],
      default: "email_verification",
      index: true,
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

otpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = model("Otp", otpSchema);