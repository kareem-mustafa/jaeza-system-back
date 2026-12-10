process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

/**
 * شكل بيانات الدرجات بعد إعادة التنظيم:
 * - المتوسط النهائي على مستند الطلب فقط.
 * - درجة المحكّم على تقييمه (myFinalScore) ومرجعه judgeId القابل للـpopulate.
 * - لا reviewer في تقييم جائزة التقديرية.
 */

const assert = require("node:assert/strict");
const { test } = require("node:test");

const { MODULES } = require("../services/awardRegistry");

const appreciation = MODULES.filter((entry) => entry.key.startsWith("appreciation"));

test("scores: finalAvgScore lives only on the application document", () => {
  for (const entry of MODULES) {
    assert.ok(entry.Application.schema.path("finalAvgScore"), `${entry.key}: application average`);
  }
  for (const entry of appreciation) {
    assert.equal(
      entry.Evaluation.schema.path("finalAvgScore"),
      undefined,
      `${entry.key}: evaluation has no finalAvgScore`,
    );
  }
});

test("scores: each evaluation carries its own score and a populatable judge reference", () => {
  for (const entry of appreciation) {
    assert.ok(entry.Evaluation.schema.path("myFinalScore"), `${entry.key}: myFinalScore`);
    const judgePath = entry.Evaluation.schema.path("judgeId");
    assert.ok(judgePath, `${entry.key}: judgeId`);
    assert.equal(judgePath.options.ref, "User", `${entry.key}: judgeId refs User`);
  }
});

test("scores: the appreciation evaluation no longer stores a reviewer footer", () => {
  for (const entry of appreciation) {
    assert.equal(entry.Evaluation.schema.path("evaluation.reviewer"), undefined, entry.key);
  }
});

test("scores: council-approved research has no isScopusIndexed field", () => {
  for (const sector of ["appreciation", "encouraging", "superiority"]) {
    const schema = require(`../models/${sector}/human/application`);
    assert.equal(
      schema.schema.path("councilApprovedResearch.isScopusIndexed"),
      undefined,
      `${sector}: council entry has no Scopus flag`,
    );
    assert.ok(
      schema.schema.path("internationalResearchEvaluation.isScopusIndexed"),
      `${sector}: international entry keeps its Scopus flag`,
    );
  }
});

test("scores: council research scores are stored inside councilApproved", () => {
  const { normalizeEvaluation } = require("../utils/appreciation/human/scoring");
  const config = require("../utils/appreciation/human/scoring");

  const councilId = "507f1f77bcf86cd799439031";
  const internationalId = "507f1f77bcf86cd799439032";
  const application = {
    councilApprovedResearch: [{ _id: councilId }],
    internationalResearchEvaluation: [{ _id: internationalId }],
  };

  const evaluation = normalizeEvaluation(
    {
      researchScores: [
        { researchId: councilId, researchScore: 4, note: "جيد" },
        { researchId: internationalId, researchScore: 3, researcherRoleScore: 1 },
      ],
    },
    application,
    config,
  );

  assert.equal(evaluation.councilApproved.length, 1, "council row");
  assert.equal(evaluation.councilApproved[0].researchScore, 4);
  assert.equal(evaluation.councilApproved[0].note, "جيد");
  assert.equal(evaluation.researchScores.length, 1, "international row only");
  assert.equal(evaluation.researchScores[0].researcherRoleScore, 1);

  const Evaluation = require("../models/appreciation/human/evaluation");
  assert.ok(Evaluation.schema.path("evaluation.councilApproved"));
  assert.ok(Evaluation.schema.path("evaluation.councilApproved.researchScore"));
});
