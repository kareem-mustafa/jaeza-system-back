// نموذج Mongoose لـمشترك: model ActivityLog، الحقول: _id، userId، email، role، actor، action، actionKey، event.
const { Schema, model, Types } = require("mongoose");

const activityLogSchema = new Schema(
  {
    _id: { type: Types.ObjectId, auto: true },
    userId: { type: Types.ObjectId, ref: "User", index: true },
    email: { type: String },
    role: { type: String },

    actor: { type: String, index: true },

    action: { type: String, required: true },
    actionKey: { type: String, required: true, index: true },
    event: { type: String, required: true },

    method: { type: String },
    details: { type: Schema.Types.Mixed },
  },
  { timestamps: true },
);

activityLogSchema.index({ createdAt: -1 });

module.exports = model("ActivityLog", activityLogSchema);