const { Schema, model, Types } = require("mongoose");

// سجل كل حركة في الموقع: دخول / خروج / تسجيل / مشاهدة / تعديل ...
const activityLogSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", index: true },
    email: { type: String },
    username: { type: String },
    role: { type: String },
    action: { type: String, required: true, index: true },
    method: { type: String },
    path: { type: String },
    userAgent: { type: String },
    statusCode: { type: Number },
    durationMs: { type: Number },
    details: { type: Schema.Types.Mixed },
  },
  { timestamps: true },
);

activityLogSchema.index({ createdAt: -1 });

module.exports = model("ActivityLog", activityLogSchema);