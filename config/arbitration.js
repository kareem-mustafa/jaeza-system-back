/**
 * إعدادات تحكيم المحكم الرابع — مصدر واحد للقيم والسياسات.
 */

const FOURTH_ARBITRATOR_STATUS = {
  DISABLED: "disabled",
  PENDING: "pending",
  ACTIVE: "active",
};

const FOURTH_ARBITRATOR_STATUS_VALUES = Object.values(FOURTH_ARBITRATOR_STATUS);

const ARBITRATOR_SLOT = {
  PRIMARY: "primary",
  FOURTH: "fourth",
};

const ARBITRATOR_SLOT_VALUES = Object.values(ARBITRATOR_SLOT);

/* عدد المحكّمين الأساسيين المطلوب اكتمالهم قبل تفعيل الرابع */
const PRIMARY_ARBITRATORS_COUNT = 3;

/**
 * حالات الحكم التي تُعدّ تقييمًا صالحًا ومكتملًا لاحتساب اكتمال التحكيم.
 * «مرفوض» و«مستبدل» لا تُحتسب.
 */
const VALID_JUDGMENT_STATUSES = ["قيد المراجعة", "مقبول"];

/**
 * قرار إداري قابل للاعتماد: هل تُحتسب درجة المحكم الرابع في المتوسط النهائي؟
 * الافتراضي true = لا تغيير في معادلة الاحتساب الحالية (متوسط كل التقييمات
 * المحتسبة). تعديل هذا السطر وحده يغيّر السلوك بلا أي تغيير آخر في الكود.
 */
const FOURTH_ARBITRATOR_COUNTED_IN_AVERAGE =
  String(process.env.FOURTH_ARBITRATOR_COUNTED_IN_AVERAGE ?? "true").toLowerCase() !== "false";

module.exports = {
  FOURTH_ARBITRATOR_STATUS,
  FOURTH_ARBITRATOR_STATUS_VALUES,
  ARBITRATOR_SLOT,
  ARBITRATOR_SLOT_VALUES,
  PRIMARY_ARBITRATORS_COUNT,
  VALID_JUDGMENT_STATUSES,
  FOURTH_ARBITRATOR_COUNTED_IN_AVERAGE,
};
