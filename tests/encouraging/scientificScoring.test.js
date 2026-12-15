// جائزة الجامعة التشجيعية في العلوم — نموذج الاستمارة الرسمي:
// أ النشر العلمي الدولي 35 + ب التقييم العلمي للبحوث الدولية 35
// (quartileScore 25 بحد 5 أبحاث + researchRoleScore 10) + ج النشاط 30 = 100.
const assert = require("node:assert/strict");
const { test } = require("node:test");

const config = require("../../utils/encouraging/general/scoring");
const { normalizeEvaluation } = config;
const { buildEvaluationValidators } = require("../../validators/encouraging/general/evaluationValidators");
const { planEvaluation } = require("../../scripts/migrate-encouraging-scientific-evaluation");

test("تشجيعية العلوم: الجدول المدمج الرسمي — كل خلية = ربع + دور (12 خلية)", () => {
  const roleOrder = ["sole_author", "corresponding_author", "co_author"];
  for (const q of ["q1", "q2", "q3", "q4"]) {
    roleOrder.forEach((role, idx) => {
      assert.equal(
        config.combinedPaperTable[q][idx],
        config.paperLimits.quartilePoints[q] + config.paperLimits.rolePoints[role],
        `${q}/${role}`,
      );
    });
  }
  assert.deepEqual(config.combinedPaperTable, {
    q1: [7, 6, 5.5],
    q2: [6, 5, 4.5],
    q3: [5, 4, 3.5],
    q4: [4, 3, 2.5],
  });
  assert.equal(config.limits.quartile, 25);
  assert.equal(config.limits.researchRole, 10);
  assert.equal(config.paperLimits.maxPaperScore, 5);
  assert.equal(config.paperLimits.maxRoleScore, 2);
  assert.equal(config.paperLimits.maxPapers, 5);
});

test("تشجيعية العلوم: 5 أبحاث Q1 بوحيد = 25 ربع + 10 دور = 35، وقبول ملف 100 كامل", () => {
  const rows = Array.from({ length: 5 }, (_, i) => ({
    researchId: `507f1f77bcf86cd79943901${i}`,
    researchScore: 5,
    researcherRoleScore: 2,
  }));
  const ev = normalizeEvaluation({
    scipScore: { hindexScore: 20, citationsScore: 15 },
    internationalResearchEvaluationScore: { quartileScore: 0, researchRoleScore: 0 },
    researchScores: rows,
    scientificActivity: {
      awardsGrantsPatents: 5,
      scientificBodyMembership: 5,
      conferenceParticipation: 5,
      academicActivities: 5,
      fundedResearch: 5,
      communityActivities: 5,
    },
  });
  assert.equal(ev.internationalResearchEvaluationScore.quartileScore, 25);
  assert.equal(ev.internationalResearchEvaluationScore.researchRoleScore, 10);
  assert.equal(ev.internationalResearchEvaluationScore.total, 35);
  assert.equal(ev.scipScore.total, 35);
  assert.equal(ev.scientificActivity.total, 30);
  assert.equal(ev.finalScore, 100);
  assert.equal(ev.researchScores.length, 5);
});

// ملاحظة: نص البرومبت قال الدور = 9.5 (26.5/91.5) وهو خطأ حسابي:
// 2+2+2+1+0.5 = 7.5، فالقسم ب = 17+7.5 = 24.5 والإجمالي = 89.5 (يطابق الملف الرسمي).
test("تشجيعية العلوم: حالة حدّية Q2/Q2/Q2/Q3/Q4 بأدوار مختلطة = 24.5 لقسم ب و89.5 إجمالي", () => {
  const rows = [
    { researchScore: 4, researcherRoleScore: 2 },
    { researchScore: 4, researcherRoleScore: 2 },
    { researchScore: 4, researcherRoleScore: 2 },
    { researchScore: 3, researcherRoleScore: 1 },
    { researchScore: 2, researcherRoleScore: 0.5 },
  ];
  const ev = normalizeEvaluation({
    scipScore: { hindexScore: 20, citationsScore: 15 },
    researchScores: rows,
    scientificActivity: {
      awardsGrantsPatents: 5,
      scientificBodyMembership: 5,
      conferenceParticipation: 5,
      academicActivities: 5,
      fundedResearch: 5,
      communityActivities: 5,
    },
  });
  assert.equal(ev.internationalResearchEvaluationScore.quartileScore, 17);
  assert.equal(ev.internationalResearchEvaluationScore.researchRoleScore, 7.5);
  assert.equal(ev.internationalResearchEvaluationScore.total, 24.5);
  assert.equal(ev.finalScore, 89.5);
});

test("تشجيعية العلوم: رفض 6 أبحاث ودرجة ربع 6 ودور 0.25 وقسم ب أكبر من 35", () => {
  const { createEvaluationSchema } = buildEvaluationValidators(config);
  const sixRows = Array.from({ length: 6 }, () => ({ researchScore: 5, researcherRoleScore: 2 }));
  const badCases = [
    { evaluation: { researchScores: sixRows } },
    { evaluation: { researchScores: [{ researchScore: 6, researcherRoleScore: 2 }] } },
    { evaluation: { researchScores: [{ researchScore: 5, researcherRoleScore: 0.25 }] } },
    {
      evaluation: {
        internationalResearchEvaluationScore: { quartileScore: 26 },
      },
    },
    {
      evaluation: {
        internationalResearchEvaluationScore: { researchRoleScore: 11 },
      },
    },
  ];
  for (const payload of badCases) {
    assert.equal(createEvaluationSchema.safeParse(payload).success, false, JSON.stringify(payload));
  }
  // مجموع قسم ب > 35 عبر الصفوف والبنود المجمعة معًا يُكبس في normalize بسقف 35.
  const ev = normalizeEvaluation({
    internationalResearchEvaluationScore: { quartileScore: 25, researchRoleScore: 10 },
  });
  assert.equal(ev.internationalResearchEvaluationScore.total, 35);
});

test("تشجيعية العلوم: قبول الإرسال الصحيح بالصفوف والبنود المجمعة المتسقة", () => {
  const { createEvaluationSchema } = buildEvaluationValidators(config);
  const result = createEvaluationSchema.safeParse({
    evaluation: {
      internationalResearchEvaluationScore: { quartileScore: 25, researchRoleScore: 10 },
      researchScores: Array.from({ length: 5 }, () => ({
        researchScore: 5,
        researcherRoleScore: 2,
        total: 7,
      })),
    },
  });
  assert.equal(result.success, true, result.success ? "" : JSON.stringify(result.error.issues));
});

test("تشجيعية العلوم (ترحيل): اشتقاق الصفوف من الأبحاث مع حفظ القيم القديمة وflag الأدوار القديمة", () => {
  const plan = planEvaluation(
    {
      internationalResearchEvaluationScore: { quartileScore: 30, researchRoleScore: 5, total: 35 },
      scipScore: { hindexScore: 20, citationsScore: 15, total: 35 },
      scientificActivity: { total: 30 },
    },
    {
      researches: [
        { _id: "a1", quartile: "q1", researcherRole: "first_author" },
        { _id: "a2", quartile: "q4", researcherRole: "other" },
      ],
    },
  );
  // Q1=5 مشارك 0.5 (legacy flagged) + Q4=2 مشارك 0.5
  assert.equal(plan.rows.length, 2);
  assert.equal(plan.rows[0].researchScore, 5);
  assert.equal(plan.rows[0].researcherRoleScore, 0.5);
  assert.equal(plan.quartileScore, 7);
  assert.equal(plan.researchRoleScore, 1);
  assert.equal(plan.legacyQuartileScore, 30);
  assert.equal(plan.legacyResearchRoleScore, 5);
  assert.equal(plan.flags.length, 2);
  assert.equal(plan.finalScore, 35 + 8 + 30);
});
