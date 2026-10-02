const fs = require("fs");
const { z } = require("zod");

// شبكة أمان: أي خطأ ملوش رسالة عربية مخصصة (مثلاً في schema جديدة) هيطلع بالعربي
// بدل الإنجليزي. الرسائل المخصصة في الـvalidators بتاخد الأولوية دايماً.
z.config(z.locales.ar());

const VALID_SOURCES = ["body", "query", "params"];

/** يرجّع كل الملفات المرفوعة (single / array / fields) في مصفوفة واحدة. */
const getUploadedFiles = (req) => {
  if (Array.isArray(req.files)) return req.files;
  if (req.files && typeof req.files === "object") {
    return Object.values(req.files).flat();
  }
  return req.file ? [req.file] : [];
};

/** يمسح الملفات المرفوعة لو الـvalidation فشل (عشان مايفضلوش يتراكموا على السيرفر). */
const cleanupRequestFiles = (req) => {
  for (const file of getUploadedFiles(req)) {
    if (file?.path) fs.promises.unlink(file.path).catch(() => {});
  }
};

/** مسار الحقل كنص. الـString() بتحمي من الـSymbol keys اللي كانت بتكسر `join`. */
const pathToField = (path) => (path.length > 0 ? path.map(String).join(".") : "root");

/**
 * لو الـbody نفسه مش object (مثلاً مفيش body، أو array، أو نص)،
 * بنرجّع رسالة واضحة بدل رسالة نوع عامة.
 */
const ROOT_TYPE_MESSAGE = "البيانات المرسلة غير صالحة، يجب إرسال كائن (JSON object)";

const formatZodError = (error) => {
  const issues = error.issues.map((issue) => ({
    field: pathToField(issue.path),
    message:
      issue.path.length === 0 && issue.code === "invalid_type"
        ? ROOT_TYPE_MESSAGE
        : issue.message,
  }));

  // `errorsByField` هو اللي بيستهلكه الفرونت: مفتاحه مسار الحقل
  // (زي `internationalResearchEvaluation.0.journalTitle`)، وقيمته أول رسالة.
  // الأخطاء على مستوى الـroot (من غير path) مالها حقل، فبتفضل في `global`.
  const errorsByField = {};
  const global = [];
  for (const { field, message } of issues) {
    if (field === "root") {
      if (!global.includes(message)) global.push(message);
    } else if (!(field in errorsByField)) {
      errorsByField[field] = message;
    }
  }

  // `errors` مصفوفة نصوص: بتفضل زي ما كانت عشان التوافق مع أي كود قديم.
  const errors = issues.map(({ field, message }) =>
    field === "root" ? message : `[${field}]: ${message}`,
  );

  return { errors, errorsByField, global };
};

/** رسالة رئيسية مفيدة: الخطأ نفسه لو واحد، أو عدد الأخطاء لو أكتر. */
const buildSummaryMessage = ({ errors }) =>
  errors.length === 1 ? errors[0].replace(/^\[[^\]]*\]:\s*/, "") : `بيانات غير صالحة (${errors.length} أخطاء)`;

/**
 * يحدد الجزء اللي هيتفحص من الـrequest.
 * - لو الـsource اتمرّر صراحةً: بنستخدمه.
 * - لو لأ: لو كل مفاتيح الـschema موجودة في req.params (زي { id } على route فيه /:id)
 *   بنفحص params، وغير كده بنفحص body (السلوك القديم).
 * ملحوظة: الاستنتاج بيعتمد على schema.shape، فلو الـschema ملفوف بـ transform/pipe
 * مرّر "params" صراحةً في الـroute.
 */
const resolveSource = (schema, explicitSource, req) => {
  if (explicitSource) return explicitSource;
  const keys = schema?.shape ? Object.keys(schema.shape) : [];
  const params = req.params ?? {};
  return keys.length > 0 && keys.every((key) => key in params) ? "params" : "body";
};

/**
 * Express middleware للتحقق باستخدام Zod.
 *
 * @param {import("zod").ZodType} schema
 * @param {"body" | "query" | "params"} [explicitSource] لو مش متحدد بيتم استنتاجه (params أو body).
 */
const validate = (schema, explicitSource) => {
  if (explicitSource && !VALID_SOURCES.includes(explicitSource)) {
    throw new Error(`validate: source غير صالح "${explicitSource}" (المسموح: ${VALID_SOURCES.join(", ")})`);
  }

  return (req, res, next) => {
    const source = resolveSource(schema, explicitSource, req);

    // لو مفيش body parser (أو body فاضي) بنعتبره {} عشان الرسائل تقول "الحقل مطلوب".
    const input = req[source] ?? (source === "body" ? {} : req[source]);
    const result = schema.safeParse(input);

    if (!result.success) {
      cleanupRequestFiles(req);
      const formatted = formatZodError(result.error);
      return res.status(400).json({
        success: false,
        message: buildSummaryMessage(formatted),
        ...formatted,
      });
    }

    // في Express 5 الـreq.query عبارة عن getter فمينفعش نكتب عليه مباشرة.
    if (source === "query") {
      Object.defineProperty(req, "query", { value: result.data, writable: true, configurable: true });
    } else {
      req[source] = result.data;
    }
    next();
  };
};

module.exports = validate;
module.exports.formatZodError = formatZodError;
module.exports.cleanupRequestFiles = cleanupRequestFiles;