process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

// نموذج التشجيعية الإنسانية الجديد: أ = 60 (مجلس 25 + دولي 35) + ب = 40 (النشاط العلمي والمجتمعي).
const assert = require("node:assert/strict");
const { test } = require("node:test");

const config = require("../../utils/encouraging/human/scoring");
const { normalizeEvaluation } = config;
const { createEvaluationSchema } = require("../../validators/encouraging/humanEvaluationValidators");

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

test("encouraging-human new form: over-cap scalars are rejected at save", () => {
  const overCouncil = createEvaluationSchema.safeParse({
    evaluation: { councilApprovedResearchScore: 26 },
  });
  assert.equal(overCouncil.success, false, "council 26 rejected");

  const overInternational = createEvaluationSchema.safeParse({
    evaluation: { internationalResearchScore: 36 },
  });
  assert.equal(overInternational.success, false, "international 36 rejected");

  const inside = createEvaluationSchema.safeParse({
    evaluation: { councilApprovedResearchScore: 25, internationalResearchScore: 35 },
  });
  assert.equal(inside.success, true, "values inside the limit are accepted as entered");
});

test("encouraging-human new form: row score 8 and 6 papers are rejected, role 0.25 is accepted", () => {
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
  assert.equal(councilRow6.success, false, "council researchScore 6 rejected (max 5)");

  const role025 = createEvaluationSchema.safeParse({
    evaluation: {
      researchScores: [{ researchId: rid(1), researchScore: 5, researcherRoleScore: 0.25 }],
    },
  });
  assert.equal(role025.success, true, "role 0.25 is inside the limit and is stored as entered");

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

test("encouraging-human new form: a section over its cap is rejected, a valid 100 is accepted", () => {
  const valid100 = createEvaluationSchema.safeParse({
    evaluation: {
      councilApprovedResearchScore: 25,
      internationalResearchScore: 35,
      scientificActivity: fullActivity(),
    },
  });
  assert.equal(valid100.success, true, "valid 100 accepted");

  const overSection = createEvaluationSchema.safeParse({
    evaluation: {
      councilApprovedResearchScore: 25,
      internationalResearchScore: 35,
      scientificActivity: { ...fullActivity(), awardsGrantsPatents: 6 },
    },
  });
  assert.equal(overSection.success, false, "an item above its maximum is rejected, not capped");
});

test("encouraging-human new form: rows inside the caps sum as the paper says, over-cap is rejected", () => {
  const application = {
    councilApprovedResearch: [1, 2, 3, 4, 5].map((n) => ({ _id: rid(n) })),
    internationalResearchEvaluation: [6, 7, 8, 9, 10].map((n) => ({ _id: rid(n) })),
  };
  const { createEvaluationSchema } = require("../../validators/encouraging/humanEvaluationValidators");
  const inside = createEvaluationSchema.safeParse({
    evaluation: {
      councilApproved: [1, 2, 3, 4, 5].map((n) => ({ researchId: rid(n), researchScore: 5 })),
      researchScores: [6, 7, 8, 9, 10].map((n) => ({
        researchId: rid(n),
        researchScore: 5,
        researcherRoleScore: 2,
      })),
      scientificActivity: fullActivity(),
    },
  });
  assert.equal(inside.success, true, "كل الصفوف داخل الحد تُقبل");
  const ev = normalizeEvaluation(inside.data.evaluation, application, config);
  assert.equal(ev.councilApprovedResearchScore, 25);
  assert.equal(ev.internationalResearchScore, 35);
  assert.equal(ev.scientificActivity.total, 40);
  assert.equal(ev.finalScore, 100);

  const over = createEvaluationSchema.safeParse({
    evaluation: {
      researchScores: [6, 7, 8, 9, 10].map((n) => ({
        researchId: rid(n),
        researchScore: 7,
        researcherRoleScore: 2,
      })),
    },
  });
  assert.equal(over.success, false, "مجموع يتجاوز حد البند يُرفض ولا يُقصّ");
});

