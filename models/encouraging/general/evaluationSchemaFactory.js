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
    // قيم النموذج القديم المحفوظة عند الترحيل (quartileScore بسقف 30 / researchRoleScore بسقف 5).
    legacyQuartileScore: { type: Number, min: 0 },
    legacyResearchRoleScore: { type: Number, min: 0 },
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

  return new Schema(fields, { _id: false });
};

module.exports = { buildEvaluationSchema };
