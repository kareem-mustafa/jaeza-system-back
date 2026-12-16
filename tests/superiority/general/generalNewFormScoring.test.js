process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

const assert = require("node:assert/strict");
const { test } = require("node:test");

const config = require("../../../utils/superiority/general/scoring");
const {
  assertTotals,
  normalizeEvaluation,
  hIndexScore,
  citationsScore,
  quartileScore,
  researcherRoleScore,
  thesisSupervisionScore,
  clamp,
} = config;
const {
  createEvaluationSchema,
} = require("../../../validators/superiority/generalEvaluationValidators");

const oid = (suffix = 1) =>
  `507f1f77bcf86cd7994390${String(suffix).padStart(2, "0")}`;

test("superiority-general new form: 35 + 30 + 35 = 100", () => {
  assert.deepEqual(assertTotals(), { sectionA: 35, sectionB: 30, final: 100 });
  assert.equal(config.limits.scipScore, 35);
  assert.equal(config.limits.hindex, 20);
  assert.equal(config.limits.citations, 15);
  assert.equal(config.limits.researchEvaluation, 30);
  assert.equal(config.limits.quartile, 20);
  assert.equal(config.limits.researchRole, 10);
  assert.equal(config.limits.activity.total, 35);
  assert.equal(config.limits.finalScore, 100);
  assert.equal(config.maxResearches, 5);
});

test("superiority-general new form: H-index score = min(HIndex, 20)", () => {
  const cases = [
    [0, 0],
    [5, 5],
    [20, 20],
    [21, 20],
    [50, 20],
  ];
  for (const [input, expected] of cases) {
    assert.equal(hIndexScore(input), expected, `H-index ${input}`);
  }
  assert.equal(hIndexScore(-3), 0);
});

test("superiority-general new form: citations score = min(floor(citations / 50), 15)", () => {
  const cases = [
    [0, 0],
    [49, 0],
    [50, 1],
    [100, 2],
    [149, 2],
    [150, 3],
    [750, 15],
    [1000, 15],
  ];
  for (const [input, expected] of cases) {
    assert.equal(citationsScore(input), expected, `citations ${input}`);
  }
  assert.equal(citationsScore(-50), 0);
});

test("superiority-general new form: quartile points Q1=4, Q2=3, Q3=2, Q4=1", () => {
  assert.equal(quartileScore("q1"), 4);
  assert.equal(quartileScore("Q1"), 4);
  assert.equal(quartileScore("q2"), 3);
  assert.equal(quartileScore("Q2"), 3);
  assert.equal(quartileScore("q3"), 2);
  assert.equal(quartileScore("Q3"), 2);
  assert.equal(quartileScore("q4"), 1);
  assert.equal(quartileScore("Q4"), 1);
  assert.equal(quartileScore(""), 0);
  assert.equal(quartileScore("other"), 0);
});

test("superiority-general new form: researcher role single=2, corresponding=1, co-author=0.5", () => {
  assert.equal(researcherRoleScore("first_author"), 2);
  assert.equal(researcherRoleScore("باحث وحيد"), 2);
  assert.equal(researcherRoleScore("وحيد"), 2);
  assert.equal(researcherRoleScore("corresponding_author"), 1);
  assert.equal(researcherRoleScore("باحث مراسل"), 1);
  assert.equal(researcherRoleScore("other"), 0.5);
  assert.equal(researcherRoleScore("باحث مشارك"), 0.5);
  assert.equal(researcherRoleScore(""), 0);
});

test("superiority-general new form: supervision score = min(floor(theses / 3), 4)", () => {
  const cases = [
    [0, 0],
    [2, 0],
    [3, 1],
    [5, 1],
    [6, 2],
    [9, 3],
    [12, 4],
    [20, 4],
  ];
  for (const [input, expected] of cases) {
    assert.equal(thesisSupervisionScore(input), expected, `theses ${input}`);
  }
});

test("superiority-general new form: only the first 5 judge-submitted researches are counted", () => {
  const researches = Array.from({ length: 6 }, (_, index) => ({
    _id: oid(index + 1),
    quartile: "q1",
    researcherRole: "first_author",
  }));

  const evaluation = normalizeEvaluation({
    researchEvaluations: researches.map((row) => ({
      researchId: row._id,
      quartile: "Q1",
      role: "باحث وحيد",
    })),
  }, {
    internationalResearchEvaluation: researches,
  });

  assert.equal(evaluation.internationalResearchEvaluationScore.quartileScore, 20);
  assert.equal(evaluation.internationalResearchEvaluationScore.researchRoleScore, 10);
  assert.equal(evaluation.internationalResearchEvaluationScore.total, 30);
  assert.equal(evaluation.researchScores.length, 5);
  assert.equal(evaluation.researchEvaluations.length, 5);
  assert.ok(evaluation.researchEvaluations.every((row) => row.score === 6));
});

test("superiority-general new form: nothing derives from the application; only judge-submitted scores are stored", () => {
  const application = {
    internationalPublishing: { hIndex: 25, citations: 120 },
    internationalResearchEvaluation: [
      { _id: oid(1), quartile: "q1", researcherRole: "first_author" },
      { _id: oid(2), quartile: "q2", researcherRole: "corresponding_author" },
      { _id: oid(3), quartile: "q3", researcherRole: "other" },
      { _id: oid(4), quartile: "q4", researcherRole: "other" },
      { _id: oid(5), quartile: "q1", researcherRole: "first_author" },
    ],
    scientificActivity: {
      thesisSupervision: { isSupervised: { active: true, count: 9 } },
    },
  };

  // بلا درجات مرسلة من المحكّم: أصفار رغم بيانات الطلب الكاملة.
  const empty = normalizeEvaluation({}, application);
  assert.equal(empty.scipScore.total, 0);
  assert.equal(empty.internationalResearchEvaluationScore.total, 0);
  assert.equal(empty.scientificActivity.thesisSupervision, 0);
  assert.equal(empty.finalScore, 0);
  assert.equal(empty.researchScores, undefined);

  // الدرجات المرسلة تُحفظ كما دخلت (بعد السقوف)، ولا تحل محلها بيانات الطلب.
  const evaluation = normalizeEvaluation({
    scipScore: { hindexScore: 20, citationsScore: 2 },
    scientificActivity: { thesisSupervision: 3 },
  }, application);

  assert.equal(evaluation.scipScore.hindexScore, 20);
  assert.equal(evaluation.scipScore.citationsScore, 2);
  assert.equal(evaluation.scipScore.total, 22);
  assert.equal(evaluation.internationalResearchEvaluationScore.total, 0);
  assert.equal(evaluation.scientificActivity.thesisSupervision, 3);
  assert.equal(evaluation.finalScore, 25);
});

test("superiority-general new form: submitted aggregates are capped and never negative", () => {
  const allActivity = Object.fromEntries(
    config.activityItems.map((item) => [item.key, 100]),
  );

  const evaluation = normalizeEvaluation({
    scipScore: { hindexScore: 50, citationsScore: 1000 },
    internationalResearchEvaluationScore: {
      quartileScore: 50,
      researchRoleScore: 50,
    },
    scientificActivity: allActivity,
  }, {});

  assert.equal(evaluation.scipScore.hindexScore, 20);
  assert.equal(evaluation.scipScore.citationsScore, 15);
  assert.equal(evaluation.scipScore.total, 35);
  assert.equal(evaluation.internationalResearchEvaluationScore.quartileScore, 20);
  assert.equal(evaluation.internationalResearchEvaluationScore.researchRoleScore, 10);
  assert.equal(evaluation.internationalResearchEvaluationScore.total, 30);
  assert.equal(evaluation.scientificActivity.total, 35);
  assert.equal(evaluation.finalScore, 100);

  const negative = normalizeEvaluation({
    scipScore: { hindexScore: -5, citationsScore: -100 },
    internationalResearchEvaluationScore: { quartileScore: -2, researchRoleScore: -2 },
    scientificActivity: { awardsGrantsPatents: -5 },
  }, {});

  assert.equal(negative.scipScore.hindexScore, 0);
  assert.equal(negative.scipScore.citationsScore, 0);
  assert.equal(negative.internationalResearchEvaluationScore.quartileScore, 0);
  assert.equal(negative.internationalResearchEvaluationScore.researchRoleScore, 0);
  assert.equal(negative.scientificActivity.awardsGrantsPatents, 0);
  assert.equal(negative.finalScore, 0);
  assert.equal(clamp(-1), 0);
});

test("superiority-general new form: judge research rows are accepted and scored", () => {
  const application = {
    internationalResearchEvaluation: [
      { _id: oid(1), quartile: "q2", researcherRole: "corresponding_author" },
      { _id: oid(2), quartile: "q4", researcherRole: "other" },
    ],
  };

  const evaluation = normalizeEvaluation({
    researchEvaluations: [
      {
        researchId: oid(1),
        role: "باحث وحيد",
        quartile: "Q1",
        score: 1,
        note: "بحث متميز",
      },
      {
        researchId: oid(2),
        role: "باحث مُشارك",
        quartile: "Q3",
        score: 2,
        note: "",
      },
    ],
  }, application);

  assert.equal(evaluation.internationalResearchEvaluationScore.quartileScore, 6);
  assert.equal(evaluation.internationalResearchEvaluationScore.researchRoleScore, 2.5);
  assert.equal(evaluation.internationalResearchEvaluationScore.total, 8.5);
  assert.equal(evaluation.researchEvaluations[0].note, "بحث متميز");
  assert.equal(evaluation.researchEvaluations[0].score, 6);
});

test("superiority-general validation: research rows accepted, section caps enforced", () => {
  const row = {
    researchId: oid(1),
    role: "باحث وحيد",
    quartile: "Q1",
    score: 4,
    note: "ملاحظة",
  };

  const okRows = createEvaluationSchema.safeParse({
    evaluation: { researchEvaluations: [row] },
  });
  assert.equal(okRows.success, true);

  const okAggregate = createEvaluationSchema.safeParse({
    evaluation: { scipScore: { hindexScore: 20, citationsScore: 15 } },
  });
  assert.equal(okAggregate.success, true);

  const overHindex = createEvaluationSchema.safeParse({
    evaluation: { scipScore: { hindexScore: 21 } },
  });
  assert.equal(overHindex.success, false);

  const negative = createEvaluationSchema.safeParse({
    evaluation: { scientificActivity: { awardsGrantsPatents: -1 } },
  });
  assert.equal(negative.success, false);

  const overQuartile = createEvaluationSchema.safeParse({
    evaluation: { internationalResearchEvaluationScore: { quartileScore: 21 } },
  });
  assert.equal(overQuartile.success, false);
});
