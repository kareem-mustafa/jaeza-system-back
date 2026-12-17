const dns = require("dns");
dns.setServers([
  "8.8.8.8",
  "8.8.4.4"
]);
const express = require("express");
const mongoose = require("mongoose");
const http = require("http");
const cors = require("cors");
const compression = require("compression");
const path = require("path");
const multer = require("multer");
require("dotenv").config();
const { activityLogger } = require("./middleware/activityLogger");

const app = express();
app.disable("x-powered-by");
const server = http.createServer(app);
const trustProxyEnv = String(process.env.TRUST_PROXY ?? "1");
let trustProxy = 1;
if (trustProxyEnv === "true") trustProxy = true;
else if (trustProxyEnv === "false") trustProxy = false;
else if (Number.isFinite(Number(trustProxyEnv))) trustProxy = Number(trustProxyEnv);
app.set("trust proxy", trustProxy);

const { universityRouter, collegeRouter, departmentRouter } = require("./routes/global/academicStructure");

const { startAwardScheduler } = require("./utils/cron-jobs/awardStatusScheduler");

if (process.env.DISABLE_CRON !== "true") startAwardScheduler();

app.use(compression({ threshold: 1024 }));
app.use(express.json({ limit: process.env.JSON_BODY_LIMIT || "2mb" }));
app.use(express.urlencoded({ extended: true, limit: process.env.JSON_BODY_LIMIT || "2mb" }));

const corsOrigins = String(process.env.CORS_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
app.use(
  cors({
    origin: corsOrigins.length > 0 ? corsOrigins : "*",
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
  }),
);
app.use(activityLogger);

app.get("/api/health", (req, res) => {
  const connected = mongoose.connection.readyState === 1;
  res.status(connected ? 200 : 503).json({
    success: connected,
    data: { db: connected ? "connected" : "disconnected" },
  });
});

app.use("/api", (req, res, next) => {
  if (mongoose.connection.readyState === 1) return next();
  return res.status(503).json({
    success: false,
    code: "SERVICE_UNAVAILABLE",
    message: "قاعدة البيانات غير متاحة حاليًا، يُرجى المحاولة بعد قليل.",
    hint: "",
    errors: [
      {
        code: "SERVICE_UNAVAILABLE",
        field: "",
        message: "قاعدة البيانات غير متاحة حاليًا، يُرجى المحاولة بعد قليل.",
        hint: "",
      },
    ],
  });
});

const { mountProtectedStatic } = require("./middleware/protectedStatic");
mountProtectedStatic(app);
app.use("/api/", require("./routes/global/auth"));
app.use("/api/prizes", require("./routes/global/prize"));
app.use("/api/categories", require("./routes/global/category"));
app.use("/api/awards", require("./routes/global/award"));
app.use("/api/universities", universityRouter);
app.use("/api/colleges", collegeRouter);
app.use("/api/departments", departmentRouter);
app.use("/api/files", require("./routes/global/view"));
app.use("/api/reports", require("./routes/global/reports"));
app.use("/api/scientific-publishing/applications", require("./routes/scientificPublishing/application"));
app.use("/api/superiority/general/applications", require("./routes/superiority/general/application"));
app.use("/api/encouraging/general/applications", require("./routes/encouraging/general/application"));
app.use("/api/appreciation/general/applications", require("./routes/appreciation/general/application"));
app.use("/api/superiority/human/applications", require("./routes/superiority/human/application"));
app.use("/api/encouraging/human/applications", require("./routes/encouraging/human/application"));
app.use("/api/appreciation/human/applications", require("./routes/appreciation/human/application"));
app.use("/api/notifications", require("./routes/global/notifications"));
app.use("/api/config", require("./routes/global/config"));
const exceptionsRoutes = require("./routes/global/exceptions");
app.use("/api/admin/exceptions", exceptionsRoutes);
app.use("/api/application-notes", exceptionsRoutes.applicantNotesRouter);
app.use("/api/judge-notes", exceptionsRoutes.judgeNotesRouter);

const { GLOBAL_ERRORS } = require("./config/formRules");

const errorPayload = (code, overrideMessage) => {
  const key = GLOBAL_ERRORS[code] ? code : "INTERNAL_ERROR";
  const entry = GLOBAL_ERRORS[key];
  const message = overrideMessage || entry.message;
  return {
    success: false,
    message,
    code: key,
    field: "",
    hint: entry.hint,
    errors: [{ code: key, field: "", message, hint: entry.hint }],
  };
};

app.use("/api", (req, res) => {
  res.status(404).json(errorPayload("NOT_FOUND"));
});

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  if (err instanceof multer.MulterError) {
    const code =
      err.code === "LIMIT_FILE_SIZE" ? "FILE_TOO_LARGE" : "FILE_COUNT_EXCEEDED";
    return res.status(400).json(errorPayload(code));
  }

  if (err?.code === 11000) {
    const field = Object.keys(err.keyPattern || err.keyValue || {})[0] || "";
    const code = field === "email" ? "EMAIL_ALREADY_EXISTS" : "VALUE_ALREADY_EXISTS";
    const payload = errorPayload(code);
    return res.status(400).json({
      ...payload,
      field,
      errors: [{ code, field, message: payload.message, hint: payload.hint }],
    });
  }

  if (err?.name === "ValidationError" || err?.name === "CastError") {
    const isCast = err.name === "CastError";
    const field = isCast ? err.path : Object.keys(err.errors || {})[0] || "";
    const code = isCast ? "INVALID_ID" : "INVALID_DATA";
    const payload = errorPayload(code);
    return res.status(400).json({
      ...payload,
      field,
      errors: [{ code, field, message: payload.message, hint: payload.hint }],
    });
  }

  const status = err?.status || err?.statusCode || 500;
  const code =
    status >= 500 ? "INTERNAL_ERROR" : GLOBAL_ERRORS[err?.code] ? err.code : "REQUEST_ERROR";
  const message = status >= 500 ? undefined : err?.message;

  if (status >= 500) {
    console.error(`[500] ${req.method} ${req.originalUrl}:`, err?.message);
    console.error(err?.stack || err);
  }

  return res.status(status).json(errorPayload(code, message));
});

/**
 * مزامنة الفهارس بعد الاتصال: syncIndexes على كل موديل مسجّل، واحدًا بعد الآخر.
 * يحذف الفهارس غير المعرَّفة في الـschema الحالي ويعيد بناء المتغيّرة، ولا يوقف
 * الخادم لو فشل موديل واحد. خارج مسار الطلبات تمامًا.
 */
const syncModelIndexes = async () => {
  const names = Object.keys(mongoose.models);
  if (!names.length) return;
  console.log(`[indexes] بدء مزامنة الفهارس لـ ${names.length} موديل`);
  for (const name of names) {
    const Model = mongoose.models[name];
    try {
      const before = new Set(
        (await Model.collection.indexes().catch(() => [])).map((index) => index.name),
      );
      const dropped = await Model.syncIndexes();
      const after = (await Model.collection.indexes().catch(() => [])).map(
        (index) => index.name,
      );
      const created = after.filter((indexName) => !before.has(indexName));
      console.log(
        `[indexes] ${name}: dropped=${dropped.length}${
          dropped.length ? ` (${dropped.join(", ")})` : ""
        } created=${created.length}${created.length ? ` (${created.join(", ")})` : ""}`,
      );
    } catch (err) {
      console.error(`[indexes] ${name}: فشل — ${err?.message}`);
    }
  }
  console.log("[indexes] انتهت مزامنة الفهارس");
};

mongoose
  .connect(process.env.MONGO_URL, {
    autoIndex: process.env.NODE_ENV !== "production",
    maxPoolSize: Number(process.env.MONGO_MAX_POOL_SIZE) || 10,
    minPoolSize: 0,
    connectTimeoutMS: 10000,
  })
  .then(() => {
    console.log("تم الاتصال بقاعدة البيانات بنجاح");
    // بعد جهوزية الاتصال وفوقه الاستماع: لا تعطّل الطلبات ولا تسقط الخادم
    syncModelIndexes().catch((err) =>
      console.error("[indexes] فشل عام في المزامنة:", err?.message),
    );
  })
  .catch((err) => {
    console.error("تعذّر الاتصال بقاعدة البيانات:", err?.message);
    process.exit(1);
  });
const port = process.env.PORT || 3000;
server.listen(port, () => {
  console.log(`الخادم يعمل على المنفذ ${port}`);
});
