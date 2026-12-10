require("dotenv").config();
const mongoose = require("mongoose");
(async () => {
  await mongoose.connect(process.env.MONGO_URL);
  const Award = require("./models/global/Award");
  const Prize = require("./models/global/Prize");
  const awards = await Award.find({}).select("_id title type status year").limit(20).lean();
  const prizes = await Prize.find({}).select("_id title").lean();
  console.log(JSON.stringify({ awards, prizes }, null, 1));
  await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
