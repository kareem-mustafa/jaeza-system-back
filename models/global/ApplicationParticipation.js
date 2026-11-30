/**
 * تسجيل مشاركة المتقدّم — أساس قيد الخمس سنوات.
 *
 * يُسجَّل مرة واحدة لكل طلب (Unique Index على applicationId)، ويحفظ سنة
 * الإرسال النهائي الفعلية بتوقيت Africa/Cairo. المسودة لا تُنشئ تسجيلًا.
 */

const mongoose = require("mongoose");

const participationSchema = new mongoose.Schema(
  {
    applicationId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      unique: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    awardId: { type: mongoose.Schema.Types.ObjectId, ref: "Award", default: null },
    sectorId: { type: mongoose.Schema.Types.ObjectId, ref: "Category", default: null },

    /* سنة الإرسال النهائي الناجح (وليس سنة إنشاء المسودة) */
    submissionYear: { type: Number, required: true, min: 1900, max: 3000 },
    submittedAt: { type: Date, required: true },
    applicationStatus: { type: String, required: true },

    /* مصدر التسجيل: تقديم فعلي أو تعبئة بيانات قديمة */
    source: {
      type: String,
      enum: ["submission", "backfill"],
      default: "submission",
    },
    note: { type: String, default: null },
  },
  { timestamps: true },
);

/* أحدث مشاركة للمستخدم (التحقق من الأهلية) */
participationSchema.index({ userId: 1, submissionYear: -1, submittedAt: -1 });
/* تقارير الإدارة */
participationSchema.index({ awardId: 1, submissionYear: -1 });

module.exports = mongoose.model("ApplicationParticipation", participationSchema);
