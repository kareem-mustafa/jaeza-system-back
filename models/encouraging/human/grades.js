//التقييم المقترح لجائزة التشجيعية فى قطاعات العلوم الانسانية
const { Schema, model, Types } = require("mongoose");

const evaluationSchema = new Schema(
  {
    councilApprovedResearchScore: { type: Number, min: 0, max: 45 },
    internationalResearchEvaluationScore: {
      total: { type: Number, min: 0, max: 15 },
      researchRoleScore: { type: Number, min: 0, max: 3 },
      publicationTierScore: { type: Number, min: 0, max: 12 },
    },
    scientificActivity: {
      total: { type: Number, min: 0, max: 40 },
      awardsGrantsPatents: { type: Number, min: 0, max: 5 },
      scientificBodyMembership: { type: Number, min: 0, max: 5 },
      conferenceParticipation: { type: Number, min: 0, max: 10 },
      publishedWorks_reviewActivities_thesisSupervision: {
        type: Number,
        min: 0,
        max: 10,
      },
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
      ref: "EncouragingApplicationHumanSector",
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
  this.scoreDetails = [
    {
      key: "scientificActivity.awardsGrantsPatents",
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
      ),
    tiers = {
      isFromOneToThree: 1,
      isFromFourToSeven: 2,
      isGlobalOrInternational: 2.5,
      isScopusDrafted: 3,
      isWosDrafted: 4,
    };
  e.councilApprovedResearchScore = c(
    "councilApprovedResearchScore",
    (app.councilApprovedResearch || []).reduce(
      (s, x) => s + (tiers[x.tier] || 0),
      0,
    ),
  );
  e.internationalResearchEvaluationScore.publicationTierScore = c(
    "internationalResearchEvaluationScore.publicationTierScore",
    (app.internationalResearchEvaluation || []).reduce(
      (s, x) => s + (tiers[x.tier] || 0),
      0,
    ),
  );
  e.internationalResearchEvaluationScore.researchRoleScore = c(
    "internationalResearchEvaluationScore.researchRoleScore",
    (app.internationalResearchEvaluation || []).reduce(
      (s, x) =>
        s + (["باحث اول", "باحث مراسل"].includes(x.journalRole) ? 0.5 : 0),
      0,
    ),
  );
  e.internationalResearchEvaluationScore.total = c(
    "internationalResearchEvaluationScore.total",
    e.internationalResearchEvaluationScore.publicationTierScore +
      e.internationalResearchEvaluationScore.researchRoleScore,
  );
  e.scientificActivity.scientificBodyMembership = c(
    "scientificActivity.scientificBodyMembership",
    1 * n("scientificBodyMembership.isInternational") +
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
  e.scientificActivity.publishedWorks_reviewActivities_thesisSupervision = c(
    "scientificActivity.publishedWorks_reviewActivities_thesisSupervision",
    (a.publishedWorks || []).reduce(
      (s, x) =>
        s +
        ({ international: 2, local: 1, chapter: 0.5, review: 0.5 }[x.scope] || 0),
      0,
    ) +
      0.5 *
        (n("reviewActivities.isInternational") +
          n("reviewActivities.isThesis") +
          n("reviewActivities.isBook")) +
       n("thesisSupervision.isSupervised") /2 ,
  );
  e.scientificActivity.fundedResearch = c(
    "scientificActivity.fundedResearch",
    n("fundedResearch.isMain") +
      0.5 * n("fundedResearch.isParticipant") +
      n("fundedResearch.isCenterOrLab")
  );
  e.scientificActivity.communityActivities = c(
    "scientificActivity.communityActivities",
    (a.communityActivities || []).reduce(
      (s, x) => s + (Number(x.count) || 1),
      0,
    ),
  );
  e.scientificActivity.total = c(
    "scientificActivity.total",
    e.scientificActivity.awardsGrantsPatents +
      e.scientificActivity.scientificBodyMembership +
      e.scientificActivity.conferenceParticipation +
      e.scientificActivity.publishedWorks_reviewActivities_thesisSupervision +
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
      limit: 45,
    },
    {
      key: "internationalResearchEvaluationScore.total",
      formula: "research tiers plus 0.5 for first/corresponding author",
      score: e.internationalResearchEvaluationScore.total,
      limit: 15,
    },
    {
      key: "scientificActivity.scientificBodyMembership",
      formula: "international=1, special=1, local=0.5",
      score: e.scientificActivity.scientificBodyMembership,
      limit: 5,
    },
    {
      key: "scientificActivity.conferenceParticipation",
      formula:
        "intl conf=1, local conf/participating=0.5, intl exhibition=2, local exhibition=1",
      score: e.scientificActivity.conferenceParticipation,
      limit: 10,
    },
    {
      key: "scientificActivity.publishedWorks_reviewActivities_thesisSupervision",
      formula: "books/reviews/theses according to form",
      score:
        e.scientificActivity.publishedWorks_reviewActivities_thesisSupervision,
      limit: 10,
    },
    {
      key: "scientificActivity.fundedResearch",
      formula: "PI/lab=1, participant=0.5",
      score: e.scientificActivity.fundedResearch,
      limit: 5,
    },
    {
      key: "scientificActivity.communityActivities",
      formula: "1 per activity",
      score: e.scientificActivity.communityActivities,
      limit: 5,
    },
  );
});
module.exports = model("EncouragingGradesHumanSector", gradesSchema);