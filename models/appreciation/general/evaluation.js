//التقييم لجائزة التقديرية فى قطاعات العلوم العامة
const { Schema, model, Types } = require("mongoose");
const { researchEvaluationsField } = require("../../humanAwards/researchEvaluationsField");

const evaluationSchema = new Schema(
  {
    scipScore: {
      total: { type: Number, min: 0, max: 40 },
      citationsScore: { type: Number, min: 0, max: 15 },
      hindexScore: { type: Number, min: 0, max: 25 },
    },
    scientificActivity: {
      total: { type: Number, min: 0, max: 40 },
      awardsGrantsPatents: { type: Number, min: 0, max: 5 },
      scientificBodyMembership: { type: Number, min: 0, max: 5 },
      conferenceParticipation: { type: Number, min: 0, max: 5 },
      thesisSupervision: { type: Number, min: 0, max: 5 },
      publishedWorks: { type: Number, min: 0, max: 5 },
      reviewActivities: { type: Number, min: 0, max: 5 },
      fundedResearch: { type: Number, min: 0, max: 10 },
    },
    communityActivity: {
      total: { type: Number, min: 0, max: 20 },
      communityActivitySub: { type: Number, min: 0, max: 15 },
      administrativePositions: { type: Number, min: 0, max: 5 },
    },

    // ملاحظة المحكّم لكل بحث (من غير درجات لكل بحث في هذه الجائزة)
    researchScores: [
      {
        _id: false,
        researchId: { type: Types.ObjectId },
        note: { type: String, trim: true, maxlength: 1000, default: "" },
      },
    ],

    // بيانات المحكّم في تذييل الاستمارة + ملاحظات البنود (مفتاح البند → نص الملاحظة)
    reviewer: {
      name: { type: String, trim: true, maxlength: 500, default: "" },
      nationalId: { type: String, trim: true, maxlength: 500, default: "" },
      mobile: { type: String, trim: true, maxlength: 500, default: "" },
      specialization: { type: String, trim: true, maxlength: 500, default: "" },
      signature: { type: String, trim: true, maxlength: 500, default: "" },
    },
    notes: { type: Schema.Types.Mixed, default: {} },

    researchEvaluations: researchEvaluationsField(),
  },
  { _id: false },
);

const evaluationGeneralSectorSchema = new Schema(
  {
    _id: { type: Types.ObjectId, auto: true },
    awardId: { type: Types.ObjectId, ref: "Award" },
    applicantId: { type: Types.ObjectId, ref: "User" },
    judgmentId: { type: Types.ObjectId, ref: "User" },
    application: {
      type: Types.ObjectId,
      ref: "AppreciationApplicationGeneralSector",
    },
    evaluation: evaluationSchema,
    statusOfJudgment: {
      type: String,
      enum: ["قيد المراجعة", "مقبول", "مرفوض", "مستبدل"],
      default: "قيد المراجعة",
    },
  },
  { timestamps: true },
);

evaluationGeneralSectorSchema.index({ application: 1, judgmentId: 1 }, { unique: true });

module.exports = model(
  "AppreciationEvaluationGeneralSector",
  evaluationGeneralSectorSchema,
);
