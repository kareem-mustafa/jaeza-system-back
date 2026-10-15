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
      total: { type: Number, min: 0, max: 40 },
      awardsGrantsPatents: { type: Number, min: 0, max: 5 },
      scientificBodyMembership: { type: Number, min: 0, max: 5 },
      conferenceParticipation: { type: Number, min: 0, max: 5 },
      thesisSupervision: { type: Number, min: 0, max: 5 },
      researchOutputScore: { type: Number, min: 0, max: 5 },
      communityActivities: { type: Number, min: 0, max: 15 },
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
      ref: "SuperiorityApplicationHumanSector",
    },
    evaluation: evaluationSchema,
    scoreDetails: { type: [Schema.Types.Mixed], default: [] },
  },
  { timestamps: true },
);
const COMMUNITY_TITLE_WEIGHTS = {
  "المشاركة في إعداد وتنفيذ البرامج الدراسية": 2,
  "المشاريع القومية": 2,
  "برامج ذات مردود مجتمعي": 2,
  "القوافل": 2,
  "عضوية لجان علمية بالجامعة أو خارجها": 2,
  "استشارات وخدمات مجتمعية": 2,
  "الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني": 1,
  "مشاركة في أعمال إنشائية": 1,
  "المشاركة في أعمال الجودة": 1,
  "مدير وحدة الجودة بالكلية": 3,
  "رئيس معيار": 3,
  "عضو بأحد المعايير": 1,
  "الأنشطة الجامعية": 1,
  "عضوية لجان ترقيات": 1,
  "مناصب إدارية": 1,
};

const ADMIN_POSITION_WEIGHTS = {
  "رئيس جامعة": 5,
  "نائب رئيس جامعة": 5,
  "مناصب مرموقة خارج الجامعة": 5,
  "عميد كلية": 4,
  "وكيل كلية": 4,
  "رئيس قسم": 3,
  "مدير برنامج أكاديمي": 3,
};

const REVIEW_WEIGHTS = { journal: 1, thesis: 0.5, book: 0.5 };
const FUNDED_WEIGHTS = { main: 3, participant: 2, universityFunded: 0.5 };
const TRANSLATION_WEIGHT = 1;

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
  const d = [];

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
  d.push({
    key: "scientificActivity.awardsGrantsPatents",
    global,
    regional,
    local,
    formula: "global=2, regional=1, local=0.5",
    score: e.scientificActivity.awardsGrantsPatents,
    limit: evaluationSchema.path("scientificActivity.awardsGrantsPatents")
      .options.max,
  });

  const TIERS = {
      isFromOneToThree: 1,
      isFromFourToSeven: 2,
      isGlobalOrInternational: 2.5,
      isScopusDrafted: 3,
      isWosDrafted: 4,
    },
    entries = app.internationalResearchEvaluation || [];

  e.councilApprovedResearchScore = cap(
    "councilApprovedResearchScore",
    (app.councilApprovedResearch || []).reduce(
      (s, x) => s + (TIERS[x.tier] || 0),
      0,
    ),
  );
  d.push({
    key: "councilApprovedResearchScore",
    formula: "tiers: 1-3=1, 4-7=2, international=2.5, Scopus=3, WOS=4",
    score: e.councilApprovedResearchScore,
    limit: evaluationSchema.path("councilApprovedResearchScore").options.max,
  });

  e.internationalResearchEvaluationScore.publicationTierScore = cap(
    "internationalResearchEvaluationScore.publicationTierScore",
    entries.reduce((s, x) => s + (TIERS[x.tier] || 0), 0),
  );
  e.internationalResearchEvaluationScore.researchRoleScore = cap(
    "internationalResearchEvaluationScore.researchRoleScore",
    entries.reduce(
      (s, x) =>
        s + (["باحث اول", "باحث مراسل"].includes(x.journalRole) ? 0.5 : 0),
      0,
    ),
  );
  e.internationalResearchEvaluationScore.total = cap(
    "internationalResearchEvaluationScore.total",
    e.internationalResearchEvaluationScore.researchRoleScore +
      e.internationalResearchEvaluationScore.publicationTierScore,
  );
  d.push({
    key: "internationalResearchEvaluationScore.total",
    formula:
      "publication tiers (1-3=1, 4-7=2, intl=2.5, Scopus=3, WOS=4) + 0.5 per first/corresponding author",
    score: e.internationalResearchEvaluationScore.total,
    limit: evaluationSchema.path("internationalResearchEvaluationScore.total")
      .options.max,
  });

  e.scientificActivity.scientificBodyMembership = cap(
    "scientificActivity.scientificBodyMembership",
    n("scientificBodyMembership.isInternational") +
      n("scientificBodyMembership.isSpecial") +
      0.5 * n("scientificBodyMembership.isLocal"),
  );
  d.push({
    key: "scientificActivity.scientificBodyMembership",
    formula: "international=1, special=1, local=0.5",
    score: e.scientificActivity.scientificBodyMembership,
    limit: 5,
  });

  e.scientificActivity.conferenceParticipation = cap(
    "scientificActivity.conferenceParticipation",
    n("conferenceParticipation.isInternationalConference") +
      0.5 * n("conferenceParticipation.isLocalConference") +
      0.5 * n("conferenceParticipation.isParticipatingConference") +
      2 * n("conferenceParticipation.isInternationalArtsExhibition") +
      n("conferenceParticipation.isLocalArtsExhibition"),
  );
  d.push({
    key: "scientificActivity.conferenceParticipation",
    formula:
      "intl conf=1, local conf/participating=0.5, intl exhibition=2, local exhibition=1",
    score: e.scientificActivity.conferenceParticipation,
    limit: 5,
  });

  e.scientificActivity.thesisSupervision = cap(
    "scientificActivity.thesisSupervision",
    n("thesisSupervision.isSupervised") / 3,
  );
  d.push({
    key: "scientificActivity.thesisSupervision",
    formula: "1 per 3 theses",
    score: e.scientificActivity.thesisSupervision,
    limit: 5,
  });

  const publishedWorksScore = (a.publishedWorks || []).reduce(
    (s, x) =>
      s +
      ({ international: 2, local: 1, chapter: 0.5, review: 0.5 }[x.scope] ||
        0),
    0,
  );
  const reviewActivitiesScore =
    REVIEW_WEIGHTS.journal * n("reviewActivities.isInternational") +
    REVIEW_WEIGHTS.thesis * n("reviewActivities.isThesis") +
    REVIEW_WEIGHTS.book * n("reviewActivities.isBook");
  const fundedResearchScore =
    FUNDED_WEIGHTS.main * n("fundedResearch.isMain") +
    FUNDED_WEIGHTS.participant * n("fundedResearch.isParticipant") +
    FUNDED_WEIGHTS.universityFunded * n("fundedResearch.isCenterOrLab");
  const translationScore =
    TRANSLATION_WEIGHT *
    (a.translationWorks || []).reduce((s, x) => s + (Number(x.count) || 1), 0);

  e.scientificActivity.researchOutputScore = cap(
    "scientificActivity.researchOutputScore",
    publishedWorksScore +
      reviewActivitiesScore +
      fundedResearchScore +
      translationScore,
  );
  d.push({
    key: "scientificActivity.researchOutputScore",
    publishedWorksScore,
    reviewActivitiesScore,
    fundedResearchScore,
    translationScore,
    formula:
      "published(intl=2,local=1,chapter/review=0.5) + review(journal=1,thesis/book=0.5) + funded(main=3,participant=2,university=0.5) + translation(1 each) — combined item, capped at 5",
    score: e.scientificActivity.researchOutputScore,
    limit: 5,
  });

  const communityScore = (app.communityActivities || []).reduce((s, entry) => {
    const titles = Array.isArray(entry.title) ? entry.title : [entry.title];
    const weight = Math.max(
      0,
      ...titles.map((t) => COMMUNITY_TITLE_WEIGHTS[t] || 0),
    );
    return s + weight * (Number(entry.count) || 1);
  }, 0);
  const adminPositionScore = (app.administrativePositions || []).reduce(
    (s, entry) => {
      const titles = Array.isArray(entry.title) ? entry.title : [entry.title];
      const weight = Math.max(
        0,
        ...titles.map((t) => ADMIN_POSITION_WEIGHTS[t] || 0),
      );
      return s + weight;
    },
    0,
  );
  e.scientificActivity.communityActivities = cap(
    "scientificActivity.communityActivities",
    communityScore + adminPositionScore,
  );
  d.push({
    key: "scientificActivity.communityActivities",
    communityScore,
    adminPositionScore,
    formula:
      "community activity titles weighted 1-3 pts each + administrative positions weighted 3-4 pts each — combined, capped at 15",
    score: e.scientificActivity.communityActivities,
    limit: 15,
  });

  e.scientificActivity.total = cap(
    "scientificActivity.total",
    e.scientificActivity.awardsGrantsPatents +
      e.scientificActivity.scientificBodyMembership +
      e.scientificActivity.conferenceParticipation +
      e.scientificActivity.thesisSupervision +
      e.scientificActivity.researchOutputScore +
      e.scientificActivity.communityActivities,
  );

  e.finalScore = cap(
    "finalScore",
    e.councilApprovedResearchScore +
      e.internationalResearchEvaluationScore.total +
      e.scientificActivity.total,
  );

  this.scoreDetails = d;
});

module.exports = model("SuperiorityGradesHumanSector", gradesSchema);