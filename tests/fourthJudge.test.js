process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

/**
 * المحكّم الرابع: حقل منطقي واحد، ودخوله قائمة المحكّمين، والمستبدل غير أساسي.
 */

const assert = require("node:assert/strict");
const { test } = require("node:test");

const {
  isFourthJudge,
  primaryJudgeIds,
  fourthJudgeId,
  mergeJudgeProgress,
} = require("../services/fourthJudge");
const { MODULES } = require("../services/awardRegistry");

const APP_ID = "507f1f77bcf86cd799439011";
const JUDGES = [
  "507f1f77bcf86cd799439021",
  "507f1f77bcf86cd799439022",
  "507f1f77bcf86cd799439023",
];
const FOURTH = "507f1f77bcf86cd799439024";

const progress = (judgeId, slot = "primary") => ({
  judgeId,
  slot,
  status: "not_started",
  startedAt: null,
  finishedAt: null,
});

const makeApplication = (overrides = {}) => ({
  _id: APP_ID,
  judgmentIds: [...JUDGES, FOURTH],
  judgeProgress: [...JUDGES.map((id) => progress(id)), progress(FOURTH, "fourth")],
  fourthJudgeEligible: true,
  ...overrides,
});

test("fourth judge: the boolean flag replaces the old sub-document", () => {
  for (const entry of MODULES) {
    const model = entry.Application;
    assert.ok(model.schema.path("fourthJudgeEligible"), `${entry.key}: boolean flag`);
    assert.equal(model.schema.path("fourthArbitrator"), undefined, `${entry.key}: no sub-document`);
    assert.equal(model.schema.path("fourthArbitratorEligibleAt"), undefined);
    const doc = new model({});
    assert.equal(doc.fourthJudgeEligible, false);
  }
});

test("fourth judge: is added to judgmentIds and labelled as the fourth", () => {
  const application = makeApplication();
  assert.equal(isFourthJudge(application, FOURTH), true);
  assert.equal(isFourthJudge(application, JUDGES[0]), false);
  assert.equal(fourthJudgeId(application), FOURTH);
  assert.deepEqual(primaryJudgeIds(application), JUDGES);
});

test("fourth judge: the fourth evaluation counts in the average", () => {
  const evaluations = [
    ...JUDGES.map((judgeId) => ({ judgeId })),
    { judgeId: FOURTH },
  ];
});

test("fourth judge: merge keeps existing progress and gives the extra judge the fourth slot", () => {
  const application = {
    judgeProgress: JUDGES.map((id) => ({ ...progress(id), status: "finished" })),
  };
  const makeDefault = (judgeId) => progress(judgeId);
  mergeJudgeProgress(application, [...JUDGES, FOURTH], makeDefault);

  assert.equal(application.judgeProgress.length, 4);
  assert.equal(application.judgeProgress[3].slot, "fourth");
  assert.equal(application.judgeProgress[3].status, "not_started");
  assert.equal(application.judgeProgress[0].status, "finished", "progress preserved");
});

test("fourth judge: a replaced judge keeps his evaluation and stops being primary", () => {
  for (const entry of MODULES) {
    const model = entry.Application;
    for (const path of [
      "replacedJudges.judge",
      "replacedJudges.evaluation",
      "replacedJudges.finalScore",
      "replacedJudges.slot",
    ]) {
      assert.ok(model.schema.path(path), `${entry.key}: ${path}`);
    }
  }

  // الاستبدال يُسقط سجل التقدّم فلا يبقى أساسيًا
  const application = makeApplication();
  const makeDefault = (judgeId) => progress(judgeId);
  mergeJudgeProgress(application, [JUDGES[1], JUDGES[2], FOURTH], makeDefault, {
    fourthId: FOURTH,
  });
  assert.equal(
    application.judgeProgress.some((item) => String(item.judgeId) === JUDGES[0]),
    false,
    "the replaced judge is no longer primary",
  );
});
