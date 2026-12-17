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
const H = require("./helpers/awardsHarness");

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

test("sectionAverages: the section total leaf is never counted with its items", () => {
  // scoreAverages يحمل إجمالي القسم في `<القسم>.total` كما يحفظه applyFieldScores.
  // الإجمالي يساوي مجموع البنود، فجمعه معها كان يضاعف متوسط القسم.
  const withTotal = {
    scipScore: { hindexScore: 20, citationsScore: 15, total: 35 },
    scientificActivity: { awardsGrantsPatents: 3.5, fundedResearch: 7, total: 10.5 },
  };
  const out = sectionAveragesFrom(withTotal, SCIENCE);
  assert.equal(out.internationalPublication, 35, "not 70");
  assert.equal(out.scientificActivity, 10.5, "not 21");

  // قسم لا بند مسجّل له، وإجماليه وحده: لا يُعرض متوسط.
  assert.deepEqual(
    sectionAveragesFrom({ scientificActivity: { total: 30 } }, SCIENCE),
    {},
  );
});

// ── ملف كامل الدرجات: متوسط كل قسم = حدّه الأقصى، لا ضعفه ──────────────────
// مفاتيح أقسام دليل الدرجات في الواجهة ← حدّها الأقصى كما في awardHints.
const SECTION_MAX = {
  "encouraging-general": {
    internationalPublication: 35,
    internationalResearchEvaluation: 35,
    scientificActivity: 30,
  },
  "encouraging-human": { scientificPublishing: 60, scientificActivity: 40 },
  "appreciation-general": {
    internationalPublication: 40,
    scientificActivity: 40,
    communityActivity: 20,
  },
  "appreciation-human": {
    scientificPublishing: 35,
    scientificActivity: 40,
    communityActivity: 25,
  },
  "superiority-general": {
    internationalPublication: 35,
    internationalResearchEvaluation: 30,
    scientificActivity: 35,
  },
  "superiority-human": {
    councilApprovedResearch: 20,
    internationalResearchEvaluation: 35,
    scientificActivity: 45,
  },
};

/**
 * صفوف fieldScores تبلغ بكل بند حدّه الأقصى: صف واحد لكل بند عادي، وصفوف
 * متعددة للبنود البحثية (درجة البحث + درجة الدور لكل بحث) حتى يصل مجموعها
 * إلى حد البند.
 */
const buildFullScoringRows = (hints) => {
  const rows = [];
  for (const item of hints.allItems()) {
    const fields =
      Array.isArray(item.fields) && item.fields.length
        ? item.fields
        : [{ key: "score", label: "الدرجة", max: item.max }];
    const researchLike = ["research", "council", "international"].includes(item.per);
    let entry = 0;
    const pushRow = (field, score) => {
      rows.push({
        section: item.section,
        item: item.key,
        fieldKey: field.key,
        label: field.label,
        score,
        ...(researchLike ? { entryId: `${item.key}-${(entry += 1)}` } : {}),
      });
    };
    if (!researchLike) {
      pushRow(fields[0], item.max);
      continue;
    }
    let remaining = item.max;
    fields.forEach((field, index) => {
      const isLast = index === fields.length - 1;
      const target = isLast ? remaining : Math.min(field.max, remaining);
      let left = target;
      while (left > 0) {
        const score = Math.min(field.max, left);
        pushRow(field, score);
        left = Math.round((left - score) * 100) / 100;
      }
      remaining = Math.round((remaining - target) * 100) / 100;
    });
  }
  return rows;
};

for (const meta of H.AWARDS) {
  test(`sectionAverages: full scoring in ${meta.key} gives every section its max, never double`, async () => {
    const award = H.loadAward(meta);
    const rows = buildFullScoringRows(award.hints);
    const application = H.makeApplicationFixture("under_review");
    const evaluation = award.scoring.normalizeEvaluation(
      { fieldScores: rows },
      application,
      award.scoring,
    );
    assert.equal(evaluation.finalScore, 100, "full scoring totals 100");

    const evaluations = [
      {
        _id: H.makeId(),
        application: application._id,
        judgeId: H.IDS.judge1,
        statusOfJudgment: "قيد المراجعة",
        evaluation,
      },
    ];
    const { evalCtrl } = H.makeControllers(award, [application], evaluations);
    const response = await H.withAttachmentStub(() =>
      H.callHandler(evalCtrl.getEvaluationSummary, {
        user: H.USERS.admin,
        params: { id: application._id },
      }),
    );

    const summary = response.body.data;
    assert.deepEqual(summary.sectionAverages, SECTION_MAX[meta.key]);
    assert.equal(
      Object.values(summary.sectionAverages).reduce((sum, value) => sum + value, 0),
      100,
      "section averages add up to 100",
    );

    // متوسط كل بند = حدّه الأقصى: الإجمالي المحفوظ لا يدخل في أي متوسط.
    for (const item of award.hints.allItems()) {
      const value = item.path
        .split(".")
        .reduce((node, key) => (node == null ? undefined : node[key]), summary.scoreAverages);
      assert.equal(value, item.max, `item average ${item.key}`);
    }
  });
}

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
