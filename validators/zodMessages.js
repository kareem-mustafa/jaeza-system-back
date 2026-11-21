const { z } = require("zod");

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const OBJECT_ID_LENGTH = 24;

const isMissing = (value) => value === undefined || value === null;
const isSchema = (value) => typeof value?.safeParse === "function";

// نصوص موحّدة: رسالة ودودة تبدأ بـ«يُرجى» وتنتهي بنقطة.
const requiredText = (label) => `يُرجى إدخال ${label}.`;
const typeText = (label, kind) => `يُرجى إدخال ${label} ${kind}.`;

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
      return "قيمة منطقية";
    case "object":
      return "كائن";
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
    return `يُرجى إدخال ${label} بأرقام إنجليزية (0-9) فقط.`;
  }
  if (value.length !== length) {
    return `يُرجى إدخال ${label} مكوّنًا من ${countAr(length, DIGITS)} بالضبط.`;
  }
  return fallback ?? `يُرجى إدخال ${label} بشكل صحيح.`;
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
  } = opts;

  const requiredMsg = hasMsg ? second : requiredText(label);
  const typeMsg = typeText(label, "كنص");

  let schema = z.string({ error: requiredError(requiredMsg, typeMsg) });
  if (trim) schema = schema.trim();

  if (min > 0) {
    const message =
      minMsg ??
      (min === 1
        ? (emptyMsg ?? requiredMsg)
        : `يُرجى ألا يقل ${label} عن ${countAr(min, CHARS)}.`);
    schema = schema.min(min, { error: message, abort: true });
  }

  if (max !== undefined) {
    schema = schema.max(max, {
      error: maxMsg ?? `يُرجى ألا يزيد ${label} عن ${countAr(max, CHARS)}.`,
    });
  }

  return schema;
};

const textField = (label, max = 255) =>
  z
    .string({
      error: requiredError(requiredText(label), typeText(label, "كنص")),
    })
    .trim()
    .max(max, {
      error: `يُرجى ألا يزيد ${label} عن ${countAr(max, CHARS)}.`,
    });

const ENUM_VALUE_LABELS = { international: "دولي", local: "محلي", chapter: "فصل من كتاب", review: "مراجعة", q1: "Q1", q2: "Q2", q3: "Q3", q4: "Q4", other: "أخرى" };
const enumValueLabel = (value) => ENUM_VALUE_LABELS[value] || value;

const enumOf = (values, label) => {
  const requiredMsg = `يُرجى اختيار ${label}.`;
  return z.enum(values, {
    error: (issue) =>
      isMissing(issue?.input)
        ? requiredMsg
        : `يُرجى اختيار ${label} من القيم المتاحة: ${values.map(enumValueLabel).join("، ")}.`,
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

const numberField = (label, requiredMsg = requiredText(label), opts = {}) => {
  const { min, minMsg, max, maxMsg, int = false } = opts;
  let schema = z.number({
    error: requiredError(requiredMsg, typeText(label, "كرقم")),
  });
  if (int) {
    schema = schema.int({
      error: `يُرجى إدخال ${label} كرقم صحيح بدون كسور.`,
    });
  }
  if (min !== undefined) {
    schema = schema.min(min, {
      error: minMsg ?? `يُرجى ألا يقل ${label} عن ${min}.`,
    });
  }
  if (max !== undefined) {
    schema = schema.max(max, {
      error: maxMsg ?? `يُرجى ألا يزيد ${label} عن ${max}.`,
    });
  }
  return z.preprocess(coerceNumberInput, schema);
};

const boolField = (label, requiredMsg = requiredText(label)) =>
  z.boolean({
    error: requiredError(requiredMsg, typeText(label, "بقيمة «نعم» أو «لا»")),
  });

const arrayField = (label, ...args) => {
  const hasMsg = !isSchema(args[0]);
  const requiredMsg = (hasMsg ? args[0] : undefined) ?? `يُرجى إضافة ${label}.`;
  const element = hasMsg ? args[1] : args[0];
  const { min, minMsg, max, maxMsg } = (hasMsg ? args[2] : args[1]) ?? {};

  let schema = z.array(element, {
    error: requiredError(requiredMsg, typeText(label, "كقائمة")),
  });
  if (min !== undefined) {
    schema = schema.min(min, {
      error: minMsg ?? `يُرجى إضافة ${countAr(min, ITEMS)} على الأقل إلى ${label}.`,
    });
  }
  if (max !== undefined) {
    schema = schema.max(max, {
      error: maxMsg ?? `يُرجى ألا يزيد ${label} عن ${countAr(max, ITEMS)}.`,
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

const dateField = (label, requiredMsg = requiredText(label)) =>
  z
    .string({
      error: requiredError(
        requiredMsg,
        typeText(label, "كنص بصيغة YYYY-MM-DD"),
      ),
    })
    .trim()
    .min(1, { error: requiredMsg, abort: true })
    .refine(isValidDate, {
      error: `يُرجى إدخال ${label} بصيغة صحيحة YYYY-MM-DD (مثال: 2026-09-30).`,
    })
    .transform((value) => new Date(value));

const objectIdField = (label) =>
  z
    .string({
      error: requiredError(requiredText(label), typeText(label, "كنص")),
    })
    .trim()
    .min(1, { error: requiredText(label), abort: true })
    .regex(OBJECT_ID_REGEX, {
      error: "يُرجى اختيار العنصر الصحيح من القائمة.",
    })
    .toLowerCase();

const QUARTILES = ["q1", "q2", "q3", "q4", "other"];
const JOURNAL_ROLES = ["باحث اول", "باحث مراسل", "غير ذلك"];

// أرقام صحيحة فقط (المقارنة بين أرقام الصفحات بمنطق خاص بدلاً من الإكراه)
const DIGITS_ONLY = /^\d+$/;

const PAGE_RANGE_MESSAGE =
  "يُرجى التأكد من أن رقم الصفحة الابتدائية لا يتجاوز رقم الصفحة النهائية.";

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
    .string({ error: typeText(label, "كنص") })
    .trim()
    .max(2048, { error: `يُرجى ألا يزيد ${label} عن 2048 حرفًا.` })
    .refine((value) => value === "" || isHttpUrl(value), {
      error: `يُرجى إدخال ${label} كرابط كامل يبدأ بـ http:// أو https://.`,
    })
    .optional();

// تاريخ اختياري (النص الفاضي يُعامل كأنه لم يُرسل)
const optionalDate = (label) =>
  z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.coerce
      .date({ error: `يُرجى إدخال ${label} بصيغة صحيحة YYYY-MM-DD.` })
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
      active: boolField("حالة التفعيل").optional(),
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