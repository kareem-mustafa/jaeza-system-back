process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

// نموذج التشجيعية الإنسانية الجديد: أ = 60 (مجلس 25 + دولي 35) + ب = 40 (النشاط العلمي والمجتمعي).
const assert = require("node:assert/strict");
const { test } = require("node:test");

const config = require("../../utils/encouraging/human/scoring");
const { normalizeEvaluation } = config;
const { createEvaluationSchema } = require("../../validators/encouraging/humanEvaluationValidators");
const { planEvaluation } = require("../../scripts/migrate-encouraging-human-evaluation");

const rid = (n) => `507f1f77bcf86cd7994390${String(n).padStart(2, "0")}`;

const fullActivity = () =>
  Object.fromEntries(config.activityItems.map((item) => [item.key, item.max]));

test("encouraging-human new form: caps 25/35 and no section B", () => {
  assert.deepEqual(config.limits.publishing, { total: 60, council: 25, international: 35 });
  assert.equal(config.limits.researchEvaluation, undefined);
  assert.equal(config.limits.councilResearchScoreMax, 5);
  assert.equal(config.limits.internationalResearchScoreMax, 7);
  assert.deepEqual(config.limits.rolePoints, { sole: 2, corresponding: 1, coAuthor: 0.5 });
  assert.equal(config.limits.councilPapersMax, 5);
  assert.equal(config.limits.internationalPapersMax, 5);
  assert.equal(
    config.activityItems.reduce((sum, item) => sum + item.max, 0),
    40,
  );
});

test("encouraging-human new form: validator rejects over-cap scalars", () => {
  const overCouncil = createEvaluationSchema.safeParse({
    evaluation: { councilApprovedResearchScore: 26 },
  });
  assert.equal(overCouncil.success, false, "council 26 rejected");

  const overInternational = createEvaluationSchema.safeParse({
    evaluation: { internationalResearchScore: 36 },
  });
  assert.equal(overInternational.success, false, "international 36 rejected");
});

test("encouraging-human new form: validator rejects row score 8, role 0.25, and 6 papers", () => {
  const row8 = createEvaluationSchema.safeParse({
    evaluation: {
      researchScores: [{ researchId: rid(1), researchScore: 8, researcherRoleScore: 2 }],
    },
  });
  assert.equal(row8.success, false, "international researchScore 8 rejected");

  const councilRow6 = createEvaluationSchema.safeParse({
    evaluation: {
      councilApproved: [{ researchId: rid(1), researchScore: 6 }],
    },
  });
  assert.equal(councilRow6.success, false, "council researchScore 6 rejected (official max 5)");

  const role025 = createEvaluationSchema.safeParse({
    evaluation: {
      researchScores: [{ researchId: rid(1), researchScore: 5, researcherRoleScore: 0.25 }],
    },
  });
  assert.equal(role025.success, false, "researcherRoleScore 0.25 rejected");

  const sixPapers = createEvaluationSchema.safeParse({
    evaluation: {
      councilApproved: [1, 2, 3, 4, 5, 6].map((n) => ({
        researchId: rid(n),
        researchScore: 3,
      })),
    },
  });
  assert.equal(sixPapers.success, false, "6 council papers rejected");
});

test("encouraging-human new form: total 101 rejected, valid 100 accepted", () => {
  // 25 + 35 + 40 = 100 بالضبط مقبول
  const valid100 = createEvaluationSchema.safeParse({
    evaluation: {
      councilApprovedResearchScore: 25,
      internationalResearchScore: 35,
      scientificActivity: fullActivity(),
    },
  });
  assert.equal(valid100.success, true, "valid 100 accepted");

  // بند نشاط فوق سقفه يجعل المجموع 101 → يُرفض (سقف البند + رفض المجموع الزائد)
  const total101 = createEvaluationSchema.safeParse({
    evaluation: {
      councilApprovedResearchScore: 25,
      internationalResearchScore: 35,
      scientificActivity: { ...fullActivity(), awardsGrantsPatents: 6 },
    },
  });
  assert.equal(total101.success, false, "total 101 rejected");
});

test("encouraging-human new form: totals derive from rows with caps and hand-check values", () => {
  const application = {
    councilApprovedResearch: [1, 2, 3, 4, 5].map((n) => ({ _id: rid(n) })),
    internationalResearchEvaluation: [6, 7, 8, 9, 10].map((n) => ({ _id: rid(n) })),
  };
  const ev = normalizeEvaluation(
    {
      councilApproved: [1, 2, 3, 4, 5].map((n) => ({ researchId: rid(n), researchScore: 5 })),
      researchScores: [6, 7, 8, 9, 10].map((n) => ({
        researchId: rid(n),
        researchScore: 7,
        researcherRoleScore: 2,
      })),
      scientificActivity: fullActivity(),
    },
    application,
    config,
  );
  // مجلس: 5×5 = 25، دولي: 5×7 + 5×2 = 45 ← سقف 35، نشاط 40، إجمالي 100
  assert.equal(ev.councilApprovedResearchScore, 25);
  assert.equal(ev.internationalResearchScore, 35);
  assert.equal(ev.scientificActivity.total, 40);
  assert.equal(ev.finalScore, 100);

  const edge = normalizeEvaluation(
    {
      councilApproved: [5, 5, 5, 5].map((score, i) => ({
        researchId: rid(i + 1),
        researchScore: score,
      })),
      researchScores: [7, 7, 7, 7].map((score, i) => ({
        researchId: rid(i + 6),
        researchScore: score,
        researcherRoleScore: [2, 2, 1, 0.5][i],
      })),
      scientificActivity: fullActivity(),
    },
    application,
    config,
  );
  // مجلس 20 + دولي (28 + 5.5 = 33.5) + نشاط 40 = 93.5
  assert.equal(edge.councilApprovedResearchScore, 20);
  assert.equal(edge.internationalResearchScore, 33.5);
  assert.equal(edge.finalScore, 93.5);
});

test("encouraging-human migration plan: legacy split and caps", () => {
  const plan = planEvaluation({
    councilApprovedResearchScore: 40,
    internationalResearchEvaluationScore: { researchTypeScore: 10, researchRoleScore: 4, total: 14 },
    councilApproved: [1, 2, 3, 4, 5].map((n) => ({ researchId: rid(n), researchScore: 5 })),
    researchScores: [6, 7, 8, 9, 10].map((n) => ({
      researchId: rid(n),
      researchScore: 6,
      researcherRoleScore: 2,
    })),
    scientificActivity: { ...fullActivity(), total: 40 },
    finalScore: 54,
  });
  assert.equal(plan.councilScore, 25);
  assert.equal(plan.internationalScore, 35);
  assert.equal(plan.finalScore, 100);
  assert.equal(plan.hasLegacySection, true);
});
