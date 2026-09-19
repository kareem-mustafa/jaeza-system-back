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
require("dotenv").config();
const { activityLogger } = require("./middleware/activityLogger");

const app = express();
const server = http.createServer(app);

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
app.use("/api/categories", require("./routes/global/category"));
app.use("/api/awards", require("./routes/global/award"));
app.use("/api/files", require("./routes/global/view"));
app.use("/api/reports", require("./routes/global/reports"));
app.use("/api/scientific-publishing/applications", require("./routes/scientificPublishing/application"));
app.use("/api/notifications", require("./routes/global/notifications"));
app.use("/api/test-notification", require("./routes/global/test-notification"));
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
