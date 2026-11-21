try { require("./models/global/University"); } catch {}
try { require("./models/global/College"); } catch {}
try { require("./models/global/Department"); } catch {}
require("dotenv").config();
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const User = require("./models/global/User");
const Application = require("./models/appreciation/human/application");
(async () => {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI || process.env.MONGO_URL);
  const app = await Application.findOne({ status: { $ne: "draft" } }).sort({ createdAt: -1 }).lean();
  const judgeIds = (app.judgmentIds || []).map(String);
  const judge = await User.findById(judgeIds[0]).lean();
  if (!judge) { console.log("no judge user found for", judgeIds); process.exit(1); }
  const token = jwt.sign(
    { id: judge._id, role: judge.role, email: judge.email, fullName: judge.fullName,
      phoneNumber: judge.phoneNumber ?? null, scientificDegree: judge.scientificDegree ?? null,
      university: judge.university, college: judge.college, department: judge.department,
      isActive: judge.isActive, isVerified: judge.isVerified },
    process.env.JWT_SECRET,
    { expiresIn: "1h" },
  );
  console.log(JSON.stringify({ token, appId: String(app._id), judgeId: String(judge._id), role: judge.role }));
  await mongoose.disconnect();
  process.exit(0);
})().catch((e) => { console.error("FATAL", e.message); process.exit(1); });
