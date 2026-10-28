// مصدر الحقيقة الوحيد لأقصى درجات التقييم (جائزة الجامعة التشجيعية - العلوم).
// لا توجد imports هنا عن قصد: الموديل والـvalidators و`config/formRules.js`
// (الذي يُرسل للواجهة الأمامية كـmetadata) تستورد جميعها من هذا الملف دون
// حدوث circular import مع موديلات Mongoose.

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
 * نافذة "آخر 5 سنوات" المذكورة في عنواني القسمين (ب) و(ج) وفي بند المؤتمرات.
 * المرجع = تاريخ تقديم الطلب (أول انتقال إلى "pending")، ولو الطلب مسودة نستخدم createdAt.
 */
const RECENT_YEARS_WINDOW = 5;

const toValidDate = (value) => {
  if (value === undefined || value === null || value === "") return null;
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

/* بداية النافذة = نفس اليوم قبل 5 سنوات (setFullYear يتعامل مع 29 فبراير) */
const recentWindowStart = (
  referenceDate = new Date(),
  years = RECENT_YEARS_WINDOW,
) => {
  const reference = toValidDate(referenceDate) || new Date();
  const start = new Date(reference.getTime());
  start.setFullYear(reference.getFullYear() - years);
  return start;
};

/* هل التاريخ داخل [بداية النافذة، تاريخ المرجع]؟ التاريخ الناقص/غير الصالح = false */
const isWithinRecentWindow = (
  value,
  referenceDate = new Date(),
  years = RECENT_YEARS_WINDOW,
) => {
  const date = toValidDate(value);
  if (!date) return false;
  const reference = toValidDate(referenceDate) || new Date();
  return date >= recentWindowStart(reference, years) && date <= reference;
};

/*
 * تاريخ مرجع التقييم: أول انتقال إلى "pending" من سجل الحالات.
 * - طلب جديد لسه بيتقدّم: السجل بيبقى لسه من غير changedAt → نستخدم الوقت الحالي.
 * - مسودة: مفيش تقديم → createdAt (أو الوقت الحالي).
 */
const submissionDateOf = (application, fallback = new Date()) => {
  const history = Array.isArray(application?.statusHistory)
    ? application.statusHistory
    : [];
  const submitted = history.find(
    (item) => item?.to === "pending" && item?.changedAt,
  );
  const submittedAt = submitted ? toValidDate(submitted.changedAt) : null;
  if (submittedAt) return submittedAt;

  if (application?.status === "pending") return fallback;

  return toValidDate(application?.createdAt) || fallback;
};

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
