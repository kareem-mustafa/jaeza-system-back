// حالات تقدّم المحكّم في التحكيم على طلبات جائزة التفوق (القطاع العام).
//
// المصدر الوحيد للحالات والانتقالات والتسميات والألوان —
// الباك بيصدّرها في GET /api/config/form-rules والفرونت بيعرضها زي ما هي.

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
 * next = الحالات اللي ينفع ينتقل ليها directly + نص يوضح النتيجة.
 */
const JUDGE_PROGRESS_TRANSITIONS = {
  [JUDGE_PROGRESS_STATUS.NOT_STARTED]: {
    next: [JUDGE_PROGRESS_STATUS.STARTED],
    action: "بدء التحكيم",
    description: "لما تبدأ تقيّم الطلب، حالته هتتغير من «لم يبدأ التحكيم» إلى «بدأ التحكيم».",
    reversible: false,
  },
  [JUDGE_PROGRESS_STATUS.STARTED]: {
    next: [JUDGE_PROGRESS_STATUS.FINISHED],
    action: "إنهاء التحكيم",
    description:
      "لما تخلص التقييم، حالته هتتغير من «بدأ التحكيم» إلى «أنهى التحكيم» ومش هينفع ترجع بعد كده.",
    reversible: false,
  },
  [JUDGE_PROGRESS_STATUS.FINISHED]: {
    next: [],
    action: "لا يوجد انتقال",
    description: "أنت خلصت التحكيم على الطلب ده، ومفيش حالة تانية بعدها.",
    reversible: false,
  },
};

/**
 * كل بيانات حالات المحكّم في الشكل الموحّد (الحالة، التسمية، اللون، الانتقالات).
 * بيتصدّر مع الـmetadata عشان الفرونت ما يكتبش أسماء حالات ولا ألوان يدوي.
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
