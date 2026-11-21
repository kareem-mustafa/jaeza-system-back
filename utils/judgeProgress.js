// حالات تقدّم المحكّم في التحكيم — مشتركة بين كل الجوائز (التقديرية/التشجيعية/التفوق).
//
// المصدر الوحيد للحالات والانتقالات والتسميات والألوان —
// تصدّرها الواجهة الخلفية في GET /api/config/form-rules وتعرضها الواجهة الأمامية كما هي.

const JUDGE_PROGRESS_STATUS = {
  NOT_STARTED: "not_started",
  STARTED: "started",
  FINISHED: "finished",
};

const JUDGE_PROGRESS_STATUS_VALUES = Object.values(JUDGE_PROGRESS_STATUS);

const JUDGE_PROGRESS_LABELS = {
  [JUDGE_PROGRESS_STATUS.NOT_STARTED]: "لم يبدأ التحكيم",
  [JUDGE_PROGRESS_STATUS.STARTED]: "بدأ التحكيم",
  [JUDGE_PROGRESS_STATUS.FINISHED]: "أنهى التحكيم",
};

// أسماء الألوان بنفس صيغة الألوان المستخدمة في حالات الطلب (gray/yellow/blue/...)
const JUDGE_PROGRESS_COLORS = {
  [JUDGE_PROGRESS_STATUS.NOT_STARTED]: "gray",
  [JUDGE_PROGRESS_STATUS.STARTED]: "yellow",
  [JUDGE_PROGRESS_STATUS.FINISHED]: "green",
};

/*
 * الانتقالات المسموحة بين الحالات.
 * next = الحالات الممكن الانتقال إليها مباشرةً + نص يوضح النتيجة.
 */
const JUDGE_PROGRESS_TRANSITIONS = {
  [JUDGE_PROGRESS_STATUS.NOT_STARTED]: {
    next: [JUDGE_PROGRESS_STATUS.STARTED],
    action: "بدء التحكيم",
    description: "عند البدء في تقييم الطلب، ستتغير حالته من «لم يبدأ التحكيم» إلى «بدأ التحكيم».",
    reversible: false,
  },
  [JUDGE_PROGRESS_STATUS.STARTED]: {
    next: [JUDGE_PROGRESS_STATUS.FINISHED],
    action: "إنهاء التحكيم",
    description:
      "عند الانتهاء من التقييم، ستتغير الحالة من «بدأ التحكيم» إلى «أنهى التحكيم» ولا يمكن الرجوع إليها بعد ذلك.",
    reversible: false,
  },
  [JUDGE_PROGRESS_STATUS.FINISHED]: {
    next: [],
    action: "لا يوجد انتقال",
    description: "لقد أنهيت التحكيم على هذا الطلب، ولا توجد حالة أخرى بعده.",
    reversible: false,
  },
};

/**
 * كل بيانات حالات المحكّم في الشكل الموحّد (الحالة، التسمية، اللون، الانتقالات).
 * تصدّر مع البيانات الوصفية (metadata) حتى لا تكتب الواجهة الأمامية أسماء حالات أو ألوانًا يدويًا.
 */
const getJudgeProgressRules = () => ({
  statuses: JUDGE_PROGRESS_STATUS,
  values: JUDGE_PROGRESS_STATUS_VALUES,
  labels: JUDGE_PROGRESS_LABELS,
  colors: JUDGE_PROGRESS_COLORS,
  transitions: JUDGE_PROGRESS_TRANSITIONS,
});

module.exports = {
  JUDGE_PROGRESS_STATUS,
  JUDGE_PROGRESS_STATUS_VALUES,
  JUDGE_PROGRESS_LABELS,
  JUDGE_PROGRESS_COLORS,
  JUDGE_PROGRESS_TRANSITIONS,
  getJudgeProgressRules,
};
