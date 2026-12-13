const { Schema, model } = require("mongoose");

const applicationNoteSchema = new Schema(
  {
    _id: { type: Schema.Types.ObjectId, auto: true },
    targetType: {
      type: String,
      required: true,
      enum: ["judge", "evaluation", "application"],
    },
    targetId: { type: Schema.Types.ObjectId, required: true },
    // يُملأ عندما يكون الهدف تابعًا لطلب (تحكيم/طلب، أو محكّم مع applicationId صريح)
    application: { type: Schema.Types.ObjectId, default: null },
    // صاحبه المتقدم — يُسهّل فلترة «ملاحظاتي» للمتقدم دون مسح كل الطلبات
    applicant: { type: Schema.Types.ObjectId, ref: "User", default: null },
    body: {
      type: String,
      required: true,
      trim: true,
      maxlength: [2000, "الملاحظة يجب ألا تتجاوز 2000 حرف"],
    },
    // الجمهور الوحيد للملاحظة؛ visibleToApplicant مشتق منه للتوافق (applicant فقط).
    // القيم الأساسية: applicant (المتقدم والإدارة) وinternal (الإدارة فقط) وjudge (المحكم)؛
    // applicant_and_admin/admin_only أسماء بديلة مقبولة وتُخزَّن بمقابلها الأساسي.
    visibility: {
      type: String,
      enum: ["applicant", "judge", "internal", "applicant_and_admin", "admin_only"],
      default: "applicant",
    },
    status: {
      type: String,
      enum: ["active", "archived"],
      default: "active",
    },
    visibleToApplicant: { type: Boolean, default: true },
    notifyApplicant: { type: Boolean, default: false },
    notifyJudge: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

applicationNoteSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });
applicationNoteSchema.index({ applicant: 1, visibility: 1, createdAt: -1 });
applicationNoteSchema.index({ application: 1, createdAt: -1 });

module.exports = model("ApplicationNote", applicationNoteSchema);
