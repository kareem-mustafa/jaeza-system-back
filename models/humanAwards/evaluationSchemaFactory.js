// بناء مخطط التقييم من إعدادات كل جائزة حتى لا تتكرر حدود الحقول بين
// موديل Grades وموديل Evaluation (نفس السقوف ونفس البنود في الاثنين).

const { Schema } = require("mongoose");
const { researchEvaluationsField } = require("./researchEvaluationsField");

const buildEvaluationSchema = (config) => {
  const L = config.limits;

  const fields = {
    councilApprovedResearchScore: {
      type: Number,
      min: 0,
      max: L.publishing,
    },
  };

  if (L.researchEvaluation) {
    fields.internationalResearchEvaluationScore = {
      total: { type: Number, min: 0, max: L.researchEvaluation.total },
      researchTypeScore: {
        type: Number,
        min: 0,
        max: L.researchEvaluation.researchTypeScore,
      },
      researchRoleScore: {
        type: Number,
        min: 0,
        max: L.researchEvaluation.researchRoleScore,
      },
    };
  }

  const activity = {
    total: { type: Number, min: 0, max: L.activity.total },
  };
  for (const item of config.activityItems) {
    activity[item.key] = { type: Number, min: 0, max: item.max };
  }
  fields.scientificActivity = activity;

  if (L.community) {
    fields.communityActivities = {
      total: { type: Number, min: 0, max: L.community.total },
      communityActivitiesSub: {
        type: Number,
        min: 0,
        max: L.community.communityActivitiesSub,
      },
      administrativePositions: {
        type: Number,
        min: 0,
        max: L.community.administrativePositions,
      },
    };
  }

  fields.finalScore = { type: Number, min: 0, max: L.finalScore };
  fields.researchEvaluations = researchEvaluationsField();

  fields.researchScores = [
    {
      _id: false,
      researchId: { type: Schema.Types.ObjectId },
      researchScore: {
        type: Number,
        min: 0,
        max: config.researchDetail.maxResearchScore,
      },
      researcherRoleScore: {
        type: Number,
        min: 0,
        max: config.researchDetail.maxRoleScore,
      },
    },
  ];

  return new Schema(fields, { _id: false });
};

module.exports = { buildEvaluationSchema };
