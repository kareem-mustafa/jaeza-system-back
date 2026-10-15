//التقييم المقترح ل جائزه التقديرية في المجالات العلمية
const { Schema, model, Types } = require("mongoose");

const evaluationSchema = new Schema(
  {
    scipScore: {
      total: { type: Number, min: 0, max: 40 },
      citationsScore: { type: Number, min: 0, max: 15 },
      hindexScore: { type: Number, min: 0, max: 25 },
    },
    scientificActivity: {
      total: { type: Number, min: 0, max: 40 },
      awardsGrantsPatents: { type: Number, min: 0, max: 5 },
      scientificBodyMembership: { type: Number, min: 0, max: 5 },
      conferenceParticipation: { type: Number, min: 0, max: 5 },
      thesisSupervision: { type: Number, min: 0, max: 5 },
      publishedWorks: { type: Number, min: 0, max: 5 },
      reviewActivities: { type: Number, min: 0, max: 5 },
      fundedResearch: { type: Number, min: 0, max: 10 },
    },
    communityActivity: {
      total: { type: Number, min: 0, max: 20 },
      communityActivitySub: { type: Number, min: 0, max: 15 },
      administrativePositions: { type: Number, min: 0, max: 5 },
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
      ref: "AppreciationApplicationGeneralSector",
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
  for (const g of ["scipScore", "scientificActivity", "communityActivity"])
    if (!e[g]) e[g] = {};
  const a = app.scientificActivity || {},
    n = (p) => p.split(".").reduce((v, k) => v?.[k], a)?.count || 0,
    cap = (k, v) =>
      Math.min(
        evaluationSchema.path(k)?.options.max || 0,
        Math.max(0, Math.round(v * 100) / 100),
      );
  // FIX: added `|| 0` fallback — hIndex undefined was producing NaN and
  // corrupting scipScore.total / finalScore downstream.
  e.scipScore.hindexScore = cap(
    "scipScore.hindexScore",
    app.internationalPublishing?.hIndex || 0,
  );
  e.scipScore.citationsScore = cap(
    "scipScore.citationsScore",
    (app.internationalPublishing?.citations || 0) / 100,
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
      key: "scipScore.hindexScore",
      pointsPerItem: 1,
      score: e.scipScore.hindexScore,
      limit: evaluationSchema.path("scipScore.hindexScore").options.max,
    },
    {
      key: "scipScore.citationsScore",
      formula: "1 per 100 citations",
      score: e.scipScore.citationsScore,
      limit: evaluationSchema.path("scipScore.citationsScore").options.max,
    },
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
  for (const g of ["scipScore", "scientificActivity", "communityActivity"])
    if (!e[g]) e[g] = {};
  const a = app.scientificActivity || {},
    n = (p) => p.split(".").reduce((v, k) => v?.[k], a)?.count || 0,
    cap = (k, v) =>
      Math.min(
        evaluationSchema.path(k)?.options.max || 0,
        Math.max(0, Math.round(v * 100) / 100),
      );
  e.scientificActivity.scientificBodyMembership = cap(
    "scientificActivity.scientificBodyMembership",
    n("scientificBodyMembership.isInternational") +
      n("scientificBodyMembership.isSpecial") +
      0.5 * n("scientificBodyMembership.isLocal"),
  );
  // FIX: removed isInternationalArtsExhibition / isLocalArtsExhibition — this
  // sector's form (item 3) only covers international conference, local
  // conference, and session chairing/organizing. No arts-exhibition item here.
  e.scientificActivity.conferenceParticipation = cap(
    "scientificActivity.conferenceParticipation",
    n("conferenceParticipation.isInternationalConference") +
      0.5 * n("conferenceParticipation.isLocalConference") +
      0.5 * n("conferenceParticipation.isParticipatingConference"),
  );
  e.scientificActivity.thesisSupervision = cap(
    "scientificActivity.thesisSupervision",
    n("thesisSupervision.isSupervised") / 3,
  );
  e.scientificActivity.publishedWorks = cap(
    "scientificActivity.publishedWorks",
    (a.publishedWorks || []).reduce(
      (s, x) =>
        s +
        ({ international: 2, local: 1, chapter: 0.5, review: 0.5 }[x.scope] || 0),
      0,
    ),
  );
  // FIX: item 6's title explicitly includes "التحكيم للجان العلمية
  // (الترقيات)" (promotion-committee reviewing) alongside journals/theses/
  // books, at the same 0.5 weight. Added `isPromotionCommittee` — ASSUMED
  // field name (following the isInternational/isThesis/isBook pattern);
  // confirm the actual field name on the Application model and rename if
  // different.
  e.scientificActivity.reviewActivities = cap(
    "scientificActivity.reviewActivities",
    0.5 *
      (n("reviewActivities.isInternational") +
        n("reviewActivities.isThesis") +
        n("reviewActivities.isBook") +
        n("reviewActivities.isPromotionCommittee")),
  );
  e.scientificActivity.fundedResearch = cap(
    "scientificActivity.fundedResearch",
    1.5 * n("fundedResearch.isMain") +
      n("fundedResearch.isParticipant") +
      2 * n("fundedResearch.isCenterOrLab") +
      0.5 * n("fundedResearch.isUni"),
  );
  const ADMIN_POSITION_POINTS = {
    "رئيس جامعة": 5,
    "نائب رئيس جامعة": 5,
    "مناصب مرموقة خارج الجامعة": 5,
    "عميد كلية": 4,
    "وكيل كلية": 4,
    "رئيس قسم": 3,
    "مدير برنامج أكاديمي": 3,
  };
  e.communityActivity.communityActivitySub = cap(
    "communityActivity.communityActivitySub",
    (a.communityActivities || []).reduce(
      (s, x) =>
        (Array.isArray(x?.title) ? x.title : []).includes("مناصب إدارية")
          ? s
          : s + (Number(x.count) || 1),
      0,
    ),
  );
  e.communityActivity.administrativePositions = cap(
    "communityActivity.administrativePositions",
    [
      ...((app.administrativePosition?.title) || []),
      ...(a.administrativePositions || []).flatMap((x) => x?.title || []),
    ].reduce((s, t) => s + (ADMIN_POSITION_POINTS[t] || 0), 0),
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
      e.scientificActivity.thesisSupervision +
      e.scientificActivity.publishedWorks +
      e.scientificActivity.reviewActivities +
      e.scientificActivity.fundedResearch,
  );
  e.communityActivity.total = cap(
    "communityActivity.total",
    e.communityActivity.communityActivitySub +
      e.communityActivity.administrativePositions,
  );
  e.finalScore = cap(
    "finalScore",
    e.scipScore.total + e.scientificActivity.total + e.communityActivity.total,
  );
  this.scoreDetails.push(
    {
      key: "scientificActivity.scientificBodyMembership",
      formula: "international=1, special=1, local=0.5",
      score: e.scientificActivity.scientificBodyMembership,
      limit: 5,
    },
    {
      key: "scientificActivity.conferenceParticipation",
      formula: "intl conf=1, local conf/participating=0.5",
      score: e.scientificActivity.conferenceParticipation,
      limit: 5,
    },
    {
      key: "scientificActivity.thesisSupervision",
      formula: "1 per 3 theses",
      score: e.scientificActivity.thesisSupervision,
      limit: 5,
    },
    {
      key: "scientificActivity.publishedWorks",
      formula: "international=2, local=1, chapter/review=0.5",
      score: e.scientificActivity.publishedWorks,
      limit: 5,
    },
    {
      key: "scientificActivity.reviewActivities",
      formula:
        "0.5 per activity (journal, thesis, book, or promotion-committee review)",
      score: e.scientificActivity.reviewActivities,
      limit: 5,
    },
    {
      key: "scientificActivity.fundedResearch",
      formula: "PI=1.5, lab=2, participant=1, university=0.5",
      score: e.scientificActivity.fundedResearch,
      limit: 10,
    },
    {
      key: "communityActivity.communityActivitySub",
      formula: "1 per community activity",
      score: e.communityActivity.communityActivitySub,
      limit: 15,
    },
    {
      key: "communityActivity.administrativePositions",
      formula:
        "president/VP/prestigious=5, dean/vice-dean=4, dept-head/program-director=3",
      score: e.communityActivity.administrativePositions,
      limit: 5,
    },
    {
      key: "communityActivity.total",
      formula: "activities(15) + administrative positions(5)",
      score: e.communityActivity.total,
      limit: 20,
    },
  );
});

module.exports = model("AppreciationGradesGeneralSector", gradesSchema);