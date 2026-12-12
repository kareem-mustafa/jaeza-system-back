// نموذج Mongoose لمشترك: model AuditLog، الحقول: _id، entityType، entityId، field، before، after، reason، actor، actorRole، at.
const { Schema, model } = require("mongoose");

const auditLogSchema = new Schema(
  {
    _id: { type: Schema.Types.ObjectId, auto: true },
    entityType: {
      type: String,
      required: true,
      enum: ["lock", "evaluation", "note"],
    },
    entityId: { type: Schema.Types.ObjectId, required: true },
    field: { type: String, required: true, trim: true },
    before: { type: Schema.Types.Mixed, default: null },
    after: { type: Schema.Types.Mixed, default: null },
    reason: { type: String, trim: true, default: null },
    actor: { type: Schema.Types.ObjectId, ref: "User" },
    actorRole: { type: String, trim: true },
    at: { type: Date, default: Date.now },
  },
  { timestamps: false },
);

auditLogSchema.index({ entityType: 1, entityId: 1, at: -1 });
auditLogSchema.index({ entityType: 1, at: -1 });

module.exports = model("AuditLog", auditLogSchema);
