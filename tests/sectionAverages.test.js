process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

/**
 * متوسطات الأقسام في ملخّص التقييم:
 * - مجموع متوسطات بنود القسم، بمفاتيح أقسام دليل الدرجات في الواجهة.
 * - تُحذف الأقسام بلا أي بند مسجّل، ويعود {} بلا تقييمات.
 * - تخضع لنفس سياسة الإظهار: لا متوسطات لمحكّم أو متقدّم قبل انتهاء الطلب.
 */

const assert = require("node:assert/strict");
const { test } = require("node:test");

const { sectionAveragesFrom } = require("../utils/evaluationScoring");
const scoreVisibility = require("../utils/scoreVisibility");

const SCIENCE = {
  internationalPublication: ["scipScore"],
  scientificActivity: ["scientificActivity"],
};

test("sectionAverages: sum of the section item averages, one decimal", () => {
  const averages = {
    scipScore: { hindexScore: 20, citationsScore: 12.55 },
    scientificActivity: { awardsGrantsPatents: 3.5, fundedResearch: 7 },
  };
  const out = sectionAveragesFrom(averages, SCIENCE);
  assert.equal(out.internationalPublication, 32.6);
  assert.equal(out.scientificActivity, 10.5);
});

test("sectionAverages: bare-number groups and empty sections", () => {
  const human = {
    scientificPublishing: ["councilApprovedResearchScore", "internationalResearchScore"],
    scientificActivity: ["scientificActivity"],
  };
  const out = sectionAveragesFrom(
    { councilApprovedResearchScore: 18, internationalResearchScore: 33.33 },
    human,
  );
  assert.equal(out.scientificPublishing, 51.3);
  assert.equal(out.scientificActivity, undefined);
});

test("sectionAverages: no evaluations gives an empty object, never NaN", () => {
  assert.deepEqual(sectionAveragesFrom({}, SCIENCE), {});
  assert.deepEqual(sectionAveragesFrom(null, SCIENCE), {});
  const zero = sectionAveragesFrom({ scipScore: { hindexScore: 0 } }, SCIENCE);
  assert.equal(zero.internationalPublication, 0);
});

test("sectionAverages: hidden from judge and applicant until the application is finished", () => {
  const summary = { scoreAverages: { scipScore: 1 }, sectionAverages: { internationalPublication: 1 } };
  const pending = scoreVisibility.shapeSummary(
    { ...summary },
    { status: "under_review" },
    { role: "judge" },
  );
  assert.equal(pending.sectionAverages, undefined);
  assert.equal(pending.scoreAverages, undefined);

  const finished = scoreVisibility.shapeSummary(
    { ...summary },
    { status: "finished" },
    { role: "judge" },
  );
  assert.deepEqual(finished.sectionAverages, { internationalPublication: 1 });

  const admin = scoreVisibility.shapeSummary(
    { ...summary },
    { status: "under_review" },
    { role: "admin" },
  );
  assert.deepEqual(admin.sectionAverages, { internationalPublication: 1 });
});
