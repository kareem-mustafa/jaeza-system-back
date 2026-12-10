process.env.JWT_SECRET ||= "test-secret";

// هجرة المحكم الرابع: إزالة الحقل القديم + تعبئة السجل من تقييم محفوظ فقط.
const { test } = require("node:test");
const assert = require("node:assert/strict");

const { planDocument } = require("../scripts/migrateFourthArbitrator");

const judgeA = "507f1f77bcf86cd799439011";
const judgeB = "507f191e810c19729de860ea";

test("migration drops fourthArbitrator and fills the record from a saved evaluation", () => {
  const doc = {
    _id: "x",
    fourthArbitrator: judgeA,
    replacedJudges: [{ judge: judgeA, slot: "fourth" }],
  };
  const evaluations = [{ judgeId: judgeA, evaluation: { scores: { a: 4 } }, finalScore: 71 }];

  const plan = planDocument(doc, evaluations);
  assert.equal(plan.unsetLegacy, true);
  assert.equal(plan.filled, 1);
  assert.deepEqual(plan.replacedJudges[0].evaluation, { scores: { a: 4 } });
  assert.equal(plan.replacedJudges[0].finalScore, 71);
  assert.equal(plan.replacedJudges[0].statusOfJudgment, "مستبدل");
});

test("migration does not guess when no evaluation is saved", () => {
  const doc = {
    _id: "x",
    fourthArbitrator: judgeB,
    replacedJudges: [{ judge: judgeB, slot: "fourth" }],
  };
  const plan = planDocument(doc, []);
  assert.equal(plan.unsetLegacy, true);
  assert.equal(plan.filled, 0);
  assert.deepEqual(plan.replacedJudges, [{ judge: judgeB, slot: "fourth" }]);
});

test("migration is a no-op after it ran", () => {
  const doc = { _id: "x", replacedJudges: [{ judge: judgeA, evaluation: { ok: true }, finalScore: 71 }] };
  assert.equal(planDocument(doc, []), null);
});

test("migration overrides a null evaluation only with real data", () => {
  const doc = { _id: "x", replacedJudges: [{ judge: judgeA, evaluation: null }] };
  const plan = planDocument(doc, [{ judgeId: judgeA, evaluation: { q: 1 }, finalScore: 55 }]);
  assert.equal(plan.filled, 1);
  assert.equal(plan.replacedJudges[0].finalScore, 55);
  assert.deepEqual(plan.replacedJudges[0].evaluation, { q: 1 });
});
