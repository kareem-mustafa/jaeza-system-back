const mongoose = require("mongoose");

// مستند أهلية لكل (متقدم + جائزة + قطاع) — القفل النشط واحد بس، والسجل في auditlogs.
// قرار الأهلية يُقرأ من هنا فقط: active + nextEligibleYear (سنة الإفراج الوحيدة).
const applicantEligibilitySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    prizeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Prize",
      required: true,
    },
    sectorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      required: true,
    },
    // سنة الإفراج: آخر سنة ممنوعة قبلها — قبلها ممنوع وبعدها مسموح.
    nextEligibleYear: {
      type: Number,
      required: true,
      min: 1900,
      max: 2200,
    },
    // سنة آخر مشاركة (اختيارية) — تُحفظ بس لما الأدمن يدخلها أو عند التقديم الفعلي.
    lastParticipationYear: { type: Number, default: null, min: 1900, max: 2200 },
    lastParticipationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ApplicationParticipation",
      default: null,
    },
    origin: {
      type: String,
      enum: ["submission", "exception"],
      default: "submission",
    },
    reason: { type: String, default: null, maxlength: 500 },
    active: { type: Boolean, default: true },
    bookedAt: { type: Date, default: null },
    bookingExpiresAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

// قفل نشط واحد فقط لكل ثلاثية (متقدم + جائزة + قطاع).
applicantEligibilitySchema.index(
  { userId: 1, prizeId: 1, sectorId: 1 },
  { unique: true, partialFilterExpression: { active: true } },
);
applicantEligibilitySchema.index({ userId: 1, active: 1, nextEligibleYear: -1 });
applicantEligibilitySchema.index({ nextEligibleYear: -1 });
applicantEligibilitySchema.index({ prizeId: 1, sectorId: 1 });

module.exports = mongoose.model("ApplicantEligibility", applicantEligibilitySchema);
