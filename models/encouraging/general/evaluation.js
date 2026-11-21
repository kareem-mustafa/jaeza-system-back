// تقييم التقديم على جائزة الجامعة التشجيعية في قطاعات العلوم العامة
const { Schema, model, Types } = require("mongoose");
const { researchEvaluationsField } = require("../../humanAwards/researchEvaluationsField");
const { EVALUATION_LIMITS: L } = require("../../../utils/encouraging/general/evaluationLimits");

const evaluationSchema = new Schema(
  {
    scipScore: {
      total: { type: Number, min: 0, max: L.scipScore.total },
      citationsScore: { type: Number, min: 0, max: L.scipScore.citationsScore },
      hindexScore: { type: Number, min: 0, max: L.scipScore.hindexScore },
    },
    internationalResearchEvaluationScore: {
      total: {
        type: Number,
        min: 0,
        max: L.internationalResearchEvaluationScore.total,
      },
      researchRoleScore: {
        type: Number,
        min: 0,
        max: L.internationalResearchEvaluationScore.researchRoleScore,
      },
      quartileScore: {
        type: Number,
        min: 0,
        max: L.internationalResearchEvaluationScore.quartileScore,
      },
    },
    scientificActivity: {
      total: { type: Number, min: 0, max: L.scientificActivity.total },
      awardsGrantsPatents: {
        type: Number,
        min: 0,
        max: L.scientificActivity.awardsGrantsPatents,
      },
      scientificBodyMembership: {
        type: Number,
        min: 0,
        max: L.scientificActivity.scientificBodyMembership,
      },
      conferenceParticipation: {
        type: Number,
        min: 0,
        max: L.scientificActivity.conferenceParticipation,
      },
      academicActivities: {
        type: Number,
        min: 0,
        max: L.scientificActivity.academicActivities,
      },
      fundedResearch: {
        type: Number,
        min: 0,
        max: L.scientificActivity.fundedResearch,
      },
      communityActivities: {
        type: Number,
        min: 0,
        max: L.scientificActivity.communityActivities,
      },
    },
    // تفصيل اختياري لكل بحث؛ عند غيابه تُستخدم درجات القسم الإجمالية كما هي.
    researchScores: [
      {
        _id: false,
        researchId: { type: Types.ObjectId },
        quartileScore: { type: Number, min: 0, max: 6 },
        researcherRoleScore: { type: Number, min: 0, max: 1 },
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
      ref: "EncouragingApplicationGeneralSector",
    },
    evaluation: evaluationSchema,
    statusOfJudgment: {
      type: String,
      enum: ["قيد المراجعة", "مقبول", "مرفوض", "مستبدل"],
      default: "قيد المراجعة",
    },
    lockedByJudgeAt: { type: Date, default: null },
  },
  { timestamps: true },
);
evaluationGeneralSectorSchema.index(
  { application: 1, judgmentId: 1 },
  { unique: true },
);

module.exports = model(
  "EncouragingEvaluationGeneralSector",
  evaluationGeneralSectorSchema,
);
