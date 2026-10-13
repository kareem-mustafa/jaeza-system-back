// Middleware بيفحص body/query/params بـ Zod schema، ولو فيه خطأ بيمسح الملفات المرفوعة ويرجّع 400 بالأخطاء بالعربي،
// ولو سليم بيستبدل البيانات بالنسخة المنضّفة (من غير الحقول الزايدة).

const fs = require("fs");
const { z } = require("zod");

// رسائل Zod بالعربي
z.config(z.locales.ar());

const VALID_SOURCES = ["body", "query", "params"];

const ROOT_TYPE_MESSAGE =
  "البيانات المرسلة غير صالحة، يجب إرسال كائن (JSON object)";

/* كل الملفات المرفوعة في الطلب (multer: array أو object أو ملف واحد) */
const getUploadedFiles = (req) => {
  if (Array.isArray(req.files)) return req.files;
  if (req.files && typeof req.files === "object") {
    return Object.values(req.files).flat();
  }
  return req.file ? [req.file] : [];
};

/* مسح الملفات المرفوعة (بيتنادى لما الفحص يفشل عشان مفيش ملفات يتيمة) */
const cleanupRequestFiles = (req) => {
  for (const file of getUploadedFiles(req)) {
    if (file?.path) fs.promises.unlink(file.path).catch(() => {});
  }
};

/* مسار الحقل كنص: ["a", 0, "b"] → "a.0.b" */
const pathToField = (path) => path.map(String).join(".");

/*
 * تحويل أخطاء Zod لشكل الرد:
 *  - errors: قائمة نصية لكل الأخطاء
 *  - errorsByField: أول خطأ لكل حقل
 *  - global: أخطاء مش تابعة لحقل معيّن
 */
const formatZodError = (error) => {
  const errors = [];
  const errorsByField = Object.create(null);
  const globalErrors = [];

  for (const issue of error.issues) {
    if (issue.path.length === 0) {
      const message =
        issue.code === "invalid_type" ? ROOT_TYPE_MESSAGE : issue.message;
      errors.push(message);
      if (!globalErrors.includes(message)) globalErrors.push(message);
      continue;
    }

    const field = pathToField(issue.path);
    errors.push(`[${field}]: ${issue.message}`);
    if (!(field in errorsByField)) errorsByField[field] = issue.message;
  }

  return { errors, errorsByField, global: globalErrors };
};

/* رسالة واحدة ملخصة: الخطأ نفسه لو واحد، أو عدد الأخطاء */
const buildSummaryMessage = ({ errors }) =>
  errors.length === 1
    ? errors[0].replace(/^\[[^\]]*\]:\s*/, "")
    : `بيانات غير صالحة (${errors.length} أخطاء)`;

/*
 * بيحدد هنفحص أنهي جزء من الطلب:
 * لو اتحدد صراحة يبقى هو، ولو كل حقول الـ schema موجودة في params يبقى params، وغير كده body.
 */
const resolveSource = (schema, explicitSource, req) => {
  if (explicitSource) return explicitSource;
  const keys = schema?.shape ? Object.keys(schema.shape) : [];
  const params = req.params ?? {};
  return keys.length > 0 && keys.every((key) => key in params)
    ? "params"
    : "body";
};

/**
 * @param {import("zod").ZodType} schema
 * @param {"body" | "query" | "params"} [explicitSource]
 */
const validate = (schema, explicitSource) => {
  if (explicitSource && !VALID_SOURCES.includes(explicitSource)) {
    throw new Error(
      `validate: source غير صالح "${explicitSource}" (المسموح: ${VALID_SOURCES.join(", ")})`,
    );
  }

  return async (req, res, next) => {
    const source = resolveSource(schema, explicitSource, req);
    const input = req[source] ?? {};

    let result;
    try {
      result = await schema.safeParseAsync(input);
    } catch (error) {
      cleanupRequestFiles(req);
      return next(error);
    }

    if (!result.success) {
      cleanupRequestFiles(req);
      const formatted = formatZodError(result.error);
      return res.status(400).json({
        success: false,
        message: buildSummaryMessage(formatted),
        ...formatted,
      });
    }

    // req.query في Express 5 للقراءة فقط، فبنعرّفه من جديد بدل ما نكتب عليه
    if (source === "query") {
      Object.defineProperty(req, "query", {
        value: result.data,
        writable: true,
        configurable: true,
      });
    } else {
      req[source] = result.data;
    }
    next();
  };
};

module.exports = validate;
module.exports.formatZodError = formatZodError;
module.exports.buildSummaryMessage = buildSummaryMessage;
module.exports.cleanupRequestFiles = cleanupRequestFiles;