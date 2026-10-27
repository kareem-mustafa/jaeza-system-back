const { z } = require("zod");

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const OBJECT_ID_LENGTH = 24;

const isMissing = (value) => value === undefined || value === null;
const isSchema = (value) => typeof value?.safeParse === "function";

const forms = (feminine = false) => ({
  required: feminine ? "مطلوبة" : "مطلوب",
  mustBe: feminine ? "يجب أن تكون" : "يجب أن يكون",
  invalid: feminine ? "غير صالحة" : "غير صالح",
  tooShort: feminine ? "قصيرة" : "قصير",
  tooLong: feminine ? "طويلة" : "طويل",
});
const M = forms(false);
const F = forms(true);

const countAr = (n, [one, two, few, many]) => {
  if (n === 1) return one;
  if (n === 2) return two;
  return `${n} ${n <= 10 ? few : many}`;
};

const CHARS = ["حرف واحد", "حرفين", "أحرف", "حرفاً"];
const ITEMS = ["عنصر واحد", "عنصرين", "عناصر", "عنصراً"];
const DIGITS = ["رقم واحد", "رقمين", "أرقام", "رقماً"];

const typeLabel = (input) => {
  if (Array.isArray(input)) return "مصفوفة";
  switch (typeof input) {
    case "string":
      return "نص";
    case "number":
      return "رقم";
    case "boolean":
      return "قيمة منطقية (true/false)";
    case "object":
      return "كائن (object)";
    default:
      return typeof input;
  }
};

const shorten = (text, max = 40) =>
  text.length > max ? `${text.slice(0, max)}…` : text;

const sentValue = (input) =>
  ["string", "number", "boolean"].includes(typeof input)
    ? ` (القيمة المُرسلة: "${shorten(String(input))}")`
    : "";

const requiredError = (requiredMsg, typeMsg) => (issue) => {
  if (isMissing(issue?.input)) return requiredMsg;
  return typeMsg
    ? `${typeMsg} (تم إرسال ${typeLabel(issue.input)})`
    : requiredMsg;
};

// رسالة لحقول الأرقام فقط: تميّز الحروف داخل الرقم عن الطول الخاطئ (دون عرض القيمة)
const digitsError = (label, length, fallback) => (issue) => {
  const value = String(issue?.input ?? "");
  if (!/^\d+$/.test(value)) {
    return `${label} يجب أن يتكوّن من أرقام إنجليزية (0-9) فقط، بدون مسافات أو حروف أو رموز`;
  }
  if (value.length !== length) {
    return `${label} يجب أن يتكوّن من ${countAr(length, DIGITS)} بالضبط (المُرسل ${countAr(value.length, DIGITS)})`;
  }
  return fallback ?? `${label} غير صالح`;
};

const lengthOf = (issue) => String(issue?.input ?? "").length;

const nonEmptyString = (label, second, third) => {
  const hasMsg = typeof second === "string";
  const opts = (hasMsg || second === undefined ? third : second) ?? {};
  const {
    min = 1,
    minMsg,
    emptyMsg,
    max,
    maxMsg,
    trim = true,
    feminine = false,
  } = opts;
  const f = forms(feminine);

  const requiredMsg = hasMsg ? second : `${label} ${f.required}`;
  const typeMsg = `${label} ${f.mustBe} نصاً`;

  let schema = z.string({ error: requiredError(requiredMsg, typeMsg) });
  if (trim) schema = schema.trim();

  if (min > 0) {
    const message =
      minMsg ??
      (min === 1
        ? (emptyMsg ?? requiredMsg)
        : (issue) =>
            `${label} ${f.tooShort} جداً: الحد الأدنى ${countAr(min, CHARS)} والمُرسل ${countAr(lengthOf(issue), CHARS)}`);
    schema = schema.min(min, { error: message, abort: true });
  }

  if (max !== undefined) {
    schema = schema.max(max, {
      error:
        maxMsg ??
        ((issue) =>
          `${label} ${f.tooLong} جداً: الحد الأقصى ${countAr(max, CHARS)} والمُرسل ${countAr(lengthOf(issue), CHARS)}`),
    });
  }

  return schema;
};

const textField = (label, max = 255) =>
  z
    .string({
      error: requiredError(`${label} ${M.required}`, `${label} ${M.mustBe} نصاً`),
    })
    .trim()
    .max(max, {
      error: (issue) =>
        `${label} ${M.tooLong} جداً: الحد الأقصى ${countAr(max, CHARS)} والمُرسل ${countAr(lengthOf(issue), CHARS)}`,
    });

const enumOf = (values, label, feminine = false) => {
  const f = forms(feminine);
  const requiredMsg = `${label} ${f.required}`;
  return z.enum(values, {
    error: (issue) =>
      isMissing(issue?.input)
        ? requiredMsg
        : `${label} ${f.invalid}${sentValue(issue.input)}، القيم المسموحة: ${values.join("، ")}`,
  });
};

// نص رقمي يتحوّل إلى رقم قبل الفاليديشن، والنص الفاضي يُعامل كأنه غير مُرسل
const NUMERIC_STRING = /^-?\d+(\.\d+)?$/;

const coerceNumberInput = (value) => {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (trimmed === "") return undefined;
  return NUMERIC_STRING.test(trimmed) ? Number(trimmed) : value;
};

const numberField = (label, requiredMsg = `${label} ${M.required}`, opts = {}) => {
  const { min, minMsg, max, maxMsg, int = false } = opts;
  let schema = z.number({
    error: requiredError(requiredMsg, `${label} ${M.mustBe} رقماً`),
  });
  if (int) {
    schema = schema.int({
      error: (issue) =>
        `${label} ${M.mustBe} رقماً صحيحاً بدون كسور${sentValue(issue?.input)}`,
    });
  }
  if (min !== undefined) {
    schema = schema.min(min, {
      error:
        minMsg ??
        ((issue) =>
          `${label} أقل من الحد الأدنى المسموح (${min})${sentValue(issue?.input)}`),
    });
  }
  if (max !== undefined) {
    schema = schema.max(max, {
      error:
        maxMsg ??
        ((issue) =>
          `${label} أكبر من الحد الأقصى المسموح (${max})${sentValue(issue?.input)}`),
    });
  }
  return z.preprocess(coerceNumberInput, schema);
};

const boolField = (label, requiredMsg = `${label} ${F.required}`) =>
  z.boolean({
    error: requiredError(requiredMsg, `${label} ${F.mustBe} true أو false`),
  });

const arrayField = (label, ...args) => {
  const hasMsg = !isSchema(args[0]);
  const requiredMsg = (hasMsg ? args[0] : undefined) ?? `${label} ${F.required}`;
  const element = hasMsg ? args[1] : args[0];
  const { min, minMsg, max, maxMsg } = (hasMsg ? args[2] : args[1]) ?? {};

  const sentCount = (issue) =>
    Array.isArray(issue?.input)
      ? ` (المُرسل ${countAr(issue.input.length, ITEMS)})`
      : "";

  let schema = z.array(element, {
    error: requiredError(requiredMsg, `${label} ${F.mustBe} مصفوفة (قائمة)`),
  });
  if (min !== undefined) {
    schema = schema.min(min, {
      error:
        minMsg ??
        ((issue) =>
          `${label} ${F.mustBe} تحتوي على ${countAr(min, ITEMS)} على الأقل${sentCount(issue)}`),
    });
  }
  if (max !== undefined) {
    schema = schema.max(max, {
      error:
        maxMsg ??
        ((issue) =>
          `${label} يجب ألا تتجاوز ${countAr(max, ITEMS)}${sentCount(issue)}`),
    });
  }
  return schema;
};

const isValidDate = (value) => {
  if (Number.isNaN(Date.parse(value))) return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return true;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

const dateField = (label, requiredMsg = `${label} ${M.required}`) =>
  z
    .string({
      error: requiredError(
        requiredMsg,
        `${label} ${M.mustBe} نصاً بصيغة YYYY-MM-DD`,
      ),
    })
    .trim()
    .min(1, { error: requiredMsg, abort: true })
    .refine(isValidDate, {
      error: (issue) =>
        `${label} ${M.invalid}${sentValue(issue?.input)}، الصيغة المطلوبة YYYY-MM-DD (مثال: 2026-09-30)`,
    })
    .transform((value) => new Date(value));

const objectIdField = (label) =>
  z
    .string({
      error: requiredError(`${label} ${M.required}`, `${label} ${M.mustBe} نصاً`),
    })
    .trim()
    .min(1, { error: `${label} ${M.required}`, abort: true })
    .regex(OBJECT_ID_REGEX, {
      error: (issue) =>
        `${label} ${M.invalid}: يجب أن يتكوّن من ${OBJECT_ID_LENGTH} خانة (أرقام 0-9 وحروف a-f فقط)، والمُرسل ${lengthOf(issue)} خانة`,
    })
    .toLowerCase();

const QUARTILES = ["q1", "q2", "q3", "q4", "other"];
const JOURNAL_ROLES = ["باحث اول", "باحث مراسل", "غير ذلك"];

// أرقام صحيحة فقط (المقارنة بين أرقام الصفحات بمنطق خاص بدلاً من الإكراه)
const DIGITS_ONLY = /^\d+$/;

const PAGE_RANGE_MESSAGE =
  "رقم الصفحة الابتدائية يجب أن يكون أصغر من أو يساوي رقم الصفحة النهائية";

// تتم المقارنة فقط إذا كانت القيمتان رقمين صريحين؛ وإذا احتوتانا على حروف (مثل e1234) نتجاهلها
const isInvalidPageRange = (from, to) => {
  const fromValue = String(from ?? "").trim();
  const toValue = String(to ?? "").trim();
  return (
    DIGITS_ONLY.test(fromValue) &&
    DIGITS_ONLY.test(toValue) &&
    Number(fromValue) > Number(toValue)
  );
};

// فحص نطاق الصفحات كـ superRefine، ويظهر الخطأ على pageCountTo
const validatePageRange = (data, ctx) => {
  if (isInvalidPageRange(data.pageCountFrom, data.pageCountTo)) {
    ctx.addIssue({
      code: "custom",
      message: PAGE_RANGE_MESSAGE,
      path: ["pageCountTo"],
    });
  }
};

// رابط http/https صالح؟
const isHttpUrl = (value) => {
  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
};

// رابط اختياري (يقبل نص فاضي أو رابط كامل)
const optionalUrl = (label) =>
  z
    .string({ error: `${label} يجب أن يكون نصاً` })
    .trim()
    .max(2048, { error: `${label} طويل جداً (الحد الأقصى 2048 حرفاً)` })
    .refine((value) => value === "" || isHttpUrl(value), {
      error: `${label} غير صالح، يجب أن يكون رابطاً كاملاً يبدأ بـ http:// أو https://`,
    })
    .optional();

// تاريخ اختياري (النص الفاضي يُعامل كأنه لم يُرسل)
const optionalDate = (label) =>
  z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.coerce
      .date({ error: `${label} غير صالح، الصيغة المطلوبة YYYY-MM-DD` })
      .optional(),
  );

// سبب اختياري بحد أقصى 1000 حرف
const reasonSchema = textField("السبب", 1000).optional();

// إذا كانت الحالة "rejected" فيكون السبب إجباريًا
const withRejectionReason = (schema, message) =>
  schema.refine(
    (data) => data.status !== "rejected" || Boolean(data.reason?.trim?.()),
    { message, path: ["reason"] },
  );

// حالة الطلب كـ enum
const applicationStatusEnum = (values) => enumOf(values, "حالة الطلب", true);

// تصنيف WOS أو Scopus (مفعّل أو لا + الربع)
const classificationSchema = (quartileField, label) =>
  z
    .object({
      active: boolField("قيمة 'نشط'").optional(),
      [quartileField]: enumOf(QUARTILES, `تصنيف ${label}`).optional(),
    })
    .optional();

module.exports = {
  OBJECT_ID_REGEX,
  CHARS,
  ITEMS,
  DIGITS,
  digitsError,
  nonEmptyString,
  textField,
  enumOf,
  numberField,
  boolField,
  arrayField,
  dateField,
  objectIdField,
  QUARTILES,
  JOURNAL_ROLES,
  PAGE_RANGE_MESSAGE,
  isInvalidPageRange,
  validatePageRange,
  optionalUrl,
  optionalDate,
  reasonSchema,
  withRejectionReason,
  applicationStatusEnum,
  classificationSchema,
};