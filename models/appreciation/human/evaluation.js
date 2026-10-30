//التقييم لجائزة التقديرية فى قطاعات العلوم الانسانية
const { Schema, model, Types } = require("mongoose");

const evaluationSchema = new Schema(
  {
    councilApprovedResearchScore: { type: Number, min: 0, max: 40 },
    scientificActivity: {
      total: { type: Number, min: 0, max: 35 },
      awardsGrantsPatents: { type: Number, min: 0, max: 5 },
      scientificBodyMembership: { type: Number, min: 0, max: 5 },
      conferenceParticipation: { type: Number, min: 0, max: 5 },
      thesisSupervision: { type: Number, min: 0, max: 10 },
      publishedWorks_reviewActivities_fundedResearch_bookTranslation: {
        type: Number,
        min: 0,
        max: 20,
      },
    },
    communityActivities: {
      total: { type: Number, min: 0, max: 25 },
      communityActivitiesSub: { type: Number, min: 0, max: 20 },
      administrativePositions: { type: Number, min: 0, max: 5 },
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
      ref: "AppreciationApplicationHumanSector",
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
  "AppreciationEvaluationHumanSector",
  evaluationHumanSectorSchema,
);
