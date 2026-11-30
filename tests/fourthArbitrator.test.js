process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

/**
 * المحكم الرابع: الأهلية، منع التفعيل المبكر، الذرّية، وحارس التقييم.
 */

const assert = require("node:assert/strict");
const { test } = require("node:test");

const {
  evaluateFourthArbitrator,
  activateFourthArbitrator,
  filterCountedEvaluations,
} = require("../services/fourthArbitratorService");
const { makeFourthArbitratorEvaluationGate } = require("../middleware/fourthArbitratorGate");
const { FOURTH_ARBITRATOR_STATUS } = require("../config/arbitration");

const APP_ID = "507f1f77bcf86cd799439011";
const JUDGES = ["507f1f77bcf86cd799439021", "507f1f77bcf86cd799439022", "507f1f77bcf86cd799439023"];
const FOURTH = "507f1f77bcf86cd799439024";

const progress = (judgeId, status, slot = "primary") => ({
  judgeId,
  status,
  slot,
  startedAt: null,
  finishedAt: null,
});

const makeApplication = (overrides = {}) => ({
  _id: APP_ID,
  awardId: null,
  status: "under_review",
  judgmentIds: [...JUDGES],
  judgeProgress: JUDGES.map((id) => progress(id, "finished")),
  fourthArbitrator: { judgeId: null, status: FOURTH_ARBITRATOR_STATUS.DISABLED },
  ...overrides,
});

const evaluationModel = (rows) => ({
  find: () => ({ select: () => ({ lean: async () => rows }) }),
});

const completeRows = (ids = JUDGES) =>
  ids.map((judgmentId) => ({
    judgmentId,
    statusOfJudgment: "مقبول",
    lockedByJudgeAt: new Date(),
    evaluation: { finalScore: 70 },
  }));

test("fourth arbitrator: unavailable while none of the three has finished", async () => {
  const application = makeApplication({
    judgeProgress: JUDGES.map((id) => progress(id, "not_started")),
  });
  const result = await evaluateFourthArbitrator(application, {
    Evaluation: evaluationModel([]),
  });
  assert.equal(result.allowed, false);
  assert.equal(result.eligible, false);
  assert.ok(result.reasons.includes("PRIMARY_JUDGES_NOT_FINISHED"));
});

test("fourth arbitrator: unavailable when only one or two have finished", async () => {
  for (const finishedCount of [1, 2]) {
    const application = makeApplication({
      judgeProgress: JUDGES.map((id, index) =>
        progress(id, index < finishedCount ? "finished" : "started"),
      ),
    });
    const result = await evaluateFourthArbitrator(application, {
      Evaluation: evaluationModel(completeRows(JUDGES.slice(0, finishedCount))),
    });
    assert.equal(result.allowed, false, `${finishedCount} finished must not allow`);
    assert.ok(result.reasons.includes("PRIMARY_JUDGES_NOT_FINISHED"));
  }
});

test("fourth arbitrator: a judge who saved without finishing blocks activation", async () => {
  const application = makeApplication({
    judgeProgress: [
      progress(JUDGES[0], "finished"),
      progress(JUDGES[1], "finished"),
      progress(JUDGES[2], "started"),
    ],
  });
  const result = await evaluateFourthArbitrator(application, {
    Evaluation: evaluationModel(completeRows([JUDGES[0], JUDGES[1]])),
  });
  assert.equal(result.allowed, false);
  assert.ok(result.reasons.includes("PRIMARY_JUDGES_NOT_FINISHED"));
});

test("fourth arbitrator: complete evaluation is required (saved but not locked blocks)", async () => {
  const rows = completeRows();
  rows[1].lockedByJudgeAt = null; // حفظ دون إرسال نهائي
  const result = await evaluateFourthArbitrator(makeApplication(), {
    Evaluation: evaluationModel(rows),
  });
  assert.equal(result.allowed, false);
  assert.ok(result.reasons.includes("PRIMARY_EVALUATIONS_INCOMPLETE"));
});

test("fourth arbitrator: rejected evaluation is not a completed judgment", async () => {
  const rows = completeRows();
  rows[2].statusOfJudgment = "مرفوض";
  const result = await evaluateFourthArbitrator(makeApplication(), {
    Evaluation: evaluationModel(rows),
  });
  assert.equal(result.allowed, false);
  assert.ok(result.reasons.includes("PRIMARY_EVALUATIONS_INCOMPLETE"));
});

test("fourth arbitrator: all three finished with complete evaluations ⇒ eligible", async () => {
  const result = await evaluateFourthArbitrator(makeApplication(), {
    Evaluation: evaluationModel(completeRows()),
  });
  assert.equal(result.eligible, true);
  assert.equal(result.allowed, true);
  assert.deepEqual(result.reasons, []);
  assert.deepEqual(result.finishedJudgeIds, JUDGES);
});

test("fourth arbitrator: an open award blocks activation", async () => {
  const application = makeApplication({ awardId: "507f1f77bcf86cd799439099" });
  const AwardModel = { findById: () => ({ select: () => ({ lean: async () => ({ status: "open" }) }) }) };
  const result = await evaluateFourthArbitrator(application, {
    Evaluation: evaluationModel(completeRows()),
    AwardModel,
  });
  assert.equal(result.allowed, false);
  assert.ok(result.reasons.includes("AWARD_STILL_OPEN"));
});

test("fourth arbitrator: a draft application can never activate the fourth", async () => {
  const result = await evaluateFourthArbitrator(makeApplication({ status: "draft" }), {
    Evaluation: evaluationModel(completeRows()),
  });
  assert.equal(result.allowed, false);
  assert.ok(result.reasons.includes("APPLICATION_IS_DRAFT"));
});

test("fourth arbitrator: already active ⇒ second activation is refused but eligibility stays", async () => {
  const application = makeApplication({
    fourthArbitrator: { judgeId: FOURTH, status: FOURTH_ARBITRATOR_STATUS.ACTIVE },
    judgeProgress: [
      ...JUDGES.map((id) => progress(id, "finished")),
      progress(FOURTH, "started", "fourth"),
    ],
  });
  const result = await evaluateFourthArbitrator(application, {
    Evaluation: evaluationModel(completeRows()),
  });
  assert.equal(result.eligible, true);
  assert.equal(result.allowed, false);
  assert.ok(result.reasons.includes("FOURTH_ALREADY_ACTIVE"));
});

test("fourth arbitrator: replacement re-evaluates only the active primaries", async () => {
  const replacement = "507f1f77bcf86cd799439025";
  const application = makeApplication({
    judgmentIds: [JUDGES[0], JUDGES[1], replacement],
    judgeProgress: [
      progress(JUDGES[0], "finished"),
      progress(JUDGES[1], "finished"),
      progress(replacement, "not_started"),
    ],
  });
  const before = await evaluateFourthArbitrator(application, {
    Evaluation: evaluationModel(completeRows([JUDGES[0], JUDGES[1]])),
  });
  assert.equal(before.allowed, false, "the replacement has not finished yet");

  application.judgeProgress[2].status = "finished";
  const after = await evaluateFourthArbitrator(application, {
    Evaluation: evaluationModel(completeRows([JUDGES[0], JUDGES[1], replacement])),
  });
  assert.equal(after.allowed, true);
  assert.ok(!after.primaryJudgeIds.includes(JUDGES[2]), "the replaced judge is not counted");
});

test("fourth arbitrator: activation uses a conditional atomic update", async () => {
  let captured = null;
  let calls = 0;
  const Application = {
    findOneAndUpdate: async (filter, update, options) => {
      captured = { filter, update, options };
      calls += 1;
      return calls === 1 ? { _id: APP_ID, fourthArbitrator: { judgeId: FOURTH } } : null;
    },
  };
  const first = await activateFourthArbitrator(Application, {
    applicationId: APP_ID,
    judgeId: FOURTH,
    actorId: "admin-1",
  });
  assert.ok(first, "first activation succeeds");
  assert.equal(captured.filter.fourthArbitratorEligible, true);
  assert.equal(captured.filter["fourthArbitrator.status"].$ne, "active");
  assert.equal(captured.update.$set["fourthArbitrator.judgeId"], FOURTH);
  assert.equal(captured.options.new, true);

  const second = await activateFourthArbitrator(Application, {
    applicationId: APP_ID,
    judgeId: FOURTH,
    actorId: "admin-1",
  });
  assert.equal(second, null, "concurrent second activation is refused");
});

test("fourth arbitrator: the average includes the fourth unless the policy disables it", () => {
  const application = makeApplication({
    fourthArbitrator: { judgeId: FOURTH, status: FOURTH_ARBITRATOR_STATUS.ACTIVE },
  });
  const evaluations = [
    { judgmentId: JUDGES[0] },
    { judgmentId: JUDGES[1] },
    { judgmentId: JUDGES[2] },
    { judgmentId: FOURTH },
  ];
  // الافتراضي: لا تغيير في المعادلة الحالية
  assert.equal(filterCountedEvaluations(evaluations, application).length, 4);
});

test("fourth arbitrator gate: the fourth cannot evaluate before activation", async () => {
  const cases = [
    { status: FOURTH_ARBITRATOR_STATUS.PENDING, expected: 403 },
    { status: FOURTH_ARBITRATOR_STATUS.DISABLED, expected: 403 },
    { status: FOURTH_ARBITRATOR_STATUS.ACTIVE, expected: null },
  ];
  for (const testCase of cases) {
    const application = makeApplication({
      fourthArbitrator: { judgeId: FOURTH, status: testCase.status },
    });
    const Application = {
      findById: () => ({ select: () => ({ lean: async () => application }) }),
    };
    const gate = makeFourthArbitratorEvaluationGate(Application);
    const res = {
      statusCode: 200,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        return payload;
      },
    };
    let nextCalled = false;
    await gate({ user: { _id: FOURTH, role: "judge" }, params: { id: APP_ID } }, res, () => {
      nextCalled = true;
    });
    if (testCase.expected) {
      assert.equal(res.statusCode, 403, `status ${testCase.status}`);
      assert.equal(res.body.code, "FOURTH_ARBITRATOR_NOT_ACTIVE");
      assert.equal(nextCalled, false);
    } else {
      assert.equal(nextCalled, true, "active fourth judge passes");
    }
  }
});

test("fourth arbitrator: all six application models carry safe defaults", () => {
  const { MODULES } = require("../services/awardRegistry");
  for (const entry of MODULES) {
    const model = entry.Application;
    assert.ok(model.schema.path("fourthArbitratorEligible"), `${entry.key}: eligible flag`);
    assert.ok(model.schema.path("judgeProgress.slot"), `${entry.key}: slot`);
    const doc = new model({});
    assert.equal(doc.fourthArbitrator.status, FOURTH_ARBITRATOR_STATUS.DISABLED);
    assert.equal(doc.fourthArbitrator.judgeId, null);
    assert.equal(doc.fourthArbitratorEligible, false);
  }
});

test("fourth arbitrator: the fourth is never counted among the three primaries", async () => {
  const application = makeApplication({
    judgmentIds: [...JUDGES, FOURTH],
    judgeProgress: [
      ...JUDGES.map((id) => progress(id, "finished")),
      progress(FOURTH, "finished", "fourth"),
    ],
    fourthArbitrator: { judgeId: FOURTH, status: FOURTH_ARBITRATOR_STATUS.ACTIVE },
  });
  const result = await evaluateFourthArbitrator(application, {
    Evaluation: evaluationModel(completeRows([...JUDGES, FOURTH])),
  });
  assert.deepEqual(result.primaryJudgeIds, JUDGES);
  assert.equal(result.eligible, true, "replacing nothing keeps the primaries complete");
  assert.equal(result.allowed, false, "it is already active, so it is not activated again");
});

test("fourth arbitrator: activation status is never rolled back by re-evaluation", async () => {
  // بعد التفعيل لا تعيد الدالة اقتراح القفل، ولا تغيّر حالة الرابع
  const application = makeApplication({
    fourthArbitrator: { judgeId: FOURTH, status: FOURTH_ARBITRATOR_STATUS.ACTIVE },
  });
  const before = JSON.stringify(application.fourthArbitrator);
  await evaluateFourthArbitrator(application, { Evaluation: evaluationModel(completeRows()) });
  assert.equal(JSON.stringify(application.fourthArbitrator), before);
});

test("fourth arbitrator: all six evaluation summaries expose the fourth distinctly", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const files = [
    "appreciation/general",
    "appreciation/human",
    "encouraging/general",
    "encouraging/human",
    "superiority/general",
    "superiority/human",
  ];
  for (const sector of files) {
    const file = path.join(__dirname, "..", "controller", sector, "evaluationFactory.js");
    const code = fs.readFileSync(file, "utf8");
    assert.match(code, /fourthArbitrator: application\?\.fourthArbitrator/, `${sector}: summary`);
    assert.match(code, /countedInAverage: counted\.some/, `${sector}: counted flag`);
  }
});

test("participation model: one participation per application via unique index", () => {
  const Participation = require("../models/global/ApplicationParticipation");
  const indexes = Participation.schema.indexes();
  const unique = indexes.find(([fields]) => fields.applicationId === 1);
  assert.ok(unique, "applicationId index exists");
  assert.equal(unique[1].unique, true);
});
