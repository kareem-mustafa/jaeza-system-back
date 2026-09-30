
const { z } = require("zod");

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

/** الحقل مش موجود ولا null. */
const isMissing = (value) => value === undefined || value === null;

/**
 * دالة `error` لـZod v4 تفصل بين "الحقل مش موجود" و"نوع الحقل غلط".
 *
 * @param {string} requiredMsg رسالة لو الحقل مش مبعوت أصلاً.
 * @param {string} [typeMsg] رسالة لو الحقل موجود بس نوعه غلط (اختياري).
 * @returns {(issue: { input?: unknown }) => string}
 */
const requiredError = (requiredMsg, typeMsg) => (issue) =>
  isMissing(issue?.input) ? requiredMsg : typeMsg || requiredMsg;

/**
 * نفس `requiredError` بس بيقبل رسالة واحدة للحالتين.
 * مفيد لما "مطلوب" و"يجب أن يكون نصاً" نفس الكلام للمستخدم.
 */
const typeError = (message) => () => message;

/**
 * نص إجباري (لازم يكون موجود وغير فاضي) مع تحقق الطول اختياري.
 *
 * @param {string} label اسم الحقل بالعربي (مثال: "اسم المستخدم").
 * @param {string} requiredMsg رسالة الإلزام لو الحقل مش مبعوت.
 * @param {object} [opts]
 * @param {number} [opts.min=1] أقل عدد أحرف (0 لإلغاء الحد الأدنى).
 * @param {string} [opts.minMsg] رسالة عند قلة الأحرف.
 * @param {string} [opts.emptyMsg] رسالة لو النص فاضي (default: requiredMsg).
 *   مفيد في التعديل: "الاسم لا يمكن أن يكون فارغاً".
 * @param {number} [opts.max] أقصى عدد أحرف.
 * @param {string} [opts.maxMsg] رسالة عند زيادة الأحرف.
 * @param {boolean} [opts.trim=true] نعمل trim قبل باقي الفاليديشن.
 */
const nonEmptyString = (label, requiredMsg, opts = {}) => {
  const { min = 1, minMsg, emptyMsg, max, maxMsg, trim = true } = opts;
  let schema = z.string({
    error: requiredError(requiredMsg, `${label} يجب أن يكون نصاً`),
  });
  if (trim) schema = schema.trim();
  if (min > 0) {
    const message =
      minMsg ??
      (min === 1
        ? (emptyMsg ?? requiredMsg)
        : `${label} قصير جداً (الحد الأدنى ${min} أحرف)`);
    schema = schema.min(min, { error: message, abort: true });
  }
  if (max !== undefined) {
    schema = schema.max(
      max,
      maxMsg ?? `${label} طويل جداً (الحد الأقصى ${max} حرفاً)`,
    );
  }
  return schema;
};

/**
 * نص عادي (مسموح يكون فاضي) مع حد أقصى للطول. بنستخدمه للحقول الاختيارية.
 */
const textField = (label, max = 255) =>
  z
    .string({ error: `${label} يجب أن يكون نصاً` })
    .trim()
    .max(max, `${label} طويل جداً (الحد الأقصى ${max} حرفاً)`);

/**
 * قيمة من قائمة ثابتة (enum) برسالة عربية توضح القيم المسموحة.
 * في v4 الـ`errorMap` بقى متجاهل، والـ`error` هو الصح.
 *
 * @param {readonly string[]} values القيم المسموحة.
 * @param {string} label اسم الحقل بالعربي (مثال: "حالة الطلب").
 * @param {boolean} [feminine=false] لو الاسم مؤنث ("مطلوبة"/"غير صالحة").
 */
const enumOf = (values, label, feminine = false) => {
  const requiredMsg = `${label} ${feminine ? "مطلوبة" : "مطلوب"}`;
  const invalidMsg = `${label} ${feminine ? "غير صالحة" : "غير صالح"}، القيم المسموحة: ${values.join("، ")}`;
  return z.enum(values, {
    error: (issue) => (isMissing(issue?.input) ? requiredMsg : invalidMsg),
  });
};

/**
 * رقم برسالة عربية.
 *
 * @param {string} label
 * @param {string} [requiredMsg]
 * @param {object} [opts] { min, minMsg, max, maxMsg, int }
 */
const numberField = (label, requiredMsg = `${label} مطلوب`, opts = {}) => {
  const { min, minMsg, max, maxMsg, int = false } = opts;
  let schema = z.number({
    error: requiredError(requiredMsg, `${label} يجب أن يكون رقماً`),
  });
  if (int) schema = schema.int(`${label} يجب أن يكون رقماً صحيحاً بدون كسور`);
  if (min !== undefined) {
    schema = schema.min(
      min,
      minMsg ?? `${label} أقل من الحد الأدنى المسموح (${min})`,
    );
  }
  if (max !== undefined) {
    schema = schema.max(
      max,
      maxMsg ?? `${label} أكبر من الحد الأقصى المسموح (${max})`,
    );
  }
  return schema;
};

/** Boolean برسالة عربية. */
const boolField = (label, requiredMsg = `${label} مطلوبة`) =>
  z.boolean({
    error: requiredError(requiredMsg, `${label} يجب أن تكون true أو false`),
  });

/**
 * مصفوفة برسالة عربية مع حد أدنى/أقصى اختياري.
 *
 * @param {string} label مثال: "قائمة المحكّمين".
 * @param {string} [requiredMsg]
 * @param {import("zod").ZodType} element
 * @param {object} [opts] { min, minMsg, max, maxMsg }
 */
const arrayField = (label, requiredMsg = `${label} مطلوبة`, element, opts = {}) => {
  const { min, minMsg, max, maxMsg } = opts;
  let schema = z.array(element, {
    error: requiredError(requiredMsg, `${label} يجب أن تكون مصفوفة (قائمة)`),
  });
  if (min !== undefined) {
    schema = schema.min(
      min,
      minMsg ?? `${label} يجب أن تحتوي على ${min} عناصر على الأقل`,
    );
  }
  if (max !== undefined) {
    schema = schema.max(
      max,
      maxMsg ?? `${label} يجب ألا تتجاوز ${max} عناصر`,
    );
  }
  return schema;
};

/**
 * تاريخ (ISO string بيتحول لـDate) برسالة عربية.
 *
 * @param {string} label مثال: "تاريخ البداية".
 * @param {string} requiredMsg
 */
const dateField = (label, requiredMsg) =>
  z
    .string({
      error: requiredError(
        requiredMsg,
        `${label} يجب أن يكون نصاً بصيغة YYYY-MM-DD`,
      ),
    })
    .trim()
    .min(1, { error: requiredMsg, abort: true })
    .refine((val) => !Number.isNaN(Date.parse(val)), {
      message: `${label} غير صالح، الصيغة المطلوبة YYYY-MM-DD (مثال: 2026-09-30)`,
    })
    .transform((val) => new Date(val));

/**
 * معرّف MongoDB (ObjectId) — 24 خانة hex.
 *
 * @param {string} label اسم المعرّف بالعربي (مثال: "معرّف المستخدم").
 */
const objectIdField = (label) =>
  z
    .string({
      error: requiredError(`${label} مطلوب`, `${label} يجب أن يكون نصاً`),
    })
    .trim()
    .min(1, { error: `${label} مطلوب`, abort: true })
    .regex(
      OBJECT_ID_REGEX,
      `${label} غير صالح، يجب أن يتكوّن من 24 خانة (أرقام 0-9 وحروف a-f)`,
    );

module.exports = {
  OBJECT_ID_REGEX,
  requiredError,
  typeError,
  nonEmptyString,
  textField,
  enumOf,
  numberField,
  boolField,
  arrayField,
  dateField,
  objectIdField,
};