const dns = require("dns");
dns.setServers([
  "8.8.8.8",
  "8.8.4.4"
]);
const express = require("express");
const mongoose = require("mongoose");
const http = require("http");
const cors = require("cors");
const path = require("path");
const multer = require("multer");
require("dotenv").config();
const { activityLogger } = require("./middleware/activityLogger");

const app = express();
const server = http.createServer(app);
const trustProxyEnv = String(process.env.TRUST_PROXY ?? "1");
let trustProxy = 1;
if (trustProxyEnv === "true") trustProxy = true;
else if (trustProxyEnv === "false") trustProxy = false;
else if (Number.isFinite(Number(trustProxyEnv))) trustProxy = Number(trustProxyEnv);
app.set("trust proxy", trustProxy);

const { universityRouter, collegeRouter, departmentRouter } = require("./routes/global/academicStructure");

const { startAwardScheduler } = require("./utils/cron-jobs/awardStatusScheduler");
// وضع القياس فقط: بيوقف الـcron عشان مايعملش كتابة في الداتابيز أثناء البنش
if (process.env.DISABLE_CRON !== "true") startAwardScheduler();

app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(
  cors({
    origin: "*",
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
  }),
);
app.use("/uploads", express.static(path.join(__dirname, "uploads")));
app.use("/generated-files", express.static(path.join(__dirname, "generated-files")));
app.use(activityLogger);
app.use("/api/", require("./routes/global/auth"));
app.use("/api/prizes", require("./routes/global/prize"));
app.use("/api/authors", require("./routes/global/author"));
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
app.use("/api/notifications", require("./routes/global/notifications"));
app.use("/api/config", require("./routes/global/config"));

/*
 * الرد الموحّد لكل الأخطاء العامة: { success, message, code, field, hint, errors }.
 * الرسالة والهينت من مصدر القواعد (config/formRules.js) — نفس المصدر
 * اللي الفرونت بيقرا منه عبر GET /api/config/form-rules.
 */
const { GLOBAL_ERRORS } = require("./config/formRules");

const errorPayload = (code, overrideMessage) => {
  const entry = GLOBAL_ERRORS[code] || GLOBAL_ERRORS.INTERNAL_ERROR;
  const message = overrideMessage || entry.message;
  return {
    success: false,
    message,
    code,
    field: "",
    hint: entry.hint,
    errors: [{ code, field: "", message, hint: entry.hint }],
  };
};

app.use("/api", (req, res) => {
  res.status(404).json(errorPayload("NOT_FOUND"));
});

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  const multerError = err instanceof multer.MulterError;
  const status =
    err.status || err.statusCode || (multerError ? 400 : 500);
  const code =
    status >= 500
      ? "INTERNAL_ERROR"
      : multerError && multerError.code === "LIMIT_FILE_SIZE"
        ? "FILE_TOO_LARGE"
        : err.code || "REQUEST_ERROR";
  const message =
    multerError && multerError.code === "LIMIT_FILE_SIZE"
      ? GLOBAL_ERRORS.FILE_TOO_LARGE.message
      : multerError && multerError.code === "LIMIT_FILE_COUNT"
        ? "عدد الملفات أكبر من المسموح به"
        : status >= 500
          ? GLOBAL_ERRORS.INTERNAL_ERROR.message
          : err.message || "خطأ غير متوقع";

  return res.status(status).json(errorPayload(code, message));
});
mongoose
  .connect(process.env.MONGO_URL, {
    // في الإنتاج الفهارس بتتبني يدوياً (منع البناء التلقائي عند الإقلاع)
    autoIndex: process.env.NODE_ENV !== "production",
  })
  .then(() => {
    console.log("Connected to MongoDB");
  })
  .catch((err) => console.error("MongoDB Connection Error:", err));

const port = process.env.PORT || 3000;
server.listen(port, () => {
  console.log(`Server running on port ${port}`);
});
