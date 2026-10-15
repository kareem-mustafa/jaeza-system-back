//تقييم جائزة التفوق فى قطاعات العلوم التطبيقية
const { Schema, model, Types } = require("mongoose");

const evaluationSchema = new Schema(
  {
    scipScore: {
      total: { type: Number, min: 0, max: 35 },
      citationsScore: { type: Number, min: 0, max: 15 },
      hindexScore: { type: Number, min: 0, max: 20 },
    },
    internationalResearchEvaluationScore: {
      total: { type: Number, min: 0, max: 35 },
      researchRoleScore: { type: Number, min: 0, max: 5 },
      quartileScore: { type: Number, min: 0, max: 30 },
    },
    scientificActivity: {
      total: { type: Number, min: 0, max: 30 },
      awardsGrantsPatents: { type: Number, min: 0, max: 5 },
      scientificBodyMembership: { type: Number, min: 0, max: 5 },
      conferenceParticipation: { type: Number, min: 0, max: 5 },
      academicActivities: { type: Number, min: 0, max: 5 },
      fundedResearch: { type: Number, min: 0, max: 5 },
      communityActivities: { type: Number, min: 0, max: 5 },
    },
    finalScore: { type: Number, min: 0, max: 100 },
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
      enum: ["مقبول", "مرفوض", "مستبدل"],
    },
  },
  { timestamps: true },
);

module.exports = model(
  "EncouragingEvaluationGeneralSector",
  evaluationGeneralSectorSchema,
);
