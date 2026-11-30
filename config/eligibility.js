/**
 * إعدادات قيد التقديم لمدة خمس سنوات — مصدر واحد للأرقام والسياسات.
 *
 * القاعدة: من قدّم طلبًا نهائيًا في سنة ما، لا يستطيع التقديم على أيٍّ من
 * جوائز الجامعة الثلاث (التشجيعية/التقديرية/التفوق بقطاعيها) قبل انقضاء
 * RESTRICTION_YEARS سنة كاملة تبدأ من 1 يناير من السنة التالية للتقديم.
 * مثال: تقديم 2025 ⇒ منع 2026–2029 ⇒ السماح من 1 يناير 2030.
 *
 * كل القيم قابلة للتعديل من متغيّرات البيئة دون لمس الكود.
 */

const toPositiveInt = (value, fallback) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : fallback;
};

const parseStatusList = (value, fallback) => {
  if (typeof value !== "string" || value.trim() === "") return fallback;
  const list = value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  return list.length > 0 ? list : fallback;
};

/* عدد سنوات المنع (الرقم 5 يُعرَّف هنا فقط) */
const RESTRICTION_YEARS = toPositiveInt(process.env.AWARD_RESTRICTION_YEARS, 5);

/* المنطقة الزمنية المعتمدة في تحديد سنة التقديم */
const ELIGIBILITY_TIME_ZONE = process.env.AWARD_ELIGIBILITY_TIME_ZONE || "Africa/Cairo";

const DRAFT_STATUS = "draft";
const SUBMISSION_STATUS = "pending";

/**
 * الحالات التي تُحتسب مشاركةً.
 * هذه هي الحالات الفعلية الوحيدة المسموح بها في موديلات الجوائز الست
 * (`draft | pending | under_review | evaluated`، انظر `utils/<award>/<sector>/applicationStatus.js`)،
 * فكل طلب أُرسل نهائيًا يُحتسب سواء كان معلّقًا أو قيد المراجعة أو مُقيَّمًا،
 * وسواء قُبل أو رُفض بعد التحكيم (لا توجد حالة «مقبول/مرفوض» مستقلة للطلب).
 */
const COUNTED_APPLICATION_STATUSES = parseStatusList(
  process.env.AWARD_COUNTED_APPLICATION_STATUSES,
  ["pending", "under_review", "evaluated"],
);

/**
 * حالات السحب/الانسحاب — لا توجد حالة سحب أو انسحاب في الجوائز الست
 * (لا في статуس الموديل ولا في انتقالات الحالة)، لذلك القائمة فارغة.
 * لو أُضيفت حالة سحب مستقبلًا يكفي إضافتها هنا (أو في متغيّر البيئة)
 * فتُستثنى تلقائيًا من الاحتساب ويُبطَل سجل مشاركتها.
 */
const WITHDRAWAL_STATUSES = parseStatusList(process.env.AWARD_WITHDRAWAL_STATUSES, []);

/* مدة صلاحية حجز الأهلية (بالثواني) قبل أن يُعدّ حجزًا عالقًا بلا مشاركة */
const BOOKING_TTL_SECONDS = toPositiveInt(
  process.env.AWARD_ELIGIBILITY_BOOKING_TTL_SECONDS,
  300,
);

/* الحالة التي تعني «إرسال نهائي» عند الانتقال من مسودة */
const SUBMITTING_STATUSES = [SUBMISSION_STATUS];

const isCountedStatus = (status) =>
  COUNTED_APPLICATION_STATUSES.includes(status) &&
  !WITHDRAWAL_STATUSES.includes(status);

module.exports = {
  RESTRICTION_YEARS,
  ELIGIBILITY_TIME_ZONE,
  BOOKING_TTL_SECONDS,
  DRAFT_STATUS,
  SUBMISSION_STATUS,
  SUBMITTING_STATUSES,
  COUNTED_APPLICATION_STATUSES,
  WITHDRAWAL_STATUSES,
  isCountedStatus,
};
