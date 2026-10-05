const fs = require("fs");
const { z } = require("zod");

z.config(z.locales.ar());

const VALID_SOURCES = ["body", "query", "params"];

const getUploadedFiles = (req) => {
  if (Array.isArray(req.files)) return req.files;
  if (req.files && typeof req.files === "object") {
    return Object.values(req.files).flat();
  }
  return req.file ? [req.file] : [];
};

const cleanupRequestFiles = (req) => {
  for (const file of getUploadedFiles(req)) {
    if (file?.path) fs.promises.unlink(file.path).catch(() => {});
  }
};

const pathToField = (path) => path.map(String).join(".");

const ROOT_TYPE_MESSAGE =
  "البيانات المرسلة غير صالحة، يجب إرسال كائن (JSON object)";

const formatZodError = (error) => {
  const issues = error.issues.map((issue) => {
    const isRoot = issue.path.length === 0;
    return {
      isRoot,
      field: isRoot ? "" : pathToField(issue.path),
      message:
        isRoot && issue.code === "invalid_type"
          ? ROOT_TYPE_MESSAGE
          : issue.message,
    };
  });

  const errorsByField = Object.create(null);
  const global = [];
  for (const { isRoot, field, message } of issues) {
    if (isRoot) {
      if (!global.includes(message)) global.push(message);
    } else if (!(field in errorsByField)) {
      errorsByField[field] = message;
    }
  }

  const errors = issues.map(({ isRoot, field, message }) =>
    isRoot ? message : `[${field}]: ${message}`,
  );

  return { errors, errorsByField, global };
};

const buildSummaryMessage = ({ errors }) =>
  errors.length === 1
    ? errors[0].replace(/^\[[^\]]*\]:\s*/, "")
    : `بيانات غير صالحة (${errors.length} أخطاء)`;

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

    const input = req[source] ?? (source === "body" ? {} : req[source]);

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
module.exports.cleanupRequestFiles = cleanupRequestFiles;