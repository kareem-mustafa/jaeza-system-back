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

    // صفوف الأبحاث لكل بحث (درجة البحث + درجة دور الباحث) — تُغذّي بندَي
    // quartileScore وresearchRoleScore المجمّعَين في القسم أعلاه عند التعديل الاستثنائي.
    researchScores: [
      {
        _id: false,
        researchId: { type: Schema.Types.ObjectId },
        researchScore: {
          type: Number,
          min: 0,
          max: config.paperLimits?.maxPaperScore ?? 5,
        },
        researcherRoleScore: {
          type: Number,
          min: 0,
          max: config.paperLimits?.maxRoleScore ?? 2,
        },
        note: { type: String, trim: true, maxlength: 2000 },
      },
    ],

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
