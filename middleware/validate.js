const fs = require("fs");

const cleanupRequestFiles = (req) => {
  const files = req.files
    ? Array.isArray(req.files)
      ? req.files
      : Object.values(req.files).flat()
    : req.file
      ? [req.file]
      : [];

  files.forEach((f) => {
    fs.promises.unlink(f.path).catch(() => {});
  });
};

const formatZodError = (error) => {
  const errors = error.issues.map((issue) => {
    const field = issue.path.length > 0 ? issue.path.join(".") : "root";
    return { field, message: issue.message };
  });

  const grouped = {};
  for (const err of errors) {
    if (!grouped[err.field]) grouped[err.field] = [];
    grouped[err.field].push(err.message);
  }

  const readable = errors.map((e) => {
    const prefix = e.field === "root" ? "" : `[${e.field}]: `;
    return `${prefix}${e.message}`;
  });

  return { readable, errors, grouped };
};

const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body);

  if (!result.success) {
    cleanupRequestFiles(req);
    const { readable } = formatZodError(result.error);
    return res.status(400).json({
      success: false,
      message: "بيانات غير صالحة",
      errors: readable,
    });
  }

  req.body = result.data;
  next();
};

module.exports = validate;
