// سجلّ تطبيقي موحّد (غلاف صغير حول console — بدون مكتبات خارجية).
// سطر واحد لكل حدث بالصيغة:
//   [<وقت ISO>] [<المستوى>] [<الوحدة>] <الإجراء> { applicationId, actorId, ...سياق آمن }
// المستويات: info للإجراءات الناجحة، warn للانتقالات المرفوضة ومحاولات الحالة
// غير الصالحة ورفض الفحص، error للأخطاء/الاستثناءات.
// السياق يُمرَّر من الكنترولر بأرقام ومعرّفات وعدّادات فقط؛ وفوق ذلك يوجد
// حجب دفاعي للحقول الحساسة حتى لا يتسرّب شيء للمجلّة أصلًا.

"use strict";

// مفاتيح ممنوعة من السجل (نفس روح activityLogger): لا كلمات مرور ولا توكنات ولا بيانات شخصية
const SENSITIVE_KEY_PATTERN =
  /password|passwd|secret|token|authorization|cookie|apikey|jwt|credential|session|otp|cvv|nationalid|nid|^phone|email/i;

const CONSOLE_BY_LEVEL = {
  info: "log",
  warn: "warn",
  error: "error",
};

const isPlainValue = (value) =>
  value === null ||
  ["string", "number", "boolean", "bigint"].includes(typeof value);

// تُطبّع القيم إلى نصوص/أرقام حتى يبقى السطر JSON سليمًا (ObjectID → hex، Date → ISO)
const normalizeValue = (value) => {
  if (isPlainValue(value)) return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") return String(value);
  return undefined; // دوال/رموز/قيم غريبة تُسقَط
};

// تنظيف السياق: إسقاط الفارغ والحساس، وتحويل المعرّفات لنصوص
const safeContext = (context) => {
  if (!context || typeof context !== "object") return undefined;
  const out = {};
  for (const [key, value] of Object.entries(context)) {
    if (value === undefined || SENSITIVE_KEY_PATTERN.test(key)) continue;
    const normalized = normalizeValue(value);
    if (normalized !== undefined) out[key] = normalized;
  }
  return out;
};

const formatContext = (context) => {
  const clean = safeContext(context);
  if (!clean || Object.keys(clean).length === 0) return "";
  try {
    return ` ${JSON.stringify(clean)}`;
  } catch {
    return "";
  }
};

const write = (level, module, action, context) => {
  const line = `[${new Date().toISOString()}] [${level}] [${module}] ${action}${formatContext(context)}`;
  console[CONSOLE_BY_LEVEL[level]](line);
};

// مسجّل لكل وحدة على حدة (مثال: "appreciation/human/application")
const createModuleLogger = (module) => ({
  info: (action, context) => write("info", module, action, context),
  warn: (action, context) => write("warn", module, action, context),
  error: (action, context) => write("error", module, action, context),
});

module.exports = { createModuleLogger };
