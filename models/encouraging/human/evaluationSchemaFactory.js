const { Schema } = require("mongoose");

const buildEvaluationSchema = (config) => {
  const L = config.limits;

  const publishing =
    L.publishing && typeof L.publishing === "object"
      ? L.publishing
      : { council: L.publishing, international: L.publishing };

  const fields = {
    councilApprovedResearchScore: {
      type: Number,
      min: 0,
      max: publishing.council,
    },
    internationalResearchScore: {
      type: Number,
      min: 0,
      max: publishing.international,
    },
  };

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

  fields.councilApproved = [
    {
      _id: false,
      researchId: { type: Schema.Types.ObjectId },
      researchScore: { type: Number, min: 0, max: L.councilResearchScoreMax ?? 5 },
      // يُبقى للتوافق مع التقارير القديمة؛ صفوف المجلس الجديدة بلا دور باحث.
      researcherRoleScore: { type: Number, min: 0, max: 2 },
      note: { type: String, trim: true, maxlength: 2000 },
    },
  ];

  fields.researchScores = [
    {
      _id: false,
      researchId: { type: Schema.Types.ObjectId },
      researchScore: { type: Number, min: 0, max: L.internationalResearchScoreMax ?? 7 },
      researcherRoleScore: { type: Number, min: 0, max: L.researcherRoleScoreMax ?? 2 },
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
