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

  fields.fieldScores = [
    {
      _id: false,
      section: { type: String, trim: true },
      item: { type: String, trim: true, required: true },
      path: { type: String, trim: true },
      fieldKey: { type: String, trim: true, default: "score" },
      entryId: { type: String, trim: true, default: "" },
      label: { type: String, trim: true, maxlength: 500 },
      max: { type: Number, min: 0 },
      score: { type: Number, min: 0 },
      note: { type: String, trim: true, maxlength: 2000 },
    },
  ];
  fields.sectionTotals = { type: Schema.Types.Mixed, default: {} };

  return new Schema(fields, { _id: false });
};

module.exports = { buildEvaluationSchema };
