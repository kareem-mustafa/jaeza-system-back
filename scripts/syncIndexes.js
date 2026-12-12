// مزامنة الفهارس: يقارن فهارس الـmodels بما في القاعدة.
//
//   node scripts/syncIndexes.js            # dry run: يعرض ما سيُسقط وما سيُنشأ
//   node scripts/syncIndexes.js --apply    # ينفّذ (بعد نسخة احتياطية)
//
// الإسقاط والإنشاء هنا فقط؛ لا يلمس أي بيانات.

const dns = require("dns");
dns.setServers(["8.8.8.8", "8.8.4.4"]);
require("dotenv").config();

const mongoose = require("mongoose");
const Attachment = require("../models/global/Attachment");
const { MODULES } = require("../services/awardRegistry");

const APPLY = process.argv.includes("--apply");

const models = () => {
  const list = [{ name: "attachments", model: Attachment }];
  for (const entry of MODULES) {
    list.push({ name: entry.Application.collection.collectionName, model: entry.Application });
    if (entry.Evaluation) {
      list.push({ name: entry.Evaluation.collection.collectionName, model: entry.Evaluation });
    }
  }
  return list;
};

const keyOf = (keys) => JSON.stringify(keys);

const run = async () => {
  if (!process.env.MONGO_URL) throw new Error("MONGO_URL is not set");
  await mongoose.connect(process.env.MONGO_URL);

  let drops = 0;
  let creates = 0;

  for (const { name, model } of models()) {
    const existing = await model.collection.indexes();
    const declared = model.schema.indexes().map(([keys]) => keyOf(keys));
    const byKey = new Map(existing.map((index) => [keyOf(index.key), index]));

    const toDrop = existing.filter(
      (index) =>
        index.name !== "_id_" &&
        !declared.includes(keyOf(index.key)) &&
        !(index.unique && index.key && Object.keys(index.key).length === 1 && index.key._id),
    );
    const toCreate = model.schema
      .indexes()
      .filter(([keys]) => !byKey.has(keyOf(keys)));

    if (toDrop.length === 0 && toCreate.length === 0) continue;

    console.log(`\n[${name}]`);
    for (const index of toDrop) {
      drops += 1;
      console.log(`  drop   ${index.name} ${keyOf(index.key)}`);
    }
    for (const [keys, options] of toCreate) {
      creates += 1;
      console.log(`  create ${keyOf(keys)} ${options?.unique ? "(unique)" : ""}`);
    }
  }

  console.log(`\n${APPLY ? "APPLIED" : "DRY RUN"} — drop ${drops}, create ${creates}`);

  if (APPLY) {
    for (const { model } of models()) {
      await model.syncIndexes();
    }
    console.log("indexes synced");
  }

  await mongoose.disconnect();
};

run().catch(async (err) => {
  console.error("Index sync failed:", err.message);
  try {
    await mongoose.disconnect();
  } catch {}
  process.exit(1);
});
