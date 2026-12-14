"use strict";
// Script لمرة واحدة: ملء اسم الحقل (fieldLabel) في صفوف سجل التعديلات القديمة
// التي حُفظت قبل إضافة الحقل. الاسم يُشتق من نفس خريطة الحقول المستخدمة وقت الكتابة،
// فيظهر كل حقل — بما فيه حقول الأبحاث — باسمه بدل «حقل غير معروف».
// الاستخدام: node scripts/backfillAuditFieldLabels.js [--dry-run]

require("dotenv").config();
const mongoose = require("mongoose");
const { auditFieldLabel } = require("../utils/auditFieldLabels");

const main = async () => {
  const dryRun = process.argv.includes("--dry-run");
  const uri = process.env.MONGO_URL || process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) throw new Error("MONGO_URL missing");
  await mongoose.connect(uri);
  console.log("Connected:", mongoose.connection.name, dryRun ? "(dry-run)" : "");

  const collection = mongoose.connection.collection("auditlogs");
  const cursor = collection.find({
    $or: [{ fieldLabel: { $exists: false } }, { fieldLabel: null }, { fieldLabel: "" }],
  });
  let scanned = 0;
  let updated = 0;
  while (await cursor.hasNext()) {
    const row = await cursor.next();
    scanned += 1;
    const label = auditFieldLabel(row.field);
    if (!label) continue;
    if (dryRun) {
      console.log(`[dry-run] ${row._id} ${row.field} => ${label}`);
      continue;
    }
    await collection.updateOne({ _id: row._id }, { $set: { fieldLabel: label } });
    updated += 1;
  }
  console.log({ scanned, updated, dryRun });
  await mongoose.disconnect();
};

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
