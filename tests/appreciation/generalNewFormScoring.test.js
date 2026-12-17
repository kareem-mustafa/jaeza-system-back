process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

const assert = require("node:assert/strict");
const { test } = require("node:test");

const config = require("../../utils/appreciation/general/scoring");
const {
  assertTotals,
  normalizeEvaluation,
  hIndexScore,
  citationsScore,
  thesisSupervisionScore,
  awardsGrantsPatentsScore,
  scientificBodyMembershipScore,
  conferenceParticipationScore,
  publishedWorksScore,
  reviewActivitiesScore,
  fundedResearchScore,
  communityActivitiesScore,
  administrativePositionsScore,
  clamp,
} = config;
const {
  createEvaluationSchema,
} = require("../../validators/appreciation/general/evaluationValidators");

const flag = (count = 1, active = true) => ({ active, count });

test("appreciation-general new form: 40 + 40 + 20 = 100", () => {
  assert.deepEqual(assertTotals(), {
    publication: 40,
    scientificActivity: 40,
    communityActivity: 20,
    final: 100,
  });

  assert.equal(config.limits.scipScore.total, 40);
  assert.equal(config.limits.scipScore.hindexScore, 25);
  assert.equal(config.limits.scipScore.citationsScore, 15);

  assert.equal(config.limits.scientificActivity.total, 40);
  assert.equal(config.limits.scientificActivity.awardsGrantsPatents, 5);
  assert.equal(config.limits.scientificActivity.scientificBodyMembership, 5);
  assert.equal(config.limits.scientificActivity.conferenceParticipation, 5);
  assert.equal(config.limits.scientificActivity.thesisSupervision, 5);
  assert.equal(config.limits.scientificActivity.publishedWorks, 5);
  assert.equal(config.limits.scientificActivity.reviewActivities, 5);
  assert.equal(config.limits.scientificActivity.fundedResearch, 10);

  assert.equal(config.limits.communityActivity.total, 20);
  assert.equal(config.limits.communityActivity.communityActivitySub, 15);
  assert.equal(config.limits.communityActivity.administrativePositions, 5);
  assert.equal(config.limits.finalScore, 100);
});

test("appreciation-general new form: H-index score = min(HIndex, 25)", () => {
  const cases = [
    [0, 0],
    [10, 10],
    [25, 25],
    [30, 25],
    [100, 25],
  ];
  for (const [input, expected] of cases) {
    assert.equal(hIndexScore(input), expected, `H-index ${input}`);
  }
  assert.equal(hIndexScore(-5), 0);
  assert.equal(hIndexScore(undefined), 0);
});

test("appreciation-general new form: citations score = min(floor(citations / 100), 15)", () => {
  const cases = [
    [0, 0],
    [99, 0],
    [100, 1],
    [199, 1],
    [200, 2],
    [500, 5],
    [1000, 10],
    [1500, 15],
    [2000, 15],
  ];
  for (const [input, expected] of cases) {
    assert.equal(citationsScore(input), expected, `citations ${input}`);
  }
  assert.equal(citationsScore(-100), 0);
});

test("appreciation-general new form: supervision = min(floor(theses / 3), 5)", () => {
  const cases = [
    [0, 0],
    [2, 0],
    [3, 1],
    [6, 2],
    [9, 3],
    [12, 4],
    [15, 5],
    [20, 5],
  ];
  for (const [input, expected] of cases) {
    assert.equal(thesisSupervisionScore(input), expected, `theses ${input}`);
  }
  assert.equal(
    thesisSupervisionScore({ isSupervised: { active: true, count: 7 } }),
    2,
    "object form",
  );
});

test("appreciation-general new form: project/lab/center points and 10-point cap", () => {
  assert.equal(fundedResearchScore({ isMain: flag(1) }), 1.5);
  assert.equal(fundedResearchScore({ isParticipant: flag(1) }), 1);
  assert.equal(fundedResearchScore({ isUni: flag(1) }), 0.5);
  assert.equal(fundedResearchScore({ isCenterOrLab: flag(1) }), 2);

  assert.equal(
    fundedResearchScore({
      isMain: flag(2),
      isParticipant: flag(1),
      isUni: flag(1),
      isCenterOrLab: flag(1),
    }),
    6.5,
  );

  assert.equal(
    fundedResearchScore({
      isMain: flag(10),
      isParticipant: flag(10),
      isUni: flag(10),
      isCenterOrLab: flag(10),
    }),
    10,
    "item cap",
  );
});

test("appreciation-general new form: awards, membership, conferences, books and review", () => {
  assert.equal(
    awardsGrantsPatentsScore({
      isGlobal: { award: flag(1), grants: flag(1), patents: flag(1) },
      isRegional: { award: flag(1), grants: flag(1) },
      isLocal: { award: flag(1) },
    }),
    5,
    "awards 2+2+2+1+1+0.5 capped at 5",
  );

  assert.equal(
    awardsGrantsPatentsScore({
      isGlobal: { active: false, award: flag(1) },
    }),
    0,
    "inactive scope is ignored",
  );

  assert.equal(
    scientificBodyMembershipScore({
      isInternational: flag(1),
      isSpecial: flag(1),
      isLocal: flag(1),
    }),
    2.5,
  );

  assert.equal(
    conferenceParticipationScore({
      isInternationalConference: flag(1),
      isLocalConference: flag(1),
      isOrganizing: flag(1),
    }),
    2,
  );

  assert.equal(
    publishedWorksScore([
      { scope: "international" },
      { scope: "local" },
      { scope: "chapter" },
      { scope: "review" },
    ]),
    4,
  );

  assert.equal(
    reviewActivitiesScore({
      isInternational: flag(2),
      isThesis: flag(2),
      isBook: flag(2),
      isPromotionCommittee: flag(2),
    }),
    4,
  );
});

test("appreciation-general new form: one point per distinct activity, cap 15", () => {
  const rows = (count) =>
    Array.from({ length: count }, (_, index) => ({
      title: [`نشاط ${index + 1}`],
      count: 1,
    }));

  assert.equal(communityActivitiesScore(rows(1)), 1);
  assert.equal(communityActivitiesScore(rows(5)), 5);
  assert.equal(communityActivitiesScore(rows(15)), 15);
  assert.equal(communityActivitiesScore(rows(20)), 15);

  assert.equal(
    communityActivitiesScore([{ title: ["القوافل"] }, { title: ["القوافل"] }]),
    1,
    "duplicates are one activity",
  );
});

test("appreciation-general new form: administrative positions 5/4/3 and 5-point cap", () => {
  const score = (title) => administrativePositionsScore([{ title: [title] }]);

  assert.equal(score("رئيس جامعة"), 5);
  assert.equal(score("نائب رئيس جامعة"), 5);
  assert.equal(score("مناصب مرموقة خارج الجامعة"), 5);
  assert.equal(score("عميد كلية"), 4);
  assert.equal(score("وكيل كلية"), 4);
  assert.equal(score("رئيس قسم"), 3);
  assert.equal(score("مدير برنامج أكاديمي"), 3);

  assert.equal(
    administrativePositionsScore([
      { title: ["رئيس قسم"] },
      { title: ["مدير برنامج أكاديمي"] },
    ]),
    5,
    "5-point cap",
  );
});

test("appreciation-general new form: normalizeEvaluation stores only judge-submitted scores, nothing derived from the application", () => {
  const application = {
    internationalPublishing: { hIndex: 30, citations: 2000 },
    scientificActivity: {
      awardsGrantsPatents: {
        isGlobal: { award: flag(3) },
      },
      scientificBodyMembership: {
        isInternational: flag(1),
        isSpecial: flag(1),
        isLocal: flag(2),
      },
      conferenceParticipation: {
        isInternationalConference: flag(1),
        isLocalConference: flag(2),
        isOrganizing: flag(2),
      },
      thesisSupervision: { isSupervised: flag(15) },
      publishedWorks: [
        { scope: "international" },
        { scope: "local" },
        { scope: "chapter" },
        { scope: "review" },
      ],
      reviewActivities: {
        isInternational: flag(2),
        isThesis: flag(1),
        isBook: flag(1),
        isPromotionCommittee: flag(2),
      },
      fundedResearch: {
        isMain: flag(2),
        isParticipant: flag(1),
        isUni: flag(1),
        isCenterOrLab: flag(1),
      },
      communityActivities: [
        { title: ["المشاركة في إعداد وتنفيذ البرامج الدراسية"] },
        { title: ["القوافل"] },
      ],
      administrativePositions: [
        { title: ["عميد كلية"] },
        { title: ["رئيس قسم"] },
      ],
    },
  };

  // بلا أي درجات مرسلة من المحكّم: كل شيء صفر رغم ثراء بيانات الطلب.
  const empty = normalizeEvaluation({}, application);
  assert.equal(empty.scipScore.total, 0);
  assert.equal(empty.scientificActivity.total, 0);
  assert.equal(empty.communityActivity.total, 0);
  assert.equal(empty.finalScore, 0);

  // الدرجات المرسلة تُحفظ كما هي (بعد السقوف) ولا تُستبدل بمشتقات الطلب.
  const evaluation = normalizeEvaluation({
    scipScore: { hindexScore: 10, citationsScore: 5 },
    scientificActivity: {
      awardsGrantsPatents: 5,
      scientificBodyMembership: 3,
      conferenceParticipation: 3,
      thesisSupervision: 5,
      publishedWorks: 4,
      reviewActivities: 3,
      fundedResearch: 6.5,
    },
    communityActivity: { communityActivitySub: 2, administrativePositions: 5 },
  }, application);

  assert.equal(evaluation.scipScore.hindexScore, 10);
  assert.equal(evaluation.scipScore.citationsScore, 5);
  assert.equal(evaluation.scipScore.total, 15);

  assert.equal(evaluation.scientificActivity.awardsGrantsPatents, 5);
  assert.equal(evaluation.scientificActivity.scientificBodyMembership, 3);
  assert.equal(evaluation.scientificActivity.conferenceParticipation, 3);
  assert.equal(evaluation.scientificActivity.thesisSupervision, 5);
  assert.equal(evaluation.scientificActivity.publishedWorks, 4);
  assert.equal(evaluation.scientificActivity.reviewActivities, 3);
  assert.equal(evaluation.scientificActivity.fundedResearch, 6.5);
  assert.equal(evaluation.scientificActivity.total, 29.5);

  assert.equal(evaluation.communityActivity.communityActivitySub, 2);
  assert.equal(evaluation.communityActivity.administrativePositions, 5);
  assert.equal(evaluation.communityActivity.total, 7);

  assert.equal(evaluation.finalScore, 51.5);
});

test("appreciation-general new form: submitted values are capped and never negative", () => {
  const allActivity = Object.fromEntries(
    config.activityItems.map((item) => [item.key, 1000]),
  );

  const evaluation = normalizeEvaluation({
    scipScore: { hindexScore: 50, citationsScore: 1000 },
    scientificActivity: allActivity,
    communityActivity: {
      communityActivitySub: 1000,
      administrativePositions: 1000,
    },
  }, {});

  assert.equal(evaluation.scipScore.hindexScore, 25);
  assert.equal(evaluation.scipScore.citationsScore, 15);
  assert.equal(evaluation.scipScore.total, 40);
  assert.equal(evaluation.scientificActivity.total, 40);
  assert.equal(evaluation.communityActivity.total, 20);
  assert.equal(evaluation.finalScore, 100);

  const negative = normalizeEvaluation({
    scipScore: { hindexScore: -5, citationsScore: -100 },
    scientificActivity: { fundedResearch: -10 },
    communityActivity: {
      communityActivitySub: -10,
      administrativePositions: -10,
    },
  }, {});

  assert.equal(negative.scipScore.hindexScore, 0);
  assert.equal(negative.scipScore.citationsScore, 0);
  assert.equal(negative.scientificActivity.fundedResearch, 0);
  assert.equal(negative.communityActivity.total, 0);
  assert.equal(negative.finalScore, 0);
  assert.equal(clamp(-1), 0);
});

test("appreciation-general validation: decimal scores accepted and caps enforced", () => {
  const ok = createEvaluationSchema.safeParse({
    evaluation: {
      scipScore: { hindexScore: 25, citationsScore: 15 },
      scientificActivity: { fundedResearch: 6.5 },
      communityActivity: {
        communityActivitySub: 15,
        administrativePositions: 5,
      },
    },
  });
  assert.equal(ok.success, true);

  // القاعدة الجديدة: الـvalidator لا يرفض ما دخل؛ الخادم يقصّ عند حد البند.
  const overHindex = createEvaluationSchema.safeParse({
    evaluation: { scipScore: { hindexScore: 26 } },
  });
  assert.equal(overHindex.success, false);

  const overCitation = createEvaluationSchema.safeParse({
    evaluation: { scipScore: { citationsScore: 16 } },
  });
  assert.equal(overCitation.success, false);

  const overProject = createEvaluationSchema.safeParse({
    evaluation: { scientificActivity: { fundedResearch: 10.5 } },
  });
  assert.equal(overProject.success, false);

  const overCommunity = createEvaluationSchema.safeParse({
    evaluation: { communityActivity: { communityActivitySub: 16 } },
  });
  assert.equal(overCommunity.success, false);

  const negative = createEvaluationSchema.safeParse({
    evaluation: { communityActivity: { administrativePositions: -1 } },
  });
  assert.equal(negative.success, false);
});
