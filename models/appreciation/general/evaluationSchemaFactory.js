// نموذج Mongoose لـالجائزة التقديرية للقطاع العام: مخطط البيانات.
const { Schema } = require("mongoose");

const buildEvaluationSchema = (config) => {
  const L = config.limits;

  const scipScore = { total: { type: Number, min: 0, max: L.scipScore.total } };
  for (const item of config.scipItems) {
    scipScore[item.key] = { type: Number, min: 0, max: item.max };
  }

  const activity = {
    total: { type: Number, min: 0, max: L.scientificActivity.total },
  };
  for (const item of config.activityItems) {
    activity[item.key] = { type: Number, min: 0, max: item.max };
  }

  const community = {
    total: { type: Number, min: 0, max: L.communityActivity.total },
  };
  for (const item of config.communityItems) {
    community[item.key] = { type: Number, min: 0, max: item.max };
  }

  const fields = {
    scipScore,
    scientificActivity: activity,
    communityActivity: community,
    finalScore: { type: Number, min: 0, max: L.finalScore },

    
    notes: { type: Schema.Types.Mixed, default: {} },
  };

  return new Schema(fields, { _id: false });
};

module.exports = { buildEvaluationSchema };
