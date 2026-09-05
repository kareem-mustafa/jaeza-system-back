const { Schema, model, Types } = require("mongoose");

// سجل كل حركة في الموقع: دخول / خروج / تسجيل / مشاهدة / تعديل ...
const activityLogSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", default: null, index: true },
    email: { type: String, default: null },
    username: { type: String, default: null },
    role: { type: String, default: null },
    action: { type: String, required: true, index: true },
    method: { type: String },
    path: { type: String },
    userAgent: { type: String },
    statusCode: { type: Number },
    durationMs: { type: Number },
    details: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true },
);

activityLogSchema.index({ createdAt: -1 });

module.exports = model("ActivityLog", activityLogSchema);
