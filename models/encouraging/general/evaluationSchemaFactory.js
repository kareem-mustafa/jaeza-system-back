// نموذج Mongoose لـالجائزة التشجيعية للقطاع العام: مخطط البيانات.
const { Schema } = require("mongoose");

const buildEvaluationSchema = (config) => {
  const L = config.limits;

  const publication = {
    total: { type: Number, min: 0, max: L.scipScore },
  };
  for (const item of config.publicationItems) {
    publication[item.key] = { type: Number, min: 0, max: item.max };
  }

  const research = {
    total: { type: Number, min: 0, max: L.researchEvaluation },
  };
  for (const item of config.researchItems) {
    research[item.key] = { type: Number, min: 0, max: item.max };
  }

  const activity = {
    total: { type: Number, min: 0, max: L.activity.total },
  };
  for (const item of config.activityItems) {
    activity[item.key] = { type: Number, min: 0, max: item.max };
  }

  const fields = {
    scipScore: publication,
    internationalResearchEvaluationScore: research,
    scientificActivity: activity,
    finalScore: { type: Number, min: 0, max: L.finalScore },
    
    notes: { type: Schema.Types.Mixed, default: {} },
  };

  return new Schema(fields, { _id: false });
};

module.exports = { buildEvaluationSchema };
