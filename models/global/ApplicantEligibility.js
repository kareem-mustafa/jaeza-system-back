/**
 * حالة أهلية المتقدّم — تُستخدم للحجز الذرّي (Atomic) عند الإرسال النهائي
 * حتى لا يستطيع مستخدم محجوب تجاوز القيد بإرسال طلبين في اللحظة نفسها.
 *
 * سجل واحد لكل مستخدم (Unique Index)، ويُحدَّث بشرط أن تكون السنة الحالية
 * قد بلغت nextEligibleYear أو أن يكون المستخدم قد سجّل مشاركة في نفس السنة.
 *
 * السجل حارسُ تزامن فقط، ومصدر الحقيقة هو ApplicationParticipation:
 * `bookedAt`/`bookingExpiresAt` يمكّنان من كشف حجز عالق (توقف الخادم بين
 * الحجز والحفظ) وتحريره عند الفحص التالي بعد انتهاء صلاحيته.
 */

const mongoose = require("mongoose");

const applicantEligibilitySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    lastParticipationYear: { type: Number, default: null },
    nextEligibleYear: { type: Number, default: null },
    lastParticipationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ApplicationParticipation",
      default: null,
    },

    /* لحظة الحجز ووقت انتهاء صلاحيته (حماية من الحجز العالق) */
    bookedAt: { type: Date, default: null },
    bookingExpiresAt: { type: Date, default: null },
  },
  { timestamps: true },
);

module.exports = mongoose.model("ApplicantEligibility", applicantEligibilitySchema);
