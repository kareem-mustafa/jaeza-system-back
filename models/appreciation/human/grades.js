//التقييم المقترح لجائزة التقديرية فى قطاعات العلوم الانسانية
const { Schema, model, Types } = require("mongoose");

const evaluationSchema = new Schema(
  {
    councilApprovedResearchScore: { type: Number, min: 0, max: 40 },
    scientificActivity: {
      total: { type: Number, min: 0, max: 35 },
      awardsGrantsPatents: { type: Number, min: 0, max: 5 },
      scientificBodyMembership: { type: Number, min: 0, max: 5 },
      conferenceParticipation: { type: Number, min: 0, max: 5 },
      thesisSupervision: { type: Number, min: 0, max: 10 },
      // FIX: form gives item 5 (published works + review + funded research +
      // translation) 10 points, not 20. Section total = 5+5+5+10+10 = 35.
      publishedWorks_reviewActivities_fundedResearch_bookTranslation: {
        type: Number,
        min: 0,
        max: 10,
      },
    },
    communityActivities: {
      total: { type: Number, min: 0, max: 25 },
      communityActivitiesSub: { type: Number, min: 0, max: 20 },
      administrativePositions: { type: Number, min: 0, max: 5 },
    },
    finalScore: { type: Number, min: 0, max: 100 },
  },
  { _id: false },
);
// 40 (أ) + 5+5+5+10+10=35 (ب) + 20+5=25 (ج) = 100 ✅

const gradesSchema = new Schema(
  {
    _id: { type: Types.ObjectId, auto: true },
    awardId: { type: Types.ObjectId, ref: "Award" },
    applicantId: { type: Types.ObjectId, ref: "User" },
    application: {
      type: Types.ObjectId,
      ref: "AppreciationApplicationHumanSector",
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
  for (const g of ["scientificActivity", "communityActivities"])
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
  for (const g of ["scientificActivity", "communityActivities"])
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
  e.scientificActivity.scientificBodyMembership = c(
    "scientificActivity.scientificBodyMembership",
    2 * n("scientificBodyMembership.isInternational") +
      n("scientificBodyMembership.isSpecial") +
      n("scientificBodyMembership.isLocal"),
  );
  e.scientificActivity.conferenceParticipation = c(
    "scientificActivity.conferenceParticipation",
    n("conferenceParticipation.isInternationalConference") +
      0.5 * n("conferenceParticipation.isLocalConference") +
      0.5 * n("conferenceParticipation.isParticipatingConference") +
      2 * n("conferenceParticipation.isInternationalArtsExhibition") +
      1 * n("conferenceParticipation.isLocalArtsExhibition"),
  );
  e.scientificActivity.thesisSupervision = c(
    "scientificActivity.thesisSupervision",
    n("thesisSupervision.isSupervised") / 2,
  );
  // FIX: added promotion-committee review (form: "درجة للتحكيم للجان
  // الترقيات") — ASSUMED field name `isPromotionCommittee` and weight 1,
  // consistent with the same missing item flagged in the general-sector
  // appreciation file. Confirm the real field name on the Application model.
  const combined =
    (a.publishedWorks || []).reduce(
      (s, x) =>
        s +
        ({ international: 2, local: 1, chapter: 1, review: 0.5 }[x.scope] || 0),
      0,
    ) +
    (n("reviewActivities.isInternational") +
      0.5 * n("reviewActivities.isThesis") +
      0.5 * n("reviewActivities.isBook") +
      1 * n("reviewActivities.isPromotionCommittee")) +
    2 * n("fundedResearch.isMain") +
    n("fundedResearch.isParticipant") +
    0.5 * n("fundedResearch.isUni") +
    3 * (a.academicActivities?.bookTranslation?.count || 0);
  e.scientificActivity.publishedWorks_reviewActivities_fundedResearch_bookTranslation =
    c(
      "scientificActivity.publishedWorks_reviewActivities_fundedResearch_bookTranslation",
      combined,
    );
  const COMMUNITY_ACTIVITY_POINTS = {
    "المشاركة في إعداد وتنفيذ البرامج الدراسية": 2,
    "المشاريع القومية": 3,
    "برامج ذات مردود مجتمعي": 2,
    "القوافل": 2,
    "عضوية لجان علمية بالجامعة أو خارجها": 2,
    "استشارات وخدمات مجتمعية": 2,
    "الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني": 2,
    "مشاركة في أعمال إنشائية": 2,
    "مدير وحدة الجودة بالكلية": 3,
    // FIX: form groups "رئيس معيار" with "مدير وحدة الجودة بالكلية" at the
    // same 3-point weight (was 2).
    "رئيس معيار": 3,
    "عضو بأحد المعايير": 1,
    "الأنشطة الجامعية": 2,
    "عضوية لجان ترقيات": 2,
  };
  const ADMIN_POSITION_POINTS = {
    "رئيس جامعة": 5,
    "نائب رئيس جامعة": 5,
    "مناصب مرموقة خارج الجامعة": 5,
    "عميد كلية": 4,
    "وكيل كلية": 4,
    "رئيس قسم": 3,
    "مدير برنامج أكاديمي": 3,
  };
  e.communityActivities.communityActivitiesSub = c(
    "communityActivities.communityActivitiesSub",
    (a.communityActivities || []).reduce(
      (s, x) =>
        s +
        (Array.isArray(x?.title) ? x.title : [])
          .filter((t) => t !== "مناصب إدارية")
          .reduce(
            (ts, t) =>
              ts + (COMMUNITY_ACTIVITY_POINTS[t] || 0) * (Number(x.count) || 1),
            0,
          ),
      0,
    ),
  );
  e.communityActivities.administrativePositions = c(
    "communityActivities.administrativePositions",
    [
      ...((app.administrativePosition?.title) || []),
      ...(a.administrativePositions || []).flatMap((x) => x?.title || []),
    ].reduce((s, t) => s + (ADMIN_POSITION_POINTS[t] || 0), 0),
  );
  e.scientificActivity.total = c(
    "scientificActivity.total",
    e.scientificActivity.awardsGrantsPatents +
      e.scientificActivity.scientificBodyMembership +
      e.scientificActivity.conferenceParticipation +
      e.scientificActivity.thesisSupervision +
      e.scientificActivity
        .publishedWorks_reviewActivities_fundedResearch_bookTranslation,
  );
  e.communityActivities.total = c(
    "communityActivities.total",
    e.communityActivities.communityActivitiesSub +
      e.communityActivities.administrativePositions,
  );
  e.finalScore = c(
    "finalScore",
    e.councilApprovedResearchScore +
      e.scientificActivity.total +
      e.communityActivities.total,
  );
  this.scoreDetails.push(
    {
      key: "councilApprovedResearchScore",
      // FIX: comment typo — was "1-3=4", the tiers object correctly uses 1.
      formula: "1-3=1, 4-7=2, international=2.5, Scopus=3, WOS=4",
      score: e.councilApprovedResearchScore,
      limit: 40,
    },
    {
      key: "scientificActivity.scientificBodyMembership",
      formula: "international=2, special=1, local=1",
      score: e.scientificActivity.scientificBodyMembership,
      limit: 5,
    },
    {
      key: "scientificActivity.conferenceParticipation",
      formula:
        "intl conf=1, local conf/participating=0.5, intl exhibition=2, local exhibition=1",
      score: e.scientificActivity.conferenceParticipation,
      limit: 5,
    },
    {
      key: "scientificActivity.thesisSupervision",
      formula: "0.5 per thesis",
      score: e.scientificActivity.thesisSupervision,
      limit: 10,
    },
    {
      key: "scientificActivity.publishedWorks_reviewActivities_fundedResearch_bookTranslation",
      formula:
        "published works + review (incl. promotion committee) + funded research + translation, capped at 10",
      score:
        e.scientificActivity
          .publishedWorks_reviewActivities_fundedResearch_bookTranslation,
      limit: 10,
    },
    {
      key: "communityActivities.communityActivitiesSub",
      formula:
        "weighted per type: national projects/quality-dir/quality-standard-head=3, most activities=2, standards-member=1",
      score: e.communityActivities.communityActivitiesSub,
      limit: 20,
    },
    {
      key: "communityActivities.administrativePositions",
      formula:
        "president/VP/prestigious=5, dean/vice-dean=4, dept-head/program-director=3",
      score: e.communityActivities.administrativePositions,
      limit: 5,
    },
    {
      key: "communityActivities.total",
      formula: "activities(20) + administrative positions(5)",
      score: e.communityActivities.total,
      limit: 25,
    },
  );
});
module.exports = model("AppreciationGradesHumanSector", gradesSchema);