const mongoose = require("mongoose");

// الوحدة الوحيدة لقفل الخمس سنوات: مستند لكل (متقدم + جائزة + قطاع) لفترة واحدة.
// قرار الأهلية يُقرأ من هنا فقط — لا حساب من المشاركات ولا كوليكشن أقفال موازٍ.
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
    // سنة بداية القفل (سنة التقديم أو سنة قرار الاستثناء)
    startYear: { type: Number, required: true },
    // سنة الإفراج = startYear + RESTRICTION_YEARS عند الإنشاء من تقديم
    releaseYear: { type: Number, required: true },
    lastParticipationYear: { type: Number, default: null },
    // يُحفظ = releaseYear للتوافق مع الفرونت والردود القائمة
    nextEligibleYear: { type: Number, default: null },
    lastParticipationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ApplicationParticipation",
      default: null,
    },
    origin: {
      type: String,
      enum: ["submission", "exception", "migration"],
      default: "submission",
    },
    reason: { type: String, default: null },
    openedEarlyFrom: { type: Date, default: null },
    active: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

    bookedAt: { type: Date, default: null },
    bookingExpiresAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// مستند واحد لكل ثلاثية وسنة إفراج — حتى غير النشط لا يتكرر بنفس سنة الإفراج.
applicantEligibilitySchema.index(
  { userId: 1, prizeId: 1, sectorId: 1, releaseYear: 1 },
  { unique: true },
);
// قفل نشط واحد فقط لكل ثلاثية مهما اختلفت الفترة.
applicantEligibilitySchema.index(
  { userId: 1, prizeId: 1, sectorId: 1 },
  { unique: true, partialFilterExpression: { active: true } },
);
applicantEligibilitySchema.index({ userId: 1, active: 1, releaseYear: -1 });

module.exports = mongoose.model("ApplicantEligibility", applicantEligibilitySchema);
