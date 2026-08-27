//تقييم التقديم على جائزة التفوق فى قطاعات العلوم العامة
const { Schema, model, Types } = require("mongoose");

const evaluationSchema = new Schema(
  {
    scipScore: {
      total: { type: Number, min: 0, max: 35 },
      citationsScore: { type: Number, min: 0, max: 15 },
      hindexScore: { type: Number, min: 0, max: 20 },
    },
    internationalResearchEvaluationScore: {
      total: { type: Number, min: 0, max: 30 },
      researchRoleScore: { type: Number, min: 0, max: 6 },
      quartileScore: { type: Number, min: 0, max: 24 },
    },
    scientificActivity: {
      total: { type: Number, min: 0, max: 35 },
      awardsGrantsPatents: { type: Number, min: 0, max: 6 },
      scientificBodyMembership: { type: Number, min: 0, max: 4 },
      conferenceParticipation: { type: Number, min: 0, max: 4 },
      thesisSupervision: { type: Number, min: 0, max: 4 },
      publishedWorks: { type: Number, min: 0, max: 3 },
      reviewActivities: { type: Number, min: 0, max: 3 },
      fundedResearch: { type: Number, min: 0, max: 6 },
      communityActivities: { type: Number, min: 0, max: 5 },
    },
    finalScore: { type: Number, min: 0, max: 100 },
  },
  { _id: false },
);

const gradesSchema = new Schema(
  {
    applicantId: { type: Types.ObjectId, ref: "User" },
    awardId: { type: Types.ObjectId, ref: "Award" },
    application: {
      type: Types.ObjectId,
      ref: "SuperiorityApplicationGeneralSector",
    },
    evaluation: evaluationSchema,
    scoreDetails: { type: [Schema.Types.Mixed], default: [] },
  },
  { timestamps: true },
);

// Calculates from the linked application whenever a Grades document is saved.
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
    d = [];
  const max = (key) => evaluationSchema.path(key)?.options.max || 0,
    n = (path) => path.split(".").reduce((v, k) => v?.[k], a)?.count || 0,
    set = (key, value, details) => {
      const [group, sub] = key.split(".");
      e[group][sub] = Math.min(
        max(key),
        Math.max(0, Math.round(value * 100) / 100),
      );
      if (details)
        d.push({ key, ...details, score: e[group][sub], limit: max(key) });
    };
  set("scipScore.hindexScore", app.internationalPublishing?.hIndex || 0, {
    quantity: app.internationalPublishing?.hIndex || 0,
    pointsPerItem: 1,
  });
  set(
    "scipScore.citationsScore",
    (app.internationalPublishing?.citations || 0) / 50,
    {
      quantity: (app.internationalPublishing?.citations || 0) / 50,
      pointsPerItem: 1,
    },
  );
  const journals = app.internationalResearchEvaluation?.journals || [],
    QUARTILE_POINTS = { q1: 6, q2: 5, q3: 4, q4: 3, other: 1 };
  set(
    "internationalResearchEvaluationScore.researchRoleScore",
    journals.reduce(
      (s, x) =>
        s + (["باحث اول", "باحث مراسل"].includes(x.journalRole) ? 0.5 : 0),
      0,
    ),
    { formula: "0.5 per first/corresponding author" },
  );
  set(
    "internationalResearchEvaluationScore.quartileScore",
    journals.reduce((s, x) => {
      const options = [];
      if (x.wosClassification?.active && x.wosClassification.wosQuartile)
        options.push(QUARTILE_POINTS[x.wosClassification.wosQuartile] || 0);
      if (
        x.scopusClassification?.active &&
        x.scopusClassification.scopusQuartile
      )
        options.push(
          QUARTILE_POINTS[x.scopusClassification.scopusQuartile] || 0,
        );
      return s + (options.length ? Math.max(...options) : 0);
    }, 0),
    { formula: "best of WOS/Scopus: q1=6, q2=5, q3=4, q4=3, other=1" },
  );
  const patent =
    2 *
      (n("awardsGrantsPatents.isGlobal.award") +
        n("awardsGrantsPatents.isGlobal.grants") +
        n("awardsGrantsPatents.isGlobal.patents")) +
    n("awardsGrantsPatents.isRegional.award") +
    n("awardsGrantsPatents.isRegional.grants") +
    0.5 * n("awardsGrantsPatents.isLocal.award");
  set("scientificActivity.awardsGrantsPatents", patent, {
    formula: "global=2, regional=1, local=0.5",
  });
  set(
    "scientificActivity.scientificBodyMembership",
    1 * n("scientificBodyMembership.isInternational") +
      n("scientificBodyMembership.isSpecial") +
      0.5 * n("scientificBodyMembership.isLocal"),
    { formula: "international=1, special=1, local=0.5" },
  );
  set(
    "scientificActivity.conferenceParticipation",
    n("conferenceParticipation.isInternationalConference") +
      0.5 * n("conferenceParticipation.isLocalConference") +
      0.5 * n("conferenceParticipation.isParticipatingConference") +
      2 * n("conferenceParticipation.isInternationalArtsExhibition") +
      n("conferenceParticipation.isLocalArtsExhibition"),
    {
      formula:
        "intl conf=1, local conf/participating=0.5, intl exhibition=2, local exhibition=1",
    },
  );
  set(
    "scientificActivity.thesisSupervision",
      n("thesisSupervision.isSupervised")/3,
    {
      pointsPerItem: 0.33,
    },
  );
  set(
    "scientificActivity.publishedWorks",
    (a.publishedWorks || []).reduce(
      (s, x) =>
        s +
        ({ international: 2, local: 1, chapter: 0.5, review: 0.5 }[x.scope] || 0),
      0,
    ),
    { formula: "international=2, local=1, chapter=0.5, review=0.5" },
  );
  set(
    "scientificActivity.reviewActivities",
    0.5 *
      (n("reviewActivities.isInternational") +
        n("reviewActivities.isThesis") +
        n("reviewActivities.isBook")),
    { pointsPerItem: 0.5 },
  );
  set(
    "scientificActivity.fundedResearch",
    n("fundedResearch.isMain") +
     0.5 * n("fundedResearch.isParticipant") +
     2 * n("fundedResearch.isCenterOrLab") ,
    { formula: "PI=1, participant=0.5, lab=2" },
  );
  set(
    "scientificActivity.communityActivities",
    (a.communityActivities || []).reduce(
      (s, x) => s + (Number(x.count) || 1),
      0,
    ),
    { pointsPerItem: 1 },
  );
  e.scipScore.total = Math.min(
    max("scipScore.total"),
    e.scipScore.hindexScore + e.scipScore.citationsScore,
  );
  e.internationalResearchEvaluationScore.total = Math.min(
    max("internationalResearchEvaluationScore.total"),
    e.internationalResearchEvaluationScore.researchRoleScore +
      e.internationalResearchEvaluationScore.quartileScore,
  );
  d.push({
    key: "internationalResearchEvaluationScore.total",
    formula: "researchRoleScore + quartileScore",
    score: e.internationalResearchEvaluationScore.total,
    limit: max("internationalResearchEvaluationScore.total"),
  });
  e.scientificActivity.total = Math.min(
    max("scientificActivity.total"),
    e.scientificActivity.awardsGrantsPatents +
      e.scientificActivity.scientificBodyMembership +
      e.scientificActivity.conferenceParticipation +
      e.scientificActivity.thesisSupervision +
      e.scientificActivity.publishedWorks +
      e.scientificActivity.reviewActivities +
      e.scientificActivity.fundedResearch +
      e.scientificActivity.communityActivities,
  );
  e.finalScore = Math.min(
    max("finalScore"),
    e.scipScore.total +
      (e.internationalResearchEvaluationScore?.total || 0) +
      e.scientificActivity.total,
  );
  this.scoreDetails = d;
});

module.exports = model("SuperiorityGradesGeneralSector", gradesSchema);
