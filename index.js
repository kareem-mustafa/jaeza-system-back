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

const { universityRouter, collegeRouter, departmentRouter } = require("./routes/global/collegeDepartment");

const { startAwardScheduler } = require("./utils/cron-jobs/awardStatusScheduler");
startAwardScheduler();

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
app.use("/api/notifications", require("./routes/global/notifications"));
app.use("/api/test-notification", require("./routes/global/test-notification"));

app.use("/api", (req, res) => {
  res.status(404).json({ success: false, message: "المسار غير موجود" });
});

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  const multerError = err instanceof multer.MulterError;
  const status =
    err.status || err.statusCode || (multerError ? 400 : 500);
  const message =
    multerError && err.code === "LIMIT_FILE_SIZE"
      ? "حجم الملف أكبر من المسموح به (20MB كحد أقصى)"
      : multerError && err.code === "LIMIT_FILE_COUNT"
        ? "عدد الملفات أكبر من المسموح به"
        : status >= 500
          ? "حدث خطأ غير متوقع"
          : err.message || "خطأ غير متوقع";

  return res.status(status).json({ success: false, message });
});
mongoose
  .connect(process.env.MONGO_URL)
  .then(() => {
    console.log("Connected to MongoDB");
  })
  .catch((err) => console.error("MongoDB Connection Error:", err));

const port = process.env.PORT || 3000;
server.listen(port, () => {
  console.log(`Server running on port ${port}`);
});
