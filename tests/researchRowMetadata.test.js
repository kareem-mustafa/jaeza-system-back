process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

/**
 * صفوف أبحاث المحكّم تحتفظ ببياناتها الكاملة:
 * الدور، الربع/درجة المجلس، التخصص، ودرجة الصف — عبر التحقق (zod) والتخزين
 * (مستند التقييم). قبل الإصلاح كانت الـvalidator تقصّها إلى
 * researchId/researchScore/researcherRoleScore/note، فتعود الشاشة بعد إعادة
 * الفتح بدرجات بلا دور ولا ربع.
 */

const assert = require("node:assert/strict");
const { test } = require("node:test");
const mongoose = require("mongoose");

const AWARDS = [
  { key: "superiority-human", sector: "superiority", kind: "human" },
  { key: "appreciation-human", sector: "appreciation", kind: "human" },
];

const councilId = "507f1f77bcf86cd799439021";
const internationalId = "507f1f77bcf86cd799439022";

const buildPayload = (config) => {
  const activity = {};
  for (const item of config.activityItems) activity[item.key] = item.max;

  return {
    councilApprovedResearchScore: 12,
    internationalResearchScore: 20,
    scientificActivity: activity,
    councilApproved: [
      {
        researchId: councilId,
        researchScore: 4,
        researcherRoleScore: 1,
        role: "مراسل",
        councilRating: "7",
        isSpecialized: true,
        score: 5,
      },
    ],
    researchScores: [
      {
        researchId: internationalId,
        researchScore: 5,
        researcherRoleScore: 2,
        role: "وحيد",
        quartile: "q1",
        isSpecialized: true,
        score: 7,
      },
    ],
    researchEvaluations: [
      {
        researchId: councilId,
        role: "مراسل",
        councilRating: "7",
        isSpecialized: true,
        score: 5,
        note: "بحث مجلس معتمد",
      },
      {
        researchId: internationalId,
        role: "وحيد",
        quartile: "q1",
        isSpecialized: true,
        score: 7,
      },
    ],
  };
};

for (const meta of AWARDS) {
  test(`${meta.key}: a saved research row keeps its quartile, role and rating`, async () => {
    const config = require(`../utils/${meta.sector}/${meta.kind}/scoring`);
    const validators = require(`../validators/${meta.sector}/${meta.kind}EvaluationValidators`);
    const Evaluation = require(`../models/${meta.sector}/${meta.kind}/evaluation`);

    const payload = buildPayload(config);

    // 1) التحقق: الحقول تُقبل وتبقى في الناتج.
    const parsed = validators.createEvaluationSchema.safeParse({ evaluation: payload });
    assert.equal(parsed.success, true, JSON.stringify(parsed.error?.issues));
    const validated = parsed.data.evaluation;
    assert.equal(validated.researchEvaluations.length, 2, "researchEvaluations kept");
    assert.equal(validated.researchEvaluations[1].quartile, "q1");
    assert.equal(validated.researchEvaluations[1].role, "وحيد");
    assert.equal(validated.councilApproved[0].councilRating, "7");
    assert.equal(validated.researchScores[0].quartile, "q1");

    // 2) التطبيع: الصفوف تُخزَّن كما أُدخلت، والدرجات لا تتغيّر.
    const application = {
      _id: new mongoose.Types.ObjectId().toString(),
      councilApprovedResearch: [],
      internationalResearchEvaluation: [],
    };
    const evaluation = config.normalizeEvaluation(validated, application, config);

    // نفس الطلب بلا بيانات العرض: نفس الدرجات بالضبط (لا أثر على الحساب).
    const bare = JSON.parse(JSON.stringify(payload));
    for (const list of ["councilApproved", "researchScores"]) {
      for (const row of bare[list]) {
        for (const key of ["role", "quartile", "councilRating", "isSpecialized", "score"]) {
          delete row[key];
        }
      }
    }
    delete bare.researchEvaluations;
    const baseline = config.normalizeEvaluation(bare, application, config);
    assert.equal(evaluation.finalScore, baseline.finalScore, "scoring unchanged");
    assert.deepEqual(evaluation.sectionTotals, baseline.sectionTotals);
    assert.equal(
      evaluation.councilApprovedResearchScore,
      baseline.councilApprovedResearchScore,
    );

    // 3) التخزين: مستند التقييم الحقيقي يحتفظ بالحقول (بلا قصّ من الموديل).
    const doc = new Evaluation({
      awardId: new mongoose.Types.ObjectId(),
      applicantId: new mongoose.Types.ObjectId(),
      judgeId: new mongoose.Types.ObjectId(),
      application: application._id,
      evaluation,
      statusOfJudgment: "قيد المراجعة",
    });
    await doc.validate();
    const saved = doc.toObject().evaluation;

    const councilRow = saved.researchEvaluations.find(
      (row) => String(row.researchId) === councilId,
    );
    const internationalRow = saved.researchEvaluations.find(
      (row) => String(row.researchId) === internationalId,
    );
    assert.ok(councilRow && internationalRow, "both research rows stored");
    assert.equal(councilRow.role, "مراسل");
    assert.equal(councilRow.councilRating, "7");
    assert.equal(councilRow.isSpecialized, true);
    assert.equal(councilRow.score, 5);
    assert.equal(councilRow.note, "بحث مجلس معتمد");
    assert.equal(internationalRow.role, "وحيد");
    assert.equal(internationalRow.quartile, "q1");
    assert.equal(internationalRow.isSpecialized, true);
    assert.equal(internationalRow.score, 7);

    // صفوف الدرجات نفسها تحتفظ بالبيانات المرسلة معها.
    const storedScores = [...saved.councilApproved, ...saved.researchScores];
    const internationalScoreRow = storedScores.find(
      (row) => String(row.researchId) === internationalId,
    );
    assert.equal(internationalScoreRow.quartile, "q1");
    assert.equal(internationalScoreRow.role, "وحيد");
    const councilScoreRow = storedScores.find(
      (row) => String(row.researchId) === councilId,
    );
    assert.equal(councilScoreRow.councilRating, "7");
    assert.equal(councilScoreRow.role, "مراسل");
  });
}
