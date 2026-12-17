process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

/**
 * الجزء 2: فاليديشن التقييم (مسودة مقابل نهائي).
 * parameterized على الجوائز الستة (+ النشر العلمي ليس له تقييم/درجات).
 *
 * ملحوظة مهمة: الـ API الحالي لا يحتوي على أي حقل/Endpoint يفرّق بين
 * «مسودة» و«نهائي» في التقييم. الاختبارات أدناه تفترض أن الإرسال النهائي
 * يتم بعلامة isFinal: true في جسم الطلب، وأن المسودة isFinal: false/غير موجودة.
 * (هذا الافتراض موثّق في التقرير كانحراف/نقص في الـ API).
 */

const assert = require("node:assert/strict");
const { test } = require("node:test");

const {
  AWARDS,
  SCIENTIFIC,
  IDS,
  USERS,
  loadAward,
  makeId,
  makeApplicationModelStub,
  makeEvaluationModelStub,
  makeReqRes,
  callHandler,
  withAttachmentStub,
  buildCompleteFieldScores,
  buildOverMaxFieldScore,
} = require("./helpers/awardsHarness");

const validate = (award, evaluation, isFinal) =>
  award.createEvaluationSchema.safeParse({ evaluation, isFinal });

const issueText = (result) =>
  result.success
    ? ""
    : (result.error && result.error.issues
        ? result.error.issues.map((i) => i.message).join(" | ")
        : String(result.error));

const makeSingleJudgeFixture = () => {
  const app = {
    _id: IDS.app,
    awardId: IDS.award,
    applicantId: IDS.applicant,
    status: "pending",
    judgmentIds: [IDS.judge1],
    judgeProgress: [],
    internationalResearchEvaluation: [],
    councilApprovedResearch: [],
    scientificInternationalResearch: [],
    scientificActivity: {},
    finalAvgScore: null,
  };
  return { app, evaluations: [] };
};

for (const meta of AWARDS) {
  const award = loadAward(meta);
  const hints = award.hints;

  test(`${meta.key} | 1. save empty draft: accepted`, () => {
    const result = validate(award, {}, false);
    assert.equal(result.success, true, `empty draft must pass: ${issueText(result)}`);
  });

  test(`${meta.key} | 2. save draft with score above max: rejected with clear message`, () => {
    const over = buildOverMaxFieldScore(hints);
    const result = validate(award, { fieldScores: [over.row] }, false);
    assert.equal(
      result.success,
      false,
      `score above max (${over.max}) must be rejected; got success with score ${over.row.score}`,
    );
    const text = issueText(result);
    assert.match(
      text,
      /الحد الأقصى|max|تتجاوز/i,
      `rejection message must mention the max limit; got: ${text}`,
    );
  });

  test(`${meta.key} | 3. submit final with empty evaluation: rejected`, () => {
    const result = validate(award, {}, true);
    assert.equal(
      result.success,
      false,
      "final submission with empty evaluation must be rejected (otherwise finalScore=0)",
    );
  });

  test(`${meta.key} | 4. submit final with missing fields: rejected`, () => {
    const complete = buildCompleteFieldScores(hints);
    // صف واحد فقط من كل البنود والحقول → حقول ناقصة كثيرة
    const incomplete = { fieldScores: [complete.rows[0]] };
    const result = validate(award, incomplete, true);
    assert.equal(
      result.success,
      false,
      "final submission with incomplete scores must be rejected",
    );
  });

  test(`${meta.key} | 5. submit complete final: accepted and finalAvgScore computed correctly`, async () => {
    const complete = buildCompleteFieldScores(hints);
    const validation = validate(
      award,
      { fieldScores: complete.rows },
      true,
    );
    assert.equal(
      validation.success,
      true,
      `complete final payload must pass validation: ${issueText(validation)}`,
    );

    const normalized = award.scoring.normalizeEvaluation(
      { fieldScores: complete.rows },
      {},
      award.scoring,
    );
    assert.equal(
      normalized.finalScore,
      complete.expectedFinal,
      "server-computed finalScore matches sum of submitted field scores",
    );

    const { app, evaluations } = makeSingleJudgeFixture();
    const Evaluation = makeEvaluationModelStub(evaluations);
    const Application = makeApplicationModelStub([app]);
    const evalCtrl = award.evalFactory.createEvaluationController({
      Application,
      Evaluation,
      normalizeEvaluation: (payload, application) =>
        award.scoring.normalizeEvaluation(payload, application, award.scoring),
      limits: award.scoring.limits,
      judgmentPendingStatus: "قيد المراجعة",
      loggerModule: "test",
    });

    const res = await callHandler(evalCtrl.createEvaluation, {
      user: USERS.judge1,
      params: { id: IDS.app },
      body: { evaluation: { fieldScores: complete.rows }, isFinal: true },
    });

    assert.equal(res.status, 201, "final submission accepted");
    assert.equal(res.body.success, true, "success true");
    const stored = evaluations[0];
    assert.ok(stored, "evaluation stored");
    assert.equal(stored.evaluation.finalScore, complete.expectedFinal, "stored finalScore correct");
    assert.equal(
      app.finalAvgScore,
      complete.expectedFinal,
      "application finalAvgScore computed from the single judge's finalScore",
    );
  });

  test(`${meta.key} | 6. spoofed finalAvgScore/sectionTotals ignored: server recomputes`, async () => {
    const complete = buildCompleteFieldScores(hints);
    const { app, evaluations } = makeSingleJudgeFixture();
    const Evaluation = makeEvaluationModelStub(evaluations);
    const Application = makeApplicationModelStub([app]);
    const evalCtrl = award.evalFactory.createEvaluationController({
      Application,
      Evaluation,
      normalizeEvaluation: (payload, application) =>
        award.scoring.normalizeEvaluation(payload, application, award.scoring),
      limits: award.scoring.limits,
      judgmentPendingStatus: "قيد المراجعة",
      loggerModule: "test",
    });

    const spoofedEvaluation = {
      fieldScores: complete.rows,
      finalScore: 100,
      finalAvgScore: 99,
      sectionTotals: { fakeSection: 99 },
    };
    const res = await callHandler(evalCtrl.createEvaluation, {
      user: USERS.judge1,
      params: { id: IDS.app },
      body: {
        evaluation: spoofedEvaluation,
        finalAvgScore: 88,
        sectionTotals: { fake: 88 },
        finalScore: 77,
        isFinal: true,
      },
    });

    assert.equal(res.status, 201, "submission accepted");
    const stored = evaluations[0];
    assert.ok(stored, "evaluation stored");
    assert.equal(
      stored.evaluation.finalScore,
      complete.expectedFinal,
      "finalScore recomputed by server, not taken from client",
    );
    assert.deepEqual(
      stored.evaluation.sectionTotals,
      complete.expectedSections,
      "sectionTotals recomputed by server, fake keys removed",
    );
    assert.equal(hasOwn(stored.evaluation, "finalAvgScore"), false, "evaluation has no client finalAvgScore");
    assert.equal(
      stored.evaluation.finalAvgScore,
      undefined,
      "client finalAvgScore not stored on evaluation",
    );
    assert.equal(
      app.finalAvgScore,
      complete.expectedFinal,
      "application finalAvgScore recomputed, client 88 ignored",
    );
  });
}

const hasOwn = (obj, key) =>
  Boolean(obj) && Object.prototype.hasOwnProperty.call(obj, key);

// النشر العلمي: لا يوجد له تقييم/درجات وبالتالي لا تنطبق حالات فاليديشن التقييم.
test(`${SCIENTIFIC.key} | evaluation validation cases not applicable (no evaluation module)`, () => {
  let hasEvaluationValidators = true;
  try {
    require("../validators/scientificPublishing/evaluationValidators");
  } catch (err) {
    hasEvaluationValidators = false;
  }
  assert.equal(
    hasEvaluationValidators,
    false,
    "scientificPublishing must not silently pretend to have evaluation validators",
  );
});
