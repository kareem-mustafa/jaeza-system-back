/* توحيد أخطاء الحقول في الشكل { code, field, message, hint } */

const { fieldHint, hintForMessage } = require("../config/formRules");

const DEFAULT_HINT = "راجع قيمة الحقل وصحّحها ثم أعد المحاولة.";

/* تلميح (hint) الحقل من مصدر القواعد (نفس مصدر الـmetadata الذي تقرأه الواجهة الأمامية) */
const hintFor = (field, message) => {
  const specific = field ? fieldHint(field) : "";
  if (specific) return specific;
  const fromMessage = hintForMessage(message);
  if (fromMessage) return fromMessage;
  return DEFAULT_HINT;
};

/**
 * يحوّل أي حمولة أخطاء لShape موحّد: [{ code, field, message, hint }].
 * يدعم:
 *  - مصفوفة كائنات موحّدة (يُعاد بإرجاعها كما هي بعد تعبئة الـhint الناقص).
 *  - errorsByField (خريطة حقل → رسالة).
 *  - مصفوفة نصوص ("[path]: message" أو "message" لوحدها).
 *  - خريطة حقل → رسالة / مصفوفة / كائن.
 */
const normalizeFieldErrors = (payload = {}, fallbackCode = "VALIDATION_ERROR") => {
  const errors = Array.isArray(payload.errors) ? payload.errors : [];
  if (errors.every((error) => error && typeof error === "object")) {
    return errors.map((error) => ({
      code: error.code || fallbackCode,
      field: error.field || error.path || "",
      message: error.message || "",
      hint: error.hint || hintFor(error.field || error.path || "", error.message),
    }));
  }

  const code = payload.code || fallbackCode;
  const byField = payload.errorsByField && typeof payload.errorsByField === "object"
    ? payload.errorsByField
    : {};
  const out = [];
  const seen = new Set();

  for (const [field, message] of Object.entries(byField)) {
    const text = String(message || "").trim();
    if (!text) continue;
    seen.add(text);
    out.push({ code, field, message: text, hint: hintFor(field, text) });
  }

  for (const item of errors) {
    if (item && typeof item === "object") {
      const field = item.field || item.path || "";
      const text = String(item.message || "").trim();
      out.push({
        code: item.code || code,
        field,
        message: text,
        hint: item.hint || hintFor(field, text),
      });
      continue;
    }
    const text = String(item || "").trim();
    if (!text || seen.has(text)) continue;

    // الشكل "[a.b.c]: الرسالة" — نفصل المسار عن الرسالة
    const bracket = text.match(/^\[([^\]]+)\]\s*:\s*([\s\S]+)$/);
    if (bracket) {
      const field = bracket[1].trim();
      const message = bracket[2].trim();
      out.push({ code, field, message, hint: hintFor(field, message) });
      continue;
    }

    out.push({ code, field: "", message: text, hint: hintFor("", text) });
  }

  return out;
};

/** يضيف الشكل الموحّد إلى الردود التي تحتوي على errors فقط. */
const withFieldErrors = (extra, fallbackCode) => {
  if (!extra || typeof extra !== "object") return extra;
  if (!Array.isArray(extra.errors)) return extra;
  const errors = normalizeFieldErrors(extra, fallbackCode);
  return {
    ...extra,
    errors,
    errorsByField:
      extra.errorsByField && typeof extra.errorsByField === "object"
        ? extra.errorsByField
        : errors.reduce((acc, error) => {
            if (error.field && !(error.field in acc)) acc[error.field] = error.message;
            return acc;
          }, {}),
  };
};

/**
 * أخطاء Mongoose → الشكل الموحّد.
 * تأخذ خريطة { path → message } وتُرجع مصفوفة { code, field, message, hint }.
 */
const fromMongooseErrors = (errorsByField, code = "VALIDATION_ERROR") =>
  Object.entries(errorsByField || {}).map(([field, message]) => {
    const text = String(message || "").trim();
    const normalizedField = field === "root" ? "" : field;
    return {
      code,
      field: normalizedField,
      message: text,
      hint: hintFor(normalizedField, text),
    };
  });

module.exports = {
  normalizeFieldErrors,
  withFieldErrors,
  fromMongooseErrors,
  hintFor,
  DEFAULT_HINT,
};
