// حالات حكم المحكّم على الطلب (جائزة الجامعة التشجيعية) — مصدر واحد.
//
// الشكل موحّد مع حالات تقدّم المحكّم: { value, label, color, next }.
// تصدّرها الواجهة الخلفية في GET /api/config/form-rules وتعرضها الواجهة الأمامية كما هي
// (لا توجد أسماء حالات ولا ألوان مكتوبة يدويًا في الواجهة).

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
      "ستتغير حالة الحكم من «قيد المراجعة» إلى «مقبول» أو «مرفوض» وفقًا لقرار اللجنة.",
    reversible: true,
  },
  [JUDGMENT_STATUS.ACCEPTED]: {
    next: [JUDGMENT_STATUS.REJECTED, JUDGMENT_STATUS.PENDING],
    action: "تعديل الحكم",
    description:
      "ستتغير حالة الحكم من «مقبول». يمكنك إعادتها إلى «قيد المراجعة» أو تحويلها إلى «مرفوض».",
    reversible: true,
  },
  [JUDGMENT_STATUS.REJECTED]: {
    next: [JUDGMENT_STATUS.ACCEPTED, JUDGMENT_STATUS.PENDING],
    action: "تعديل الحكم",
    description:
      "ستتغير حالة الحكم من «مرفوض». يمكنك إعادتها إلى «قيد المراجعة» أو تحويلها إلى «مقبول».",
    reversible: true,
  },
  [JUDGMENT_STATUS.REPLACED]: {
    next: [],
    action: "لا يوجد انتقال",
    description:
      "تم استبدال المحكّم، فلا توجد حالة أخرى له على الطلب.",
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
