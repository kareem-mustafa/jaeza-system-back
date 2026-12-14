const { Schema, model } = require("mongoose");

const auditLogSchema = new Schema(
  {
    _id: { type: Schema.Types.ObjectId, auto: true },
    entityType: {
      type: String,
      required: true,
      // "lock" يُحتفظ بها للسجلات التاريخية قبل التوحيد على applicanteligibilities.
      enum: ["lock", "eligibility", "evaluation", "note", "application"],
    },
    entityId: { type: Schema.Types.ObjectId, required: true },
    field: { type: String, required: true, trim: true },
    // اسم الحقل كما يظهر في السجل، يُحفظ مع الداتا وقت الكتابة.
    fieldLabel: { type: String, trim: true, default: null },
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
