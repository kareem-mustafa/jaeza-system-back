//تقييم التقديم على جائزة التفوق فى قطاعات العلوم الانسانية
const { Schema, model, Types } = require("mongoose");

const evaluationSchema = new Schema(
  {
    councilApprovedResearchScore: { type: Number, min: 0, max: 40 },
    internationalResearchEvaluationScore: {
      total: { type: Number, min: 0, max: 20 },
      researchRoleScore: { type: Number, min: 0, max: 4 },
      publicationTierScore: { type: Number, min: 0, max: 16 },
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
      ref: "SuperiorityApplicationHumanSector",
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
  const global =
      n("awardsGrantsPatents.isGlobal.award") +
      n("awardsGrantsPatents.isGlobal.grants") +
      n("awardsGrantsPatents.isGlobal.patents"),
    regional =
      n("awardsGrantsPatents.isRegional.award") +
      n("awardsGrantsPatents.isRegional.grants"),
    local = n("awardsGrantsPatents.isLocal.award");
  e.scientificActivity.awardsGrantsPatents = cap(
    "scientificActivity.awardsGrantsPatents",
    2 * global + regional + 0.5 * local,
  );
  this.scoreDetails = [
    {
      key: "scientificActivity.awardsGrantsPatents",
      global,
      regional,
      local,
      formula: "global=2, regional=1, local=0.5",
      score: e.scientificActivity.awardsGrantsPatents,
      limit: evaluationSchema.path("scientificActivity.awardsGrantsPatents")
        .options.max,
    },
  ];
});

gradesSchema.pre("validate", async function () {
  await this.populate("application");
  const app = this.application;
  if (!app) return;
  if (!this.evaluation) this.evaluation = {};
  const e = this.evaluation;
  for (const g of [
    "internationalResearchEvaluationScore",
    "scientificActivity",
  ])
    if (!e[g]) e[g] = {};
  const a = app.scientificActivity || {},
    n = (p) => p.split(".").reduce((v, k) => v?.[k], a)?.count || 0,
    c = (k, v) =>
      Math.min(
        evaluationSchema.path(k)?.options.max || 0,
        Math.max(0, Math.round(v * 100) / 100),
      );
  const TIERS = {
      isFromOneToThree: 1,
      isFromFourToSeven: 2,
      isGlobalOrInternational: 2.5,
      isScopusDrafted: 3,
      isWosDrafted: 4,
    },
    entries = app.internationalResearchEvaluation || [];
  e.councilApprovedResearchScore = c(
    "councilApprovedResearchScore",
    (app.councilApprovedResearch || []).reduce(
      (s, x) => s + (TIERS[x.tier] || 0),
      0,
    ),
  );
  e.internationalResearchEvaluationScore.publicationTierScore = c(
    "internationalResearchEvaluationScore.publicationTierScore",
    entries.reduce((s, x) => s + (TIERS[x.tier] || 0), 0),
  );
  e.internationalResearchEvaluationScore.researchRoleScore = c(
    "internationalResearchEvaluationScore.researchRoleScore",
    entries.reduce(
      (s, x) =>
        s + (["باحث اول", "باحث مراسل"].includes(x.journalRole) ? 0.5 : 0),
      0,
    ),
  );
  e.scientificActivity.scientificBodyMembership = c(
    "scientificActivity.scientificBodyMembership",
    n("scientificBodyMembership.isInternational") +
      n("scientificBodyMembership.isSpecial") +
      0.5 * n("scientificBodyMembership.isLocal"),
  );
  e.scientificActivity.conferenceParticipation = c(
    "scientificActivity.conferenceParticipation",
    n("conferenceParticipation.isInternationalConference") +
      0.5 * n("conferenceParticipation.isLocalConference") +
      0.5 * n("conferenceParticipation.isParticipatingConference") +
      2 * n("conferenceParticipation.isInternationalArtsExhibition") +
      n("conferenceParticipation.isLocalArtsExhibition"),
  );
  e.scientificActivity.thesisSupervision = c(
    "scientificActivity.thesisSupervision",
    n("thesisSupervision.isSupervised") / 3,
  );
  e.scientificActivity.publishedWorks = c(
    "scientificActivity.publishedWorks",
    (a.publishedWorks || []).reduce(
      (s, x) =>
        s +
        ({ international: 2, local: 1, chapter: 0.5, review: 0.5 }[x.scope] ||
          0),
      0,
    ),
  );
  e.scientificActivity.reviewActivities = c(
    "scientificActivity.reviewActivities",
    0.5 *
      (n("reviewActivities.isInternational") +
        n("reviewActivities.isThesis") +
        n("reviewActivities.isBook")),
  );
  e.scientificActivity.fundedResearch = c(
    "scientificActivity.fundedResearch",
    n("fundedResearch.isMain") +
      0.5 * n("fundedResearch.isParticipant") +
      2 * n("fundedResearch.isCenterOrLab"),
  );
  e.scientificActivity.communityActivities = c(
    "scientificActivity.communityActivities",
    (a.communityActivities || []).reduce(
      (s, x) => s + (Number(x.count) || 1),
      0,
    ),
  );
  e.internationalResearchEvaluationScore.total = c(
    "internationalResearchEvaluationScore.total",
    e.internationalResearchEvaluationScore.researchRoleScore +
      e.internationalResearchEvaluationScore.publicationTierScore,
  );
  e.scientificActivity.total = c(
    "scientificActivity.total",
    e.scientificActivity.awardsGrantsPatents +
      e.scientificActivity.scientificBodyMembership +
      e.scientificActivity.conferenceParticipation +
      e.scientificActivity.thesisSupervision +
      e.scientificActivity.publishedWorks +
      e.scientificActivity.reviewActivities +
      e.scientificActivity.fundedResearch +
      e.scientificActivity.communityActivities,
  );
  e.finalScore = c(
    "finalScore",
    e.councilApprovedResearchScore +
      e.internationalResearchEvaluationScore.total +
      e.scientificActivity.total,
  );
  this.scoreDetails.push(
    {
      key: "councilApprovedResearchScore",
      formula: "tiers: 1-3=1, 4-7=2, international=2.5, Scopus=3, WOS=4",
      score: e.councilApprovedResearchScore,
      limit: evaluationSchema.path("councilApprovedResearchScore").options.max,
    },
    {
      key: "internationalResearchEvaluationScore.total",
      formula:
        "publication tiers (1-3=1, 4-7=2, intl=2.5, Scopus=3, WOS=4) + 0.5 per first/corresponding author",
      score: e.internationalResearchEvaluationScore.total,
      limit: evaluationSchema.path("internationalResearchEvaluationScore.total")
        .options.max,
    },
    {
      key: "scientificActivity.scientificBodyMembership",
      formula: "international=1, special=1, local=0.5",
      score: e.scientificActivity.scientificBodyMembership,
      limit: 4,
    },
    {
      key: "scientificActivity.conferenceParticipation",
      formula:
        "intl conf=1, local conf/participating=0.5, intl exhibition=2, local exhibition=1",
      score: e.scientificActivity.conferenceParticipation,
      limit: 4,
    },
    {
      key: "scientificActivity.thesisSupervision",
      formula: "1 per 3 theses",
      score: e.scientificActivity.thesisSupervision,
      limit: 4,
    },
    {
      key: "scientificActivity.publishedWorks",
      formula: "international=2, local=1, chapter/review=0.5",
      score: e.scientificActivity.publishedWorks,
      limit: 3,
    },
    {
      key: "scientificActivity.reviewActivities",
      formula: "0.5 per activity",
      score: e.scientificActivity.reviewActivities,
      limit: 3,
    },
    {
      key: "scientificActivity.fundedResearch",
      formula: "PI=1, participant=0.5, lab=2",
      score: e.scientificActivity.fundedResearch,
      limit: 6,
    },
    {
      key: "scientificActivity.communityActivities",
      formula: "1 per activity",
      score: e.scientificActivity.communityActivities,
      limit: 5,
    },
  );
});
module.exports = model("SuperiorityGradesHumanSector", gradesSchema);
