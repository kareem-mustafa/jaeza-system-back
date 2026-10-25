require("dotenv").config();
const mongoose = require("mongoose");

(async () => {
  const uri = process.env.MONGO_URL;
  if (!uri) return console.log("MONGO_URL not found in .env");
  await mongoose.connect(uri);
  const db = mongoose.connection.db;
  console.log("DB:", db.databaseName);
  const cols = (await db.listCollections().toArray()).map((c) => c.name);
  const hits = cols.filter((n) => /appreciation/i.test(n));
  if (!hits.length) console.log("no appreciation collections");
  for (const n of hits) console.log(n, await db.collection(n).countDocuments());
  await mongoose.disconnect();
})();