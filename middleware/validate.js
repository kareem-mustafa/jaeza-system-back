// Middleware بيفحص body/query/params بـ Zod schema. لو فيه خطأ بيمسح الملفات المرفوعة
// ويرجّع 400 بالأخطاء بالعربي، ولو سليم بيستبدل البيانات بالنسخة المنضّفة (من غير الحقول الزايدة).

const fs = require("fs");
const { z } = require("zod");
// هينت الحقل من مصدر القواعد الوحيد (config/formRules.js): نفس المصدر اللي الفرونت بيقرا منه،
// فالهينت في الرد بيبقى نفس اللي في الـ metadata.
const { hintForField, GLOBAL_ERRORS } = require("../config/formRules");

// رسائل Zod بالعربي
z.config(z.locales.ar());

const VALID_SOURCES = ["body", "query", "params"];

const ROOT_TYPE_MESSAGE = "يُرجى التأكد من صحة البيانات المُرسلة ثم إعادة المحاولة.";

// ───────── الملفات المرفوعة ─────────

// كل الملفات المرفوعة في الطلب (multer: array أو object أو ملف واحد)
const getUploadedFiles = (req) => {
  if (Array.isArray(req.files)) return req.files;
  if (req.files && typeof req.files === "object") return Object.values(req.files).flat();
  return req.file ? [req.file] : [];
};

// بيتنادى لما الفحص يفشل عشان مفيش ملفات يتيمة (من غير انتظار، والفشل بيتتجاهل)
const cleanupRequestFiles = (req) => {
  for (const file of getUploadedFiles(req)) {
    if (file?.path) fs.promises.unlink(file.path).catch(() => {});
  }
};

// ───────── تنسيق الأخطاء ─────────

// ["a", 0, "b"] → "a.0.b"
const pathToField = (path) => path.map(String).join(".");

const HINTS_BY_CODE = {
  invalid_type: "يُرجى التأكد من إدخال قيمة من النوع الصحيح.",
  too_small: "يُرجى إدخال قيمة في حدود الحد الأدنى المسموح.",
  too_big: "يُرجى إدخال قيمة في حدود الحد الأقصى المسموح.",
  invalid_format: "يُرجى التأكد من صيغة القيمة (رابط/بريد/تاريخ...).",
  invalid_value: "يُرجى اختيار قيمة من القيم المتاحة.",
  invalid_union: "يُرجى إدخال قيمة تطابق إحدى الصيغ المسموحة.",
  unrecognized_keys: "يُرجى إزالة الحقل غير المعروف من البيانات المرسلة.",
  custom: "يُرجى تصحيح القيمة حسب وصف الخطأ ثم إعادة المحاولة.",
};

// نوع القيمة اللي فشلت (array/string/number): Zod 4 بيسميه origin، والإصدارات القديمة type
const issueKind = (issue) => issue.origin ?? issue.type;

const hintForFormat = (issue) => {
  if (issue.format === "url") return "يُرجى كتابة رابط كامل يبدأ بـ http:// أو https://.";
  if (issue.format === "date") return "يُرجى استخدام صيغة YYYY-MM-DD، مثال: 2026-09-30.";
  return `يُرجى التأكد من صيغة ${issue.format || "القيمة"}.`;
};

// تلميح عربي مشتق من تفاصيل خطأ Zod — الباك هو مصدره والفرونت بيعرضه كما هو
const hintForIssue = (issue, field = "") => {
  // هينت مخصّص من المخطط (مثل الحالات المسموحة لدور معيّن) له الأولوية.
  if (issue.hint) return issue.hint;
  // هينت الحقل المحدد من مصدر القواعد (الأدق: بيوضح الصح + مثال)
  const specific = field ? hintForField(field, issue.message) : "";
  if (specific) return specific;

  switch (issue.code) {
    case "too_small":
      return issueKind(issue) === "array"
        ? `يُرجى إضافة ما لا يقل عن ${issue.minimum} من العناصر.`
        : `يُرجى إدخال قيمة لا تقل عن ${issue.minimum}.`;
    case "too_big":
      return issueKind(issue) === "array"
        ? `يُرجى ألا يتجاوز عدد العناصر ${issue.maximum}.`
        : `يُرجى إدخال قيمة لا تزيد عن ${issue.maximum}.`;
    case "invalid_value":
      return issue.values?.length
        ? `يُرجى اختيار واحدة من: ${issue.values.join("، ")}.`
        : HINTS_BY_CODE.invalid_value;
    case "invalid_format":
      return hintForFormat(issue);
    case "invalid_type":
      const ARABIC_TYPES = { string: "نص", number: "رقم", array: "قائمة", boolean: "قيمة منطقية", object: "بيانات" };
      const kind = ARABIC_TYPES[issue.expected];
      return kind ? `يُرجى إدخال قيمة صحيحة (${kind}).` : "يُرجى إدخال قيمة صحيحة.";
    default:
      return HINTS_BY_CODE[issue.code] || "يُرجى مراجعة قيمة الحقل وإعادة المحاولة.";
  }
};

const issueCode = (issue) => `VALIDATION_${String(issue.code || "ERROR").toUpperCase()}`;

/*
 * شكل الرد الموحّد:
 *  - errors: [{ code, field, message, hint }] لكل الأخطاء مرة واحدة
 *  - errorsByField / global: توافق خلفي مع أي عميل قديم
 */
const formatZodError = (error) => {
  const errors = [];
  const errorsByField = Object.create(null);
  const globalErrors = [];

  for (const issue of error.issues) {
    // خطأ على الجذر (مفيش حقل محدد)
    if (issue.path.length === 0) {
      const message = issue.code === "invalid_type" ? ROOT_TYPE_MESSAGE : issue.message;
      errors.push({ code: "VALIDATION_ERROR", field: "", message, hint: hintForIssue(issue, "") });
      if (!globalErrors.includes(message)) globalErrors.push(message);
      continue;
    }

    const field = pathToField(issue.path);
    errors.push({ code: issueCode(issue), field, message: issue.message, hint: hintForIssue(issue, field) });
    if (!(field in errorsByField)) errorsByField[field] = issue.message;
  }

  return { errors, errorsByField, global: globalErrors };
};

// رسالة واحدة ملخصة: الخطأ نفسه لو واحد، أو عدد الأخطاء
const buildSummaryMessage = ({ errors }) =>
  errors.length === 1
    ? String(errors[0]?.message || errors[0]).replace(/^\[[^\]]*\]:\s*/, "")
    : "البيانات المُرسلة غير صالحة، يُرجى مراجعة الأخطاء الموضحة أدناه.";

// ───────── الـ middleware ─────────

/*
 * بيحدد هنفحص أنهي جزء من الطلب: اللي اتحدد صراحة، أو params لو كل حقول الـ schema
 * موجودة فيه، وغير كده body. (مفاتيح الـ schema بتتحسب مرة واحدة وقت الإنشاء)
 */
const makeSourceResolver = (schema, explicitSource) => {
  if (explicitSource) return () => explicitSource;

  const keys = schema?.shape ? Object.keys(schema.shape) : [];
  return (req) => {
    const params = req.params ?? {};
    return keys.length > 0 && keys.every((key) => key in params) ? "params" : "body";
  };
};

// req.query في Express 5 للقراءة فقط، فبنعرّفه من جديد بدل ما نكتب عليه
const assignParsed = (req, source, data) => {
  if (source === "query") {
    Object.defineProperty(req, "query", { value: data, writable: true, configurable: true });
  } else {
    req[source] = data;
  }
};

/**
 * @param {import("zod").ZodType} schema
 * @param {"body" | "query" | "params"} [explicitSource]
 */
const validate = (schema, explicitSource) => {
  if (explicitSource && !VALID_SOURCES.includes(explicitSource)) {
    throw new Error(`validate: source غير صالح "${explicitSource}" (المسموح: ${VALID_SOURCES.join(", ")})`);
  }
  // مخططات التقديرية تُبنى لكل طلب حسب دور المتصل، فالـ schema قد يكون دالة.
  const resolveSchema = typeof schema === "function" ? schema : () => schema;
  const resolveSource = makeSourceResolver(
    typeof schema === "function" ? null : schema,
    explicitSource,
  );

  return async (req, res, next) => {
    const source = resolveSource(req);

    let result;
    try {
      result = await resolveSchema(req).safeParseAsync(req[source] ?? {});
    } catch (error) {
      cleanupRequestFiles(req);
      return next(error);
    }

    if (!result.success) {
      cleanupRequestFiles(req);
      const formatted = formatZodError(result.error);
      const firstError = formatted.errors[0];
      return res.status(400).json({
        success: false,
        message: buildSummaryMessage(formatted),
        code: "VALIDATION_ERROR",
        field: firstError?.field ?? "",
        hint: firstError?.hint || GLOBAL_ERRORS.VALIDATION_ERROR.hint,
        ...formatted,
      });
    }

    assignParsed(req, source, result.data);
    next();
  };
};

module.exports = validate;
module.exports.formatZodError = formatZodError;
module.exports.buildSummaryMessage = buildSummaryMessage;
module.exports.cleanupRequestFiles = cleanupRequestFiles;