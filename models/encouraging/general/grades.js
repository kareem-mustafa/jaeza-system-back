//التقييم المقترح لجائزة التشجيعية فى قطاعات العلوم العامة
const { Schema, model, Types } = require("mongoose");

const evaluationSchema = new Schema(
  {
    scipScore: {
      total: { type: Number, min: 0, max: 35 },
      citationsScore: { type: Number, min: 0, max: 15 },
      hindexScore: { type: Number, min: 0, max: 20 },
    },
    internationalResearchEvaluationScore: {
      total: { type: Number, min: 0, max: 35 },
      researchRoleScore: { type: Number, min: 0, max: 5 },
      quartileScore: { type: Number, min: 0, max: 30 },
    },
    scientificActivity: {
      total: { type: Number, min: 0, max: 30 },
      awardsGrantsPatents: { type: Number, min: 0, max: 5 },
      scientificBodyMembership: { type: Number, min: 0, max: 5 },
      conferenceParticipation: { type: Number, min: 0, max: 5 },
      academicActivities: { type: Number, min: 0, max: 5 },
      fundedResearch: { type: Number, min: 0, max: 5 },
      communityActivities: { type: Number, min: 0, max: 5 },
    },
    finalScore: { type: Number, min: 0, max: 100 },
  },
  { _id: false },
);

const gradesSchema = new Schema(
  {
    _id: { type: Types.ObjectId, auto: true },
    awardId: { type: Types.ObjectId, ref: "Award" },
    applicantId: { type: Types.ObjectId, ref: "User" },
    application: {
      type: Types.ObjectId,
      ref: "EncouragingApplicationGeneralSector",
    },
    evaluation: evaluationSchema,
    scoreDetails: { type: [Schema.Types.Mixed], default: [] },
  },
  { timestamps: true },
);

gradesSchema.pre("validate", async function () {
  await this.populate("application");
  const app = this.application;
  if (!app) return;
  if (!this.evaluation) this.evaluation = {};
  const e = this.evaluation;
  for (const g of [
    "scipScore",
    "internationalResearchEvaluationScore",
    "scientificActivity",
  ])
    if (!e[g]) e[g] = {};
  const a = app.scientificActivity || {},
    n = (p) => p.split(".").reduce((v, k) => v?.[k], a)?.count || 0,
    cap = (k, v) =>
      Math.min(
        evaluationSchema.path(k)?.options.max || 0,
        Math.max(0, Math.round(v * 100) / 100),
      );
  e.scipScore.hindexScore = cap(
    "scipScore.hindexScore",
    (app.internationalPublishing?.hIndex || 0) * 1.5,
  );
  e.scipScore.citationsScore = cap(
    "scipScore.citationsScore",
    (app.internationalPublishing?.citations || 0) / 25,
  );
  const journals = app.internationalResearchEvaluation?.journals || [];
  const QUARTILE_POINTS = { q1: 6, q2: 5, q3: 4, q4: 3, other: 0 };
  e.internationalResearchEvaluationScore.researchRoleScore = cap(
    "internationalResearchEvaluationScore.researchRoleScore",
    journals.reduce(
      (s, x) =>
        s + (["باحث اول", "باحث مراسل"].includes(x.journalRole) ? 0.5 : 0),
      0,
    ),
  );
  e.internationalResearchEvaluationScore.quartileScore = cap(
    "internationalResearchEvaluationScore.quartileScore",
    journals.reduce((s, x) => {
      const options = [];
      if (x.wosClassification?.active && x.wosClassification.wosQuartile)
        options.push(QUARTILE_POINTS[x.wosClassification.wosQuartile] || 0);
      if (x.scopusClassification?.active && x.scopusClassification.scopusQuartile)
        options.push(
          QUARTILE_POINTS[x.scopusClassification.scopusQuartile] || 0,
        );
      return s + (options.length ? Math.max(...options) : 0);
    }, 0),
  );
  e.internationalResearchEvaluationScore.total = cap(
    "internationalResearchEvaluationScore.total",
    e.internationalResearchEvaluationScore.researchRoleScore +
      e.internationalResearchEvaluationScore.quartileScore,
  );
  e.scientificActivity.awardsGrantsPatents = cap(
    "scientificActivity.awardsGrantsPatents",
    2 *
      (n("awardsGrantsPatents.isGlobal.award") +
        n("awardsGrantsPatents.isGlobal.grants") +
        n("awardsGrantsPatents.isGlobal.patents")) +
      n("awardsGrantsPatents.isRegional.award") +
      n("awardsGrantsPatents.isRegional.grants") +
      0.5 * n("awardsGrantsPatents.isLocal.award"),
  );
  e.scientificActivity.scientificBodyMembership = cap(
    "scientificActivity.scientificBodyMembership",
    n("scientificBodyMembership.isInternational") +
      0.5 * n("scientificBodyMembership.isSpecial") +
      0.5 * n("scientificBodyMembership.isLocal"),
  );
  e.scientificActivity.conferenceParticipation = cap(
    "scientificActivity.conferenceParticipation",
    n("conferenceParticipation.isInternationalConference") +
      0.5 * n("conferenceParticipation.isLocalConference") +
      0.5 * n("conferenceParticipation.isParticipatingConference") +
      2 * n("conferenceParticipation.isInternationalArtsExhibition") +
      n("conferenceParticipation.isLocalArtsExhibition"),
  );
  e.scientificActivity.academicActivities = cap(
    "scientificActivity.academicActivities",
    n("academicActivities.thesisSupervision.isSupervised") / 2 +
      (a.academicActivities?.publishedWorks || []).reduce(
        (sum, item) =>
          sum +
          ({ international: 2, local: 1, chapter: 0.5, review: 0.5 }[
            item.scope
          ] || 0),
        0,
      ) +
      0.5 * n("academicActivities.reviewActivities.isInternational"),
  );
  e.scientificActivity.fundedResearch = cap(
    "scientificActivity.fundedResearch",
    n("fundedResearch.isMain") +
      0.5 * n("fundedResearch.isParticipant") +
      n("fundedResearch.isCenterOrLab"),
  );
  e.scientificActivity.communityActivities = cap(
    "scientificActivity.communityActivities",
    (a.communityActivities || []).reduce(
      (sum, item) => sum + (Number(item.count) || 1),
      0,
    ),
  );
  e.scipScore.total = cap(
    "scipScore.total",
    e.scipScore.hindexScore + e.scipScore.citationsScore,
  );
  e.scientificActivity.total = cap(
    "scientificActivity.total",
    e.scientificActivity.awardsGrantsPatents +
      e.scientificActivity.scientificBodyMembership +
      e.scientificActivity.conferenceParticipation +
      e.scientificActivity.academicActivities +
      e.scientificActivity.fundedResearch +
      e.scientificActivity.communityActivities,
  );
  e.finalScore = cap(
    "finalScore",
    e.scipScore.total +
      e.internationalResearchEvaluationScore.total +
      e.scientificActivity.total,
  );
  this.scoreDetails = [
    {
      key: "scipScore.hindexScore",
      formula: "1.5 per H-index point",
      score: e.scipScore.hindexScore,
      limit: evaluationSchema.path("scipScore.hindexScore").options.max,
    },
    {
      key: "scipScore.citationsScore",
      formula: "1 per 25 citations",
      score: e.scipScore.citationsScore,
      limit: evaluationSchema.path("scipScore.citationsScore").options.max,
    },
    {
      key: "internationalResearchEvaluationScore.total",
      formula:
        "quartile q1=6/q2=5/q3=4/q4=3/other=0 (best of WOS/Scopus) + 0.5 per first/corresponding author",
      score: e.internationalResearchEvaluationScore.total,
      limit: evaluationSchema.path("internationalResearchEvaluationScore.total")
        .options.max,
    },
    {
      key: "scientificActivity.awardsGrantsPatents",
      formula: "global=2, regional=1, local=0.5",
      score: e.scientificActivity.awardsGrantsPatents,
      limit: evaluationSchema.path("scientificActivity.awardsGrantsPatents")
        .options.max,
    },
    {
      key: "scientificActivity.scientificBodyMembership",
      formula: "international=1, special/local=0.5",
      score: e.scientificActivity.scientificBodyMembership,
      limit: evaluationSchema.path(
        "scientificActivity.scientificBodyMembership",
      ).options.max,
    },
    {
      key: "scientificActivity.conferenceParticipation",
      formula:
        "intl conf=1, local conf/participating=0.5, intl exhibition=2, local exhibition=1",
      score: e.scientificActivity.conferenceParticipation,
      limit: evaluationSchema.path("scientificActivity.conferenceParticipation")
        .options.max,
    },
    {
      key: "scientificActivity.academicActivities",
      formula:
        "thesis=0.5, international=2, local=1, chapter/review intl=0.5",
      score: e.scientificActivity.academicActivities,
      limit: evaluationSchema.path("scientificActivity.academicActivities")
        .options.max,
    },
    {
      key: "scientificActivity.fundedResearch",
      formula: "PI/lab=1, participant=0.5",
      score: e.scientificActivity.fundedResearch,
      limit: evaluationSchema.path("scientificActivity.fundedResearch").options
        .max,
    },
    {
      key: "scientificActivity.communityActivities",
      formula: "1 per activity",
      score: e.scientificActivity.communityActivities,
      limit: evaluationSchema.path("scientificActivity.communityActivities")
        .options.max,
    },
  ];
});

module.exports = model("EncouragingGradesGeneralSector", gradesSchema);