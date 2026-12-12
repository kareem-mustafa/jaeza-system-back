// نسخة احتياطية سريعة بصيغة JSON قبل أي هجرة.
//   node scripts/backupJson.js /tmp/jaeza-backup
// يصدّر كوليكشنات الطلبات الست + attachments + تقييماتها في مجلد بتاريخ التشغيل.
const dns = require("dns");
dns.setServers(["8.8.8.8", "8.8.4.4"]);
require("dotenv").config();

const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const Attachment = require("../models/global/Attachment");
const { MODULES } = require("../services/awardRegistry");

const target = process.argv[2];
if (!target) {
  console.error("Usage: node scripts/backupJson.js <output-folder>");
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const folder = path.join(target, stamp);

const collections = () => {
  const list = [{ name: "attachments", model: Attachment }];
  for (const entry of MODULES) {
    list.push({ name: entry.Application.collection.collectionName, model: entry.Application });
    if (entry.Evaluation) {
      list.push({ name: entry.Evaluation.collection.collectionName, model: entry.Evaluation });
    }
  }
  return list;
};

async function run() {
  if (!process.env.MONGO_URL) throw new Error("MONGO_URL is not set");
  await mongoose.connect(process.env.MONGO_URL);
  fs.mkdirSync(folder, { recursive: true });

  const summary = [];
  for (const { name, model } of collections()) {
    const docs = await model.collection.find({}).toArray();
    fs.writeFileSync(path.join(folder, `${name}.json`), JSON.stringify(docs, null, 2));
    summary.push(`${name}: ${docs.length}`);
  }

  console.log(`Backup written to ${folder}`);
  console.log(summary.join("\n"));
}

run()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error("Backup failed:", err.message);
    try {
      await mongoose.disconnect();
    } catch {}
    process.exit(1);
  });
