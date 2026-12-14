const mongoose = require("mongoose");

// مشاركة واحدة داخل مستند الأهلية — بديل مجموعة applicationparticipations.
// التكرار ممنوع على مستوى applicationId (يُمنع في الكود عند الإدراج/التحديث).
const participationSchema = new mongoose.Schema(
  {
    applicationId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    awardId: { type: mongoose.Schema.Types.ObjectId, ref: "Award", default: null },
    prizeId: { type: mongoose.Schema.Types.ObjectId, ref: "Prize", default: null },
    sectorId: { type: mongoose.Schema.Types.ObjectId, ref: "Category", default: null },
    submissionYear: { type: Number, required: true, min: 1900, max: 3000 },
    submittedAt: { type: Date, required: true },
    applicationStatus: { type: String, required: true },
    source: {
      type: String,
      enum: ["submission", "backfill"],
      default: "submission",
    },
    note: { type: String, default: null },
    manuallyEditedAt: { type: Date, default: null },
    manuallyEditedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

// مستند أهلية لكل (متقدم + جائزة + قطاع) — القفل النشط واحد بس، والسجل في auditlogs.
// كل المشاركات جوه participations؛ أي طلب يُسجَّل أو تتغير حالته يُحدَّث مكانها بلا تكرار.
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
    participations: {
      type: [participationSchema],
      default: [],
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
applicantEligibilitySchema.index({ userId: 1, "participations.awardId": 1 });
applicantEligibilitySchema.index({ "participations.applicationId": 1 });

const ApplicantEligibility = mongoose.model("ApplicantEligibility", applicantEligibilitySchema);

ApplicantEligibility.participationSchema = participationSchema;

module.exports = ApplicantEligibility;
