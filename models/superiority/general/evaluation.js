//تقييم التقديم على جائزة التفوق فى قطاعات العلوم العامة
const { Schema, model, Types } = require("mongoose");
const { researchEvaluationsField } = require("../../humanAwards/researchEvaluationsField");

const evaluationSchema = new Schema(
  {
    scipScore: {
      total: { type: Number, min: 0, max: 35 },
      citationsScore: { type: Number, min: 0, max: 15 },
      hindexScore: { type: Number, min: 0, max: 20 },
    },
    internationalResearchEvaluationScore: {
      total: { type: Number, min: 0, max: 30 },
      researchRoleScore: { type: Number, min: 0, max: 6 },
      quartileScore: { type: Number, min: 0, max: 24 },
    },
    scientificActivity: {
      total: { type: Number, min: 0, max: 35 },
      awardsGrantsPatents: { type: Number, min: 0, max: 6 },
      scientificBodyMembership: { type: Number, min: 0, max: 4 },
      conferenceParticipation: { type: Number, min: 0, max: 4 },
      thesisSupervision: { type: Number, min: 0, max: 4 },
      publishedWorks: { type: Number, min: 0, max: 3 },
      reviewActivities: { type: Number, min: 0, max: 3 },
      fundedResearch: { type: Number, min: 0, max: 6 },
      communityActivities: { type: Number, min: 0, max: 5 },
    },
    // تفصيل اختياري لكل بحث؛ عند غيابه تُستخدم درجات القسم الإجمالية كما هي.
    researchScores: [
      {
        _id: false,
        researchId: { type: Types.ObjectId },
        quartileScore: { type: Number, min: 0, max: 4 },
        researcherRoleScore: { type: Number, min: 0, max: 0.5 },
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
      ref: "SuperiorityApplicationGeneralSector",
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
evaluationGeneralSectorSchema.index({ application: 1, judgmentId: 1 }, { unique: true })
module.exports = model(
  "SuperiorityEvaluationGeneralSector",
  evaluationGeneralSectorSchema,
);
