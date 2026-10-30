//تقييم جائزة التشجيعية فى قطاعات العلوم الانسانية 
const { Schema, model, Types } = require("mongoose");

const evaluationSchema = new Schema(
  {
    councilApprovedResearchScore: { type: Number, min: 0, max: 45 },
    internationalResearchEvaluationScore: {
      total: { type: Number, min: 0, max: 15 },
      researchRoleScore: { type: Number, min: 0, max: 3 },
      publicationTierScore: { type: Number, min: 0, max: 12 },
    },
    scientificActivity: {
      total: { type: Number, min: 0, max: 40 },
      awardsGrantsPatents: { type: Number, min: 0, max: 5 },
      scientificBodyMembership: { type: Number, min: 0, max: 10 },
      conferenceParticipation: { type: Number, min: 0, max: 5 },
      publishedWorks_reviewActivities_thesisSupervision: {
        type: Number,
        min: 0,
        max: 10,
      },
      fundedResearch: { type: Number, min: 0, max: 5 },
      communityActivities: { type: Number, min: 0, max: 5 },
    },
    finalScore: { type: Number, min: 0, max: 100 },
  },
  { _id: false },
);

const evaluationHumanSectorSchema = new Schema(
  {
    _id: { type: Types.ObjectId, auto: true },
    awardId: { type: Types.ObjectId, ref: "Award" },
    applicantId: { type: Types.ObjectId, ref: "User" },
    judgmentId: { type: Types.ObjectId, ref: "User" },
    application: {
      type: Types.ObjectId,
      ref: "EncouragingApplicationHumanSector",
    },
    evaluation: evaluationSchema,
    statusOfJudgment: {
      type: String,
      enum: ["مقبول", "مرفوض", "مستبدل"],
    },
  },
  { timestamps: true },
);

evaluationHumanSectorSchema.index({ application: 1, judgmentId: 1 }, { unique: true });

module.exports = model(
  "EncouragingEvaluationHumanSector",
  evaluationHumanSectorSchema,
);
