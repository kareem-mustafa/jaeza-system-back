const { Schema } = require("mongoose");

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

  const researchScoreMax = L.researchScoreMax ?? 5;
  const researcherRoleScoreMax = L.researcherRoleScoreMax ?? 2;

  fields.councilApproved = [
    {
      _id: false,
      researchId: { type: Schema.Types.ObjectId },
      researchScore: { type: Number, min: 0, max: researchScoreMax },
      researcherRoleScore: { type: Number, min: 0, max: researcherRoleScoreMax },
      role: { type: String, trim: true, maxlength: 100 },
      quartile: { type: String, trim: true, maxlength: 100 },
      councilRating: { type: String, trim: true, maxlength: 100 },
      isSpecialized: { type: Boolean },
      score: { type: Number, min: 0 },
      note: { type: String, trim: true, maxlength: 2000 },
    },
  ];

  fields.researchScores = [
    {
      _id: false,
      researchId: { type: Schema.Types.ObjectId },
      researchScore: { type: Number, min: 0, max: researchScoreMax },
      researcherRoleScore: { type: Number, min: 0, max: researcherRoleScoreMax },
      role: { type: String, trim: true, maxlength: 100 },
      quartile: { type: String, trim: true, maxlength: 100 },
      councilRating: { type: String, trim: true, maxlength: 100 },
      isSpecialized: { type: Boolean },
      score: { type: Number, min: 0 },
      note: { type: String, trim: true, maxlength: 2000 },
    },
  ];

  // صفوف عرض الأبحاث كما ترسلها شاشة التحكيم: الدور والربع/درجة المجلس
  // والتخصص ودرجة الصف — تُحفظ كي تعود كما أُدخلت عند إعادة فتح التقييم.
  fields.researchEvaluations = [
    {
      _id: false,
      researchId: { type: Schema.Types.ObjectId },
      role: { type: String, trim: true, maxlength: 100 },
      quartile: { type: String, trim: true, maxlength: 100 },
      councilRating: { type: String, trim: true, maxlength: 100 },
      isSpecialized: { type: Boolean },
      score: { type: Number, min: 0, max: researchScoreMax + researcherRoleScoreMax },
      note: { type: String, trim: true, maxlength: 2000 },
    },
  ];

  fields.finalScore = { type: Number, min: 0, max: L.finalScore };

  fields.notes = { type: Schema.Types.Mixed, default: {} };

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
