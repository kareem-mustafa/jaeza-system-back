process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

/**
 * الجزء 1: سياسة إظهار الدرجات في responses كل الـ endpoints.
 * parameterized على الجوائز الستة + النشر العلمي.
 *
 * القاعدة:
 * - finalAvgScore: ظاهر للجميع بعد finished، ومخفي عن المتقدّم والمحكّم قبل finished،
 *   وظاهر للإدارة دائمًا.
 * - متوسطات البنود: الإدارة دائمًا، والمحكّم والمتقدّم بعد finished فقط.
 * - المحكّم لا يرى درجات/بيانات المحكّمين الآخرين أبدًا.
 * - المتقدّم لا يرى أسماء المحكّمين ولا عددهم أبدًا.
 */

const assert = require("node:assert/strict");
const { test } = require("node:test");

const {
  AWARDS,
  SCIENTIFIC,
  IDS,
  USERS,
  JUDGE_1_SCORE,
  JUDGE_2_SCORE,
  EXPECTED_AVG,
  loadAward,
  collectVisibilityResponses,
  hasValue,
  hasOwn,
  listItemFor,
  clone,
  matchesFilter,
  makeReqRes,
  callHandler,
} = require("./helpers/awardsHarness");

const JUDGE_FIELDS = [
  "judgmentIds",
  "judgmentsBy",
  "judgeProgress",
  "fourthJudge",
  "fourthJudgeEligible",
  "replacedJudges",
  "judges",
  "judgesCount",
];

const assertNoJudgeIdentity = (payload, context, { allowOwnJudge = false } = {}) => {
  const serialized = JSON.stringify(payload ?? {});
  assert.equal(
    serialized.includes(IDS.judge2),
    false,
    `${context}: must not expose judge2 id/name`,
  );
  if (!allowOwnJudge) {
    assert.equal(
      serialized.includes(IDS.judge1),
      false,
      `${context}: must not expose judge1 id/name`,
    );
  }
  for (const field of JUDGE_FIELDS) {
    assert.equal(
      hasOwn(payload, field),
      false,
      `${context}: field ${field} must not be exposed`,
    );
  }
};

const assertNoCountsOrNamesInSummary = (summary, context) => {
  assert.equal(hasOwn(summary, "evaluationsCount"), false, `${context}: evaluationsCount hidden`);
  assert.equal(hasOwn(summary, "countedEvaluations"), false, `${context}: countedEvaluations hidden`);
  assert.equal(hasOwn(summary, "totalEvaluationsCount"), false, `${context}: totalEvaluationsCount hidden`);
  assert.equal(hasOwn(summary, "fourthJudge"), false, `${context}: fourthJudge hidden`);
  assert.equal(hasOwn(summary, "replacedJudges"), false, `${context}: replacedJudges hidden`);
  assert.equal(hasOwn(summary, "judgeFinalScores"), false, `${context}: judgeFinalScores hidden`);
};

for (const meta of AWARDS) {
  const award = loadAward(meta);

  // ── الحالة 1: متقدّم + الطلب مش finished ──
  test(`${meta.key} | applicant + not finished: hidden final score, no averages, no judge identity`, async () => {
    const out = await collectVisibilityResponses(award, "pending");

    const detail = out.applicantDetail.body.data;
    assert.equal(out.applicantDetail.status, 200, "detail status");
    assert.equal(hasValue(detail, "finalAvgScore"), false, "detail: finalAvgScore hidden");
    assertNoJudgeIdentity(detail, "applicant detail pending");

    const listItem = listItemFor(out.applicantList, IDS.app);
    assert.ok(listItem, "applicant list contains application");
    assert.equal(hasValue(listItem, "finalAvgScore"), false, "list: finalAvgScore hidden");
    assertNoJudgeIdentity(listItem, "applicant list pending");

    const summary = out.applicantSummary.body.data;
    assert.equal(out.applicantSummary.status, 200, "summary status");
    assert.equal(hasValue(summary, "finalAvgScore"), false, "summary: finalAvgScore hidden");
    assert.equal(hasOwn(summary, "scoreAverages"), false, "summary: scoreAverages hidden");
    assertNoCountsOrNamesInSummary(summary, "applicant summary pending");
    assert.equal(summary.mine ?? null, null, "summary: applicant has no mine evaluation");
    assert.equal(hasOwn(summary, "evaluations"), false, "summary: no evaluations list");
    assertNoJudgeIdentity(summary, "applicant summary pending");
  });

  // ── الحالة 2: متقدّم + finished ──
  test(`${meta.key} | applicant + finished: final score visible, no individual scores/names`, async () => {
    const out = await collectVisibilityResponses(award, "finished");

    const detail = out.applicantDetail.body.data;
    assert.equal(detail.finalAvgScore, EXPECTED_AVG, "detail: finalAvgScore equals average");
    assertNoJudgeIdentity(detail, "applicant detail finished");
    assert.equal(JSON.stringify(detail).includes(String(JUDGE_1_SCORE)), false, "detail: no own/peer raw judge score sample");
    assert.equal(JSON.stringify(detail).includes(String(JUDGE_2_SCORE)), false, "detail: no judge score 80");

    const listItem = listItemFor(out.applicantList, IDS.app);
    assert.equal(listItem.finalAvgScore, EXPECTED_AVG, "list: finalAvgScore equals average");
    assertNoJudgeIdentity(listItem, "applicant list finished");

    const summary = out.applicantSummary.body.data;
    assert.equal(summary.finalAvgScore, EXPECTED_AVG, "summary: finalAvgScore equals average");
    assert.equal(hasOwn(summary, "evaluations"), false, "summary: no individual evaluations");
    assertNoCountsOrNamesInSummary(summary, "applicant summary finished");
    assertNoJudgeIdentity(summary, "applicant summary finished");
  });

  // ── الحالة 3: محكّم + finished ──
  test(`${meta.key} | judge + finished: same final score as applicant, no peer scores`, async () => {
    const out = await collectVisibilityResponses(award, "finished");
    const applicantSummary = out.applicantSummary.body.data;
    const summary = out.judgeSummary.body.data;

    assert.equal(
      summary.finalAvgScore,
      EXPECTED_AVG,
      "judge summary: finalAvgScore must be the final average, not the judge's own score",
    );
    assert.notEqual(summary.finalAvgScore, JUDGE_1_SCORE, "judge summary: must not return judge's own score");
    assert.equal(
      summary.finalAvgScore,
      applicantSummary.finalAvgScore,
      "judge summary finalAvgScore === applicant summary finalAvgScore",
    );

    assert.equal(hasOwn(summary, "evaluations"), false, "judge summary: no all-evaluations list");
    assertNoCountsOrNamesInSummary(summary, "judge summary finished");
    assertNoJudgeIdentity(summary, "judge summary finished", { allowOwnJudge: true });
    assert.ok(summary.mine, "judge summary: own evaluation returned");
    assert.equal(
      String(summary.mine.judgeId?._id || summary.mine.judgeId),
      IDS.judge1,
      "judge summary: mine belongs to self",
    );

    const detail = out.judgeDetail.body.data;
    assert.equal(detail.finalAvgScore, EXPECTED_AVG, "judge detail: finalAvgScore equals average");
    assert.equal(detail.finalAvgScore, applicantSummary.finalAvgScore, "judge detail finalAvgScore === applicant summary");
    assert.deepEqual(detail.judgmentIds, [IDS.judge1], "judge detail: only self in judgmentIds");
    assert.equal(
      (detail.judgeProgress || []).every((p) => String(p.judgeId) === IDS.judge1),
      true,
      "judge detail: only own progress",
    );
    assert.equal(hasOwn(detail, "replacedJudges"), false, "judge detail: replacedJudges hidden");
    assert.equal(JSON.stringify(detail).includes(IDS.judge2), false, "judge detail: no peer judge id");

    const listItem = listItemFor(out.judgeList, IDS.app);
    assert.ok(listItem, "judge list contains application");
    assert.equal(listItem.finalAvgScore, EXPECTED_AVG, "judge list: finalAvgScore equals average");
    assert.deepEqual(listItem.judgmentIds, [IDS.judge1], "judge list: only self");
    assert.equal(JSON.stringify(listItem).includes(IDS.judge2), false, "judge list: no peer judge id");

    assert.equal(out.judgeMine.body.data.evaluation.evaluation.finalScore, JUDGE_1_SCORE, "judge mine: own score only");
    assert.equal(
      JSON.stringify(out.judgeMine.body.data).includes(IDS.judge2),
      false,
      "judge mine: no peer data",
    );
  });

  // ── الحالة 4: محكّم + مش finished ──
  test(`${meta.key} | judge + not finished: no final score`, async () => {
    const out = await collectVisibilityResponses(award, "pending");

    const summary = out.judgeSummary.body.data;
    assert.equal(hasValue(summary, "finalAvgScore"), false, "judge summary: finalAvgScore hidden");
    assert.equal(hasOwn(summary, "scoreAverages"), false, "judge summary: scoreAverages hidden");
    assertNoCountsOrNamesInSummary(summary, "judge summary pending");
    assertNoJudgeIdentity(summary, "judge summary pending", { allowOwnJudge: true });

    const detail = out.judgeDetail.body.data;
    assert.equal(hasValue(detail, "finalAvgScore"), false, "judge detail: finalAvgScore hidden");
    assert.deepEqual(detail.judgmentIds, [IDS.judge1], "judge detail: only self");

    const listItem = listItemFor(out.judgeList, IDS.app);
    assert.equal(hasValue(listItem, "finalAvgScore"), false, "judge list: finalAvgScore hidden");
  });

  // ── الحالة 5: أدمن (في الحالتين) ──
  for (const status of ["pending", "finished"]) {
    test(`${meta.key} | admin (${status}): sees everything`, async () => {
      const out = await collectVisibilityResponses(award, status);

      const detail = out.adminDetail.body.data;
      assert.equal(detail.finalAvgScore, EXPECTED_AVG, "admin detail: finalAvgScore visible");
      assert.equal(detail.judgmentIds.length, 2, "admin detail: all judges visible");
      assert.equal(detail.judgeProgress.length, 2, "admin detail: all progress visible");

      const listItem = listItemFor(out.adminList, IDS.app);
      assert.ok(listItem, "admin list contains application");
      assert.equal(listItem.finalAvgScore, EXPECTED_AVG, "admin list: finalAvgScore visible");

      const summary = out.adminSummary.body.data;
      assert.equal(summary.finalAvgScore, EXPECTED_AVG, "admin summary: finalAvgScore visible");
      assert.ok(summary.scoreAverages && typeof summary.scoreAverages === "object", "admin summary: scoreAverages visible");
      assert.equal(summary.evaluationsCount, 2, "admin summary: evaluationsCount visible");
      assert.equal(summary.evaluations.length, 2, "admin summary: all evaluations visible");
      assert.equal(
        new Set(summary.evaluations.map((e) => String(e.judgeId?._id || e.judgeId))).size,
        2,
        "admin summary: both judges present",
      );
      assert.ok(Array.isArray(summary.replacedJudges), "admin summary: replacedJudges visible");
      assert.ok(hasOwn(summary, "fourthJudge"), "admin summary: fourthJudge visible");

      const allEvals = out.adminEvaluations.body.data;
      assert.equal(allEvals.evaluations.length, 2, "admin evaluations: all evaluations returned");
      assert.equal(allEvals.summary.finalAvgScore, EXPECTED_AVG, "admin evaluations: summary finalAvgScore");
      assert.equal(allEvals.summary.evaluationsCount, 2, "admin evaluations: summary count");
    });
  }

  // ── الحالة 6: endpoints checklist (وجودها ونجاحها) ──
  test(`${meta.key} | all application/evaluation endpoints respond`, async () => {
    const out = await collectVisibilityResponses(award, "finished");
    for (const [name, response] of Object.entries(out)) {
      assert.equal(response.status, 200, `${name} status 200`);
      assert.equal(response.body.success, true, `${name} success true`);
    }
  });
}

// ─────────────────────────────────────────────────────────────
// النشر العلمي: لا يوجد فيه تقييم/درجات، لكن قواعد إظهار أسماء
// المحكّمين وعددهم للمتقدّم والمحكّمين الآخرين تنطبق على الطلب.
// ─────────────────────────────────────────────────────────────

const SPApplication = require("../models/scientificPublishing/Application");
const Attachment = require("../models/global/Attachment");
const spController = require("../controller/scientificPublishing/application");

const SP_APP_ID = require("./helpers/awardsHarness").makeId();

const runScientificVisibility = async (status) => {
  const originalFindById = SPApplication.findById;
  const originalFind = SPApplication.find;
  const originalCount = SPApplication.countDocuments;
  const originalAttachmentFind = Attachment.find;

  const apps = [
    {
      _id: SP_APP_ID,
      applicantId: IDS.applicant,
      awardId: IDS.award,
      status,
      judgmentIds: [IDS.judge1, IDS.judge2],
      internationalResearchEvaluation: [],
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
  ];

  const asDocument = (raw) => {
    const doc = {
      ...clone(raw),
      toObject: () => clone(raw),
      populated: () => true,
      populate: async () => doc,
    };
    return doc;
  };

  const makeChain = (resolveValue) => {
    const chain = {
      populate() {
        return chain;
      },
      sort() {
        return chain;
      },
      select() {
        return chain;
      },
      lean: async () => clone(resolveValue),
      then: (resolve, reject) => Promise.resolve(resolveValue).then(resolve, reject),
    };
    return chain;
  };

  SPApplication.findById = (id) => {
    const raw = apps.find((a) => String(a._id) === String(id)) || null;
    return makeChain(raw ? asDocument(raw) : null);
  };
  SPApplication.find = (filter = {}) => {
    const rows = apps.filter((a) => matchesFilter(a, filter)).map(clone);
    return makeChain(rows);
  };
  SPApplication.countDocuments = async () => apps.length;
  Attachment.find = () => makeChain([]);

  try {
    const out = {};
    out.applicantDetail = await callHandler(spController.getApplication, {
      user: USERS.applicant,
      params: { id: SP_APP_ID },
    });
    out.applicantList = await callHandler(spController.getApplicationByUserId, {
      user: USERS.applicant,
      params: { userId: IDS.applicant },
    });
    out.judgeDetail = await callHandler(spController.getApplication, {
      user: USERS.judge1,
      params: { id: SP_APP_ID },
    });
    out.judgeList = await callHandler(spController.getJudgeApplications, {
      user: USERS.judge1,
      params: {},
    });
    out.adminDetail = await callHandler(spController.getApplication, {
      user: USERS.admin,
      params: { id: SP_APP_ID },
    });
    return out;
  } finally {
    SPApplication.findById = originalFindById;
    SPApplication.find = originalFind;
    SPApplication.countDocuments = originalCount;
    Attachment.find = originalAttachmentFind;
  }
};

test(`${SCIENTIFIC.key} | applicant + not finished: hidden final score, no judge identity`, async () => {
  const out = await runScientificVisibility("pending");
  const detail = out.applicantDetail.body.data;
  assert.equal(out.applicantDetail.status, 200, "detail status");
  assert.equal(hasValue(detail, "finalAvgScore"), false, "detail: no finalAvgScore");
  assertNoJudgeIdentity(detail, "scientific applicant detail pending");
  const listItem = (out.applicantList.body.data || [])[0];
  assert.ok(listItem, "applicant list contains application");
  assertNoJudgeIdentity(listItem, "scientific applicant list pending");
});

test(`${SCIENTIFIC.key} | applicant + finished: final score visible if any, no individual names`, async () => {
  const out = await runScientificVisibility("finished");
  const detail = out.applicantDetail.body.data;
  assertNoJudgeIdentity(detail, "scientific applicant detail finished");
  const listItem = (out.applicantList.body.data || [])[0];
  assert.ok(listItem, "applicant list contains application");
  assertNoJudgeIdentity(listItem, "scientific applicant list finished");
});

test(`${SCIENTIFIC.key} | judge + finished: no peer judge data`, async () => {
  const out = await runScientificVisibility("finished");
  const detail = out.judgeDetail.body.data;
  assert.equal(JSON.stringify(detail).includes(IDS.judge2), false, "judge detail: no peer judge id");
  assert.deepEqual(detail.judgmentIds, [IDS.judge1], "judge detail: only self");
  const listItem = (out.judgeList.body.data || [])[0];
  assert.ok(listItem, "judge list contains application");
  assert.equal(JSON.stringify(listItem).includes(IDS.judge2), false, "judge list: no peer judge id");
});

test(`${SCIENTIFIC.key} | judge + not finished: no final score and no peer data`, async () => {
  const out = await runScientificVisibility("pending");
  const detail = out.judgeDetail.body.data;
  assert.equal(hasValue(detail, "finalAvgScore"), false, "judge detail: no finalAvgScore");
  assert.equal(JSON.stringify(detail).includes(IDS.judge2), false, "judge detail: no peer judge id");
  const listItem = (out.judgeList.body.data || [])[0];
  assert.equal(hasValue(listItem, "finalAvgScore"), false, "judge list: no finalAvgScore");
});

test(`${SCIENTIFIC.key} | admin (pending + finished): sees all judge data`, async () => {
  for (const status of ["pending", "finished"]) {
    const out = await runScientificVisibility(status);
    const detail = out.adminDetail.body.data;
    assert.equal(detail.judgmentIds.length, 2, `admin detail (${status}): all judges visible`);
  }
});

test(`${SCIENTIFIC.key} | all application endpoints respond`, async () => {
  const out = await runScientificVisibility("finished");
  for (const [name, response] of Object.entries(out)) {
    assert.equal(response.status, 200, `${name} status 200`);
    assert.equal(response.body.success, true, `${name} success true`);
  }
});
