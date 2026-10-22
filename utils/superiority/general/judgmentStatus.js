// حالات حكم المحكّم على الطلب (التفوق) — مصدر واحد.
//
// الشكل موحّد مع حالات تقدّم المحكّم: { value, label, color, next }.
// الباك بيصدّرها في GET /api/config/form-rules والفرونت بيعرضها زي ما هي
// (مفيش أسماء حالات ولا ألوان مكتوبة يدوي في الواجهة).

const JUDGMENT_STATUS = {
  PENDING: "قيد المراجعة",
  ACCEPTED: "مقبول",
  REJECTED: "مرفوض",
  REPLACED: "مستبدل",
};

const JUDGMENT_STATUS_VALUES = Object.values(JUDGMENT_STATUS);

/* تسميات الحالة (نفس القيمة) + اللون + الانتقالات المسموحة */
const JUDGMENT_STATUS_LABELS = {
  [JUDGMENT_STATUS.PENDING]: "قيد المراجعة",
  [JUDGMENT_STATUS.ACCEPTED]: "مقبول",
  [JUDGMENT_STATUS.REJECTED]: "مرفوض",
  [JUDGMENT_STATUS.REPLACED]: "مستبدل",
};

const JUDGMENT_STATUS_COLORS = {
  [JUDGMENT_STATUS.PENDING]: "gray",
  [JUDGMENT_STATUS.ACCEPTED]: "green",
  [JUDGMENT_STATUS.REJECTED]: "red",
  [JUDGMENT_STATUS.REPLACED]: "purple",
};

const JUDGMENT_STATUS_TRANSITIONS = {
  [JUDGMENT_STATUS.PENDING]: {
    next: [JUDGMENT_STATUS.ACCEPTED, JUDGMENT_STATUS.REJECTED],
    action: "حكم على التقييم",
    description:
      "حالة الحكم هتتغير من «قيد المراجعة» إلى «مقبول» أو «مرفوض» حسب قرار اللجنة.",
    reversible: true,
  },
  [JUDGMENT_STATUS.ACCEPTED]: {
    next: [JUDGMENT_STATUS.REJECTED, JUDGMENT_STATUS.PENDING],
    action: "تعديل الحكم",
    description:
      "حالة الحكم هتتغير من «مقبول». تقدر ترجعها لـ«قيد المراجعة» أو تحوّلها لـ«مرفوض».",
    reversible: true,
  },
  [JUDGMENT_STATUS.REJECTED]: {
    next: [JUDGMENT_STATUS.ACCEPTED, JUDGMENT_STATUS.PENDING],
    action: "تعديل الحكم",
    description:
      "حالة الحكم هتتغير من «مرفوض». تقدر ترجعها لـ«قيد المراجعة» أو تحوّلها لـ«مقبول».",
    reversible: true,
  },
  [JUDGMENT_STATUS.REPLACED]: {
    next: [],
    action: "لا يوجد انتقال",
    description:
      "المحكّم ده اتستبدل، فمفيش حالة تانية ليه على الطلب.",
    reversible: false,
  },
};

const getJudgmentStatusRules = () => ({
  statuses: JUDGMENT_STATUS,
  values: JUDGMENT_STATUS_VALUES,
  labels: JUDGMENT_STATUS_LABELS,
  colors: JUDGMENT_STATUS_COLORS,
  transitions: JUDGMENT_STATUS_TRANSITIONS,
});

module.exports = {
  JUDGMENT_STATUS,
  JUDGMENT_STATUS_VALUES,
  JUDGMENT_STATUS_LABELS,
  JUDGMENT_STATUS_COLORS,
  JUDGMENT_STATUS_TRANSITIONS,
  getJudgmentStatusRules,
};
