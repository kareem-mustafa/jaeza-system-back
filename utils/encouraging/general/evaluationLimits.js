// مصدر الحقيقة الوحيد لأقصى درجات التقييم (جائزة الجامعة التشجيعية - العلوم).
// الموديل والـvalidators و`config/formRules.js` تستورد جميعها من هذا الملف.
// دوال نافذة السنوات الخمس مستقرة في وحدة محايدة مشتركة؛ تُعاد تصديرها هنا
// للحفاظ على توافق المستوردين القدامى دون ربط الجائزة بمحرّك الدرجات.

const EVALUATION_LIMITS = {
  // أ) النشر العلمي (35)
  scipScore: { total: 35, citationsScore: 15, hindexScore: 20 },
  // ب) التقييم العلمي للبحوث الدولية (35) — 5 أبحاث: 5×6 للـ Quartile + 5×1 للدور
  internationalResearchEvaluationScore: {
    total: 35,
    researchRoleScore: 5,
    quartileScore: 30,
  },
  // ج) النشاط العلمي والمجتمعي (30) — 6 بنود × 5
  scientificActivity: {
    total: 30,
    awardsGrantsPatents: 5,
    scientificBodyMembership: 5,
    conferenceParticipation: 5,
    academicActivities: 5,
    fundedResearch: 5,
    communityActivities: 5,
  },
  finalScore: 100,
};

/*
 * تحقّق سريع عند التحميل: أي تعديل في الأوزان يكسر مجموع الـ100 يظهر فورًا
 * عند تشغيل السيرفر بدل ما يظهر كخطأ حسابي صامت في الدرجات.
 */
/*
 * نافذة «آخر 5 سنوات» وتاريخ التقديم المرجعي يُستوردان من الوحدة المحايدة
 * utils/shared/recentYears.js حتى لا يعتمد محرّك الدرجات المشترك على هذه
 * الجائزة. إعادة التصدير هنا للحفاظ على توافق المستوردين القدامى فقط.
 */
const {
  RECENT_YEARS_WINDOW,
  recentWindowStart,
  isWithinRecentWindow,
  submissionDateOf,
} = require("../../shared/recentYears");

const assertLimits = (limits = EVALUATION_LIMITS) => {
  const sum = (values) => values.reduce((total, value) => total + value, 0);
  const errors = [];

  const checkTotal = (label, parts, total) => {
    const actual = sum(parts);
    if (actual !== total) {
      errors.push(`${label}: مجموع البنود ${actual} لا يساوي الإجمالي ${total}`);
    }
  };

  checkTotal(
    "النشر العلمي",
    [limits.scipScore.hindexScore, limits.scipScore.citationsScore],
    limits.scipScore.total,
  );
  checkTotal(
    "الأبحاث الدولية",
    [
      limits.internationalResearchEvaluationScore.researchRoleScore,
      limits.internationalResearchEvaluationScore.quartileScore,
    ],
    limits.internationalResearchEvaluationScore.total,
  );

  const activity = limits.scientificActivity;
  checkTotal(
    "النشاط العلمي",
    [
      activity.awardsGrantsPatents,
      activity.scientificBodyMembership,
      activity.conferenceParticipation,
      activity.academicActivities,
      activity.fundedResearch,
      activity.communityActivities,
    ],
    activity.total,
  );

  checkTotal(
    "الدرجة النهائية",
    [
      limits.scipScore.total,
      limits.internationalResearchEvaluationScore.total,
      activity.total,
    ],
    limits.finalScore,
  );

  if (limits.finalScore !== 100) {
    errors.push(`الدرجة النهائية يجب أن تكون 100، والقيمة الحالية ${limits.finalScore}`);
  }

  if (errors.length > 0) {
    throw new Error(`[encouraging/evaluationLimits] أوزان غير متسقة:\n- ${errors.join("\n- ")}`);
  }

  return true;
};

assertLimits();

module.exports = {
  EVALUATION_LIMITS,
  RECENT_YEARS_WINDOW,
  recentWindowStart,
  isWithinRecentWindow,
  submissionDateOf,
  assertLimits,
};
