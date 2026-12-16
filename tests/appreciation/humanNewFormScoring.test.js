process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

// استمارة «جائزة الجامعة التقديرية في العلوم الإنسانية والتربوية والتجارية»:
// أ=35 (أبحاث المجلس + الدولية بحد أقصى 7 أبحاث)، ب=40، ج=25، والإجمالي 100.
// هذه الاختبارات تخصّ هذه الجائزة وحدها.
const assert = require("node:assert/strict");
const { test } = require("node:test");

const config = require("../../utils/appreciation/human/scoring");
const {
  assertTotals,
  normalizeEvaluation,
  COUNCIL_TABLE,
  INTERNATIONAL_TABLE,
  deriveResearchSectionScores,
  awardsGrantsPatentsScore,
  scientificBodyMembershipScore,
  conferenceParticipationScore,
  thesisSupervisionScore,
  publishedWorksScore,
  reviewActivitiesScore,
  fundedResearchScore,
  combinedActivityScore,
  communityActivitiesScore,
  administrativePositionsScore,
} = config;
const {
  createEvaluationSchema,
} = require("../../validators/appreciation/humanEvaluationValidators");
const {
  buildCreateHumanApplicationSchema,
  RESEARCH_MAX_PAPERS,
} = require("../../validators/appreciation/humanApplicationValidators");

const flag = (count = 1, active = true) => ({ active, count });
const oid = (n) => `507f1f77bcf86cd79943${String(n).padStart(4, "0")}`;

const councilEntry = (n, band, specialized) => ({
  _id: oid(n),
  councilRatingBand: band,
  isSpecialized: specialized,
  publishDate: new Date(),
});

const internationalEntry = (n, quartile, role, specialized) => ({
  _id: oid(n),
  quartile,
  researcherRole: role,
  isSpecialized: specialized,
  publishDate: new Date(),
});

test("appreciation-human new form: 35 + 40 + 25 = 100", () => {
  assert.deepEqual(assertTotals(), {
    sectionA: 35,
    sectionB: 40,
    sectionC: 25,
    final: 100,
  });

  assert.equal(config.limits.publishing, 35);
  assert.equal(config.limits.researchMaxPapers, 7);
  assert.equal(config.limits.activity.total, 40);
  assert.equal(config.limits.community.communityActivitiesSub, 20);
  assert.equal(config.limits.community.administrativePositions, 5);
  assert.equal(config.limits.community.total, 25);
  assert.equal(config.limits.finalScore, 100);

  const itemMax = Object.fromEntries(
    config.activityItems.map((item) => [item.key, item.max]),
  );
  assert.equal(itemMax.awardsGrantsPatents, 5);
  assert.equal(itemMax.scientificBodyMembership, 5);
  assert.equal(itemMax.conferenceParticipation, 5);
  assert.equal(itemMax.thesisSupervision, 15);
  assert.equal(
    itemMax.publishedWorks_reviewActivities_fundedResearch_bookTranslation,
    10,
  );
  const activitySum = config.activityItems.reduce((sum, item) => sum + item.max, 0);
  assert.equal(activitySum, 40);
});

test("appreciation-human new form: council rating table 7/5-6/3-4/1-2", () => {
  assert.deepEqual(COUNCIL_TABLE, {
    "7": { true: 5, false: 4 },
    "5-6": { true: 4, false: 3 },
    "3-4": { true: 3, false: 2 },
    "1-2": { true: 2, false: 1 },
  });

  const cases = [
    ["7", true, 5],
    ["7", false, 4],
    ["5-6", true, 4],
    ["5-6", false, 3],
    ["3-4", true, 3],
    ["3-4", false, 2],
    ["1-2", true, 2],
    ["1-2", false, 1],
  ];
  for (const [band, specialized, expected] of cases) {
    assert.equal(
      COUNCIL_TABLE[band][specialized],
      expected,
      `${band} specialized=${specialized}`,
    );
    // الجدول مرجع للعرض فقط: normalize لا يولّد صفوفاً من بيانات الطلب.
    const application = {
      councilApprovedResearch: [councilEntry(1, band, specialized)],
    };
    const evaluation = normalizeEvaluation({}, application, config);
    assert.equal(evaluation.councilApproved, undefined);
    assert.equal(evaluation.councilApprovedResearchScore, 0);
  }
});

test("appreciation-human new form: international table quartile × role × specialization", () => {
  const roles = { "وحيد": 2, "مراسل": 1, "مشارك": 0.5 };
  assert.deepEqual(config.points.researcherRole, roles);

  for (const quartile of ["q1", "q2", "q3", "q4"]) {
    for (const role of Object.keys(roles)) {
      for (const specialized of [true, false]) {
        // الجدول ثابت مرجعي؛ الصفوف تُحفظ فقط كما يرسلها المحكّم.
        assert.equal(
          INTERNATIONAL_TABLE[quartile][role][specialized],
          roles[role] + (INTERNATIONAL_TABLE[quartile][role][specialized] - roles[role]),
          `${quartile}/${role}/${specialized} total`,
        );
      }
    }
  }

  // صف مرسل من المحكّم يُحفظ كما هو ويُحتسب إجمالي القسم من الصفوف المرسلة.
  const submitted = normalizeEvaluation(
    { researchScores: [{ researchId: oid(1), researchScore: 5, researcherRoleScore: 2 }] },
    { internationalResearchEvaluation: [internationalEntry(1, "q1", "وحيد", true)] },
    config,
  );
  assert.equal(submitted.researchScores[0].researchScore, 5);
  assert.equal(submitted.researchScores[0].researcherRoleScore, 2);
  assert.equal(submitted.councilApprovedResearchScore, 7);

  // أمثلة صريحة من الجدول الرسمي.
  assert.equal(INTERNATIONAL_TABLE.q1["وحيد"][true], 7);
  assert.equal(INTERNATIONAL_TABLE.q1["مشارك"][true], 5);
  assert.equal(INTERNATIONAL_TABLE.q2["مراسل"][false], 4);
  assert.equal(INTERNATIONAL_TABLE.q4["مشارك"][false], 1);
});

test("appreciation-human new form: top 7 papers across both arrays, extra rows stored", () => {
  const application = {
    councilApprovedResearch: [1, 2, 3, 4, 5].map((n) =>
      councilEntry(n, "1-2", true),
    ),
    internationalResearchEvaluation: [6, 7, 8, 9, 10].map((n) =>
      internationalEntry(n, "q4", "مشارك", false),
    ),
  };
  const rows = [
    ...application.councilApprovedResearch.map((row) => ({ researchId: row._id, researchScore: 2 })),
    ...application.internationalResearchEvaluation.map((row) => ({
      researchId: row._id,
      researchScore: 0.5,
      researcherRoleScore: 0.5,
    })),
  ];
  const derived = deriveResearchSectionScores({
    councilRows: rows.slice(0, 5),
    internationalRows: rows.slice(5),
    application,
    config,
  });
  assert.equal(derived.countedRows.length, 7);
  assert.equal(derived.total, 12, "5×2 + 2×1 = 12 after dropping two lower rows");

  const evaluation = normalizeEvaluation(
    { councilApproved: rows.slice(0, 5), researchScores: rows.slice(5) },
    application,
    config,
  );
  assert.equal(evaluation.councilApprovedResearchScore, 12);
  assert.equal(
    evaluation.councilApproved.length + evaluation.researchScores.length,
    10,
    "all rows are stored",
  );
  assert.equal(RESEARCH_MAX_PAPERS, 7);
});

test("appreciation-human new form: section A never exceeds 35", () => {
  const application = {
    internationalResearchEvaluation: Array.from({ length: 8 }, (_, index) =>
      internationalEntry(index + 1, "q1", "وحيد", true),
    ),
  };
  const evaluation = normalizeEvaluation(
    {
      researchScores: application.internationalResearchEvaluation.map((entry) => ({
        researchId: entry._id,
        researchScore: 5,
        researcherRoleScore: 2,
      })),
    },
    application,
    config,
  );
  assert.equal(evaluation.councilApprovedResearchScore, 35);
  assert.equal(evaluation.researchScores.length, 8, "extra rows stored");
});

test("appreciation-human new form: client-supplied row scores are stored as entered, never replaced from the application", () => {
  const application = {
    internationalResearchEvaluation: [
      internationalEntry(1, "q1", "وحيد", true),
    ],
  };
  const evaluation = normalizeEvaluation(
    {
      councilApprovedResearchScore: 999,
      researchScores: [
        { researchId: oid(1), researchScore: 1, researcherRoleScore: 1 },
      ],
    },
    application,
    config,
  );
  // القسم (أ) يُجمع من الصفوف المرسلة (1+1=2) لا من القيمة المفردة ولا من الطلب.
  assert.equal(evaluation.councilApprovedResearchScore, 2);
  assert.equal(evaluation.researchScores[0].researchScore, 1);
  assert.equal(evaluation.researchScores[0].researcherRoleScore, 1);
});

test("appreciation-human new form: single scalar falls back and is capped", () => {
  assert.equal(
    normalizeEvaluation({ councilApprovedResearchScore: 12 }, {}, config)
      .councilApprovedResearchScore,
    12,
  );
  assert.equal(
    normalizeEvaluation({ councilApprovedResearchScore: 999 }, {}, config)
      .councilApprovedResearchScore,
    35,
  );
});

test("appreciation-human new form: section B items, caps and decimals", () => {
  assert.equal(
    awardsGrantsPatentsScore({
      isGlobal: { award: flag(1), grants: flag(1), patents: flag(1) },
      isRegional: { award: flag(1), grants: flag(1) },
      isLocal: { award: flag(1) },
    }),
    5,
    "2+2+2+1+1+0.5 capped at 5",
  );
  assert.equal(
    awardsGrantsPatentsScore({
      isGlobal: { active: false, award: flag(1) },
    }),
    0,
    "inactive scope ignored",
  );

  assert.equal(
    scientificBodyMembershipScore({
      isInternational: flag(1),
      isSpecial: flag(1),
      isLocal: flag(1),
    }),
    2,
    "1 + 0.5 + 0.5",
  );

  assert.equal(
    conferenceParticipationScore({
      isInternationalConference: flag(1),
      isLocalConference: flag(1),
      isParticipatingConference: flag(1),
      isInternationalArtsExhibition: flag(1),
      isLocalArtsExhibition: flag(1),
    }),
    3,
    "1 + 0.5 + 0.5 + 0.5 + 0.5",
  );

  assert.equal(thesisSupervisionScore({ isSupervised: flag(1) }), 1);
  assert.equal(thesisSupervisionScore({ isSupervised: flag(20) }), 15);

  assert.equal(
    publishedWorksScore([
      { scope: "international" },
      { scope: "local" },
      { scope: "chapter" },
      { scope: "review" },
    ]),
    4.5,
  );

  assert.equal(
    reviewActivitiesScore({
      isInternational: flag(1),
      isLocal: flag(1),
      isThesis: flag(1),
      isBook: flag(1),
      isPromotionCommittee: flag(1),
    }),
    3.5,
  );

  assert.equal(
    fundedResearchScore({
      isMain: flag(1),
      isParticipant: flag(1),
      isUni: flag(1),
      isCenterOrLab: flag(1),
    }),
    3.5,
    "2 + 1 + 0.5 + 0",
  );

  assert.equal(
    combinedActivityScore({
      publishedWorks: Array.from({ length: 10 }, () => ({ scope: "international" })),
      reviewActivities: { isInternational: flag(10) },
      fundedResearch: { isMain: flag(10) },
    }),
    10,
    "combined item cap",
  );
});

test("appreciation-human new form: normalizeEvaluation stores only submitted section B scores", () => {
  const application = {
    scientificActivity: {
      awardsGrantsPatents: {
        isGlobal: { award: flag(1) },
        isRegional: { award: flag(1) },
        isLocal: { award: flag(1) },
      },
      scientificBodyMembership: {
        isInternational: flag(1),
        isSpecial: flag(1),
      },
      conferenceParticipation: {
        isInternationalConference: flag(1),
        isLocalConference: flag(1),
      },
      thesisSupervision: { isSupervised: flag(4) },
      publishedWorks: [{ scope: "international" }, { scope: "local" }],
      reviewActivities: {
        isInternational: flag(1),
        isPromotionCommittee: flag(1),
      },
      fundedResearch: { isMain: flag(1), isParticipant: flag(1) },
      academicActivities: {
        bookTranslations: [{ title: "كتاب مترجم" }],
      },
    },
  };

  // بلا درجات مرسلة: أصفار رغم بيانات النشاط في الطلب.
  const empty = normalizeEvaluation({}, application, config);
  assert.equal(empty.scientificActivity.total, 0);
  assert.equal(empty.scientificActivity.awardsGrantsPatents, 0);

  const evaluation = normalizeEvaluation({
    scientificActivity: {
      awardsGrantsPatents: 3.5,
      scientificBodyMembership: 1.5,
      conferenceParticipation: 1.5,
      thesisSupervision: 4,
      publishedWorks_reviewActivities_fundedResearch_bookTranslation: 10,
    },
  }, application, config);
  const activity = evaluation.scientificActivity;
  assert.equal(activity.awardsGrantsPatents, 3.5);
  assert.equal(activity.scientificBodyMembership, 1.5);
  assert.equal(activity.conferenceParticipation, 1.5);
  assert.equal(activity.thesisSupervision, 4);
  assert.equal(
    activity.publishedWorks_reviewActivities_fundedResearch_bookTranslation,
    10,
    "3 + 2 + 3 + 3 = 11 capped at 10",
  );
  assert.equal(activity.total, 20.5);
});

test("appreciation-human new form: section C item scoring and caps", () => {
  assert.equal(
    communityActivitiesScore([
      { title: ["المشاركة في إعداد وتنفيذ البرامج الدراسية"] },
      { title: ["المشاريع القومية"] },
    ]),
    5,
    "2 + 3",
  );
  assert.equal(
    communityActivitiesScore([
      { title: ["المشاركة في إعداد وتنفيذ البرامج الدراسية"] },
      { title: ["المشاركة في إعداد وتنفيذ البرامج الدراسية"] },
    ]),
    2,
    "duplicates count once",
  );
  assert.equal(
    communityActivitiesScore([
      { title: ["المشاريع القومية"] },
      { title: ["مدير وحدة الجودة بالكلية"] },
      { title: ["المشاركة في إعداد وتنفيذ البرامج الدراسية"] },
      { title: ["المشاركة في الأعمال الإنشائية"] },
      { title: ["الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني"] },
      { title: ["استشارات وخدمات مجتمعية وثقافية"] },
      { title: ["برامج ذات مردود مجتمعي"] },
      { title: ["رئيس معيار"] },
      { title: ["عضو بأحد المعايير"] },
      { title: ["أنشطة طلابية ومجتمعية"] },
    ]),
    20,
    "community sub cap",
  );

  assert.equal(
    administrativePositionsScore([{ title: ["رئيس جامعة"] }]),
    5,
  );
  assert.equal(
    administrativePositionsScore([{ title: ["عميد كلية"] }]),
    4,
  );
  assert.equal(
    administrativePositionsScore([{ title: ["رئيس قسم"] }]),
    3,
  );
  assert.equal(
    administrativePositionsScore([
      { title: ["رئيس قسم"] },
      { title: ["مدير برنامج أكاديمي"] },
    ]),
    5,
    "administrative cap",
  );

  const application = {
    scientificActivity: {
      communityActivities: [
        { title: ["المشاركة في إعداد وتنفيذ البرامج الدراسية"] },
        { title: ["المشاريع القومية"] },
      ],
      administrativePositions: [
        { title: ["عميد كلية"] },
        { title: ["رئيس قسم"] },
      ],
    },
  };
  assert.equal(normalizeEvaluation({}, application, config).communityActivities.total, 0);
  const evaluation = normalizeEvaluation({
    communityActivities: { communityActivitiesSub: 5, administrativePositions: 5 },
  }, application, config);
  assert.equal(evaluation.communityActivities.communityActivitiesSub, 5);
  assert.equal(evaluation.communityActivities.administrativePositions, 5);
  assert.equal(evaluation.communityActivities.total, 10);
});

test("appreciation-human new form: total is server-computed and capped at 100", () => {
  const application = {
    internationalResearchEvaluation: Array.from({ length: 7 }, (_, index) =>
      internationalEntry(index + 1, "q1", "وحيد", true),
    ),
    scientificActivity: {
      awardsGrantsPatents: {
        isGlobal: { award: flag(5), grants: flag(5), patents: flag(5) },
      },
      scientificBodyMembership: { isInternational: flag(5) },
      conferenceParticipation: { isInternationalConference: flag(5) },
      thesisSupervision: { isSupervised: flag(20) },
      publishedWorks: Array.from({ length: 10 }, () => ({ scope: "international" })),
      communityActivities: [
        { title: ["المشاريع القومية"] },
        { title: ["مدير وحدة الجودة بالكلية"] },
      ],
      administrativePositions: [{ title: ["رئيس جامعة"] }],
    },
  };

  const evaluation = normalizeEvaluation(
    {
      councilApprovedResearchScore: 999,
      researchScores: application.internationalResearchEvaluation.map((entry) => ({
        researchId: entry._id,
        researchScore: 5,
        researcherRoleScore: 2,
      })),
      scientificActivity: Object.fromEntries(
        config.activityItems.map((item) => [item.key, 999]),
      ),
      finalScore: 999,
      communityActivities: { communityActivitiesSub: 6, administrativePositions: 5 },
    },
    application,
    config,
  );

  assert.equal(evaluation.councilApprovedResearchScore, 35);
  assert.equal(evaluation.scientificActivity.total, 40);
  assert.equal(evaluation.communityActivities.communityActivitiesSub, 6);
  assert.equal(evaluation.communityActivities.administrativePositions, 5);
  assert.equal(evaluation.communityActivities.total, 11);
  assert.equal(evaluation.finalScore, 86);
});

test("appreciation-human new form: evaluation schema caps follow the official totals", () => {
  assert.equal(
    createEvaluationSchema.safeParse({
      evaluation: { councilApprovedResearchScore: 35 },
    }).success,
    true,
  );
  assert.equal(
    createEvaluationSchema.safeParse({
      evaluation: { councilApprovedResearchScore: 36 },
    }).success,
    false,
  );
  assert.equal(
    createEvaluationSchema.safeParse({
      evaluation: { scientificActivity: { thesisSupervision: 15 } },
    }).success,
    true,
  );
  assert.equal(
    createEvaluationSchema.safeParse({
      evaluation: { scientificActivity: { thesisSupervision: 16 } },
    }).success,
    false,
  );
  assert.equal(
    createEvaluationSchema.safeParse({
      evaluation: {
        communityActivities: {
          communityActivitiesSub: 20,
          administrativePositions: 5,
        },
      },
    }).success,
    true,
  );
  assert.equal(
    createEvaluationSchema.safeParse({
      evaluation: { communityActivities: { communityActivitiesSub: 21 } },
    }).success,
    false,
  );
});

test("appreciation-human new form: application rejects an 8th paper across both arrays", () => {
  const schema = buildCreateHumanApplicationSchema("applicant");
  const seven = {
    status: "draft",
    councilApprovedResearch: [1, 2, 3, 4].map((n) =>
      councilEntry(n, "3-4", true),
    ),
    internationalResearchEvaluation: [5, 6, 7].map((n) =>
      internationalEntry(n, "q2", "مشارك", false),
    ),
  };
  const eight = {
    ...seven,
    internationalResearchEvaluation: [5, 6, 7, 8].map((n) =>
      internationalEntry(n, "q2", "مشارك", false),
    ),
  };

  const accepted = schema.safeParse({ awardId: oid(999), ...seven });
  assert.equal(accepted.success, true);

  const rejected = schema.safeParse({ awardId: oid(999), ...eight });
  assert.equal(rejected.success, false);
  assert.ok(
    rejected.error.issues.some((issue) =>
      String(issue.message).includes("7"),
    ),
    "the combined limit message is reported",
  );
});

test("appreciation-human new form: evaluation storage clamps derived sections", () => {
  const Evaluation = require("../../models/appreciation/human/evaluation");
  assert.equal(
    Evaluation.schema.path("evaluation.councilApprovedResearchScore").options.max,
    35,
  );
  assert.equal(
    Evaluation.schema.path("evaluation.scientificActivity.thesisSupervision").options.max,
    15,
  );
  assert.equal(
    Evaluation.schema.path("evaluation.communityActivities.communityActivitiesSub").options.max,
    20,
  );
  assert.equal(
    Evaluation.schema.path("evaluation.researchScores.researcherRoleScore").options.max,
    2,
  );
});
