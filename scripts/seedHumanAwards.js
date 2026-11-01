// إنشاء جائزتي العلوم الإنسانية (التشجيعية والتقديرية) لو مش موجودتين.
// التشغيل: node scripts/seedHumanAwards.js [--dry-run]
// لا يعدّل أي جائزة موجودة، ولا ينشئ الفئة أو نوع الجائزة لو مش موجودين.

require("dotenv").config();

const mongoose = require("mongoose");
const Prize = require("../models/global/Prize");
const Category = require("../models/global/Category");
const Award = require("../models/global/Award");

const DRY_RUN = process.argv.includes("--dry-run");

const SECTOR_TITLE = "العلوم الإنسانية والتربوية والتجارية";

const AWARDS = [
  {
    prizeTitle: "جائزة الجامعة التشجيعية",
    year: "2025-2026",
    startDate: new Date("2025-09-01"),
    endDate: new Date("2026-08-31"),
    description:
      "جائزة الجامعة التشجيعية للعلوم الإنسانية والتربوية والتجارية لدورة 2025-2026",
  },
  {
    prizeTitle: "جائزة الجامعة التقديرية",
    year: "2026",
    startDate: new Date("2026-01-01"),
    endDate: new Date("2026-12-31"),
    description:
      "جائزة الجامعة التقديرية للعلوم الإنسانية والتربوية والتجارية",
  },
];

const ensureAward = async (category, spec) => {
  const prize = await Prize.findOne({ title: spec.prizeTitle }).select("_id").lean();
  if (!prize) {
    console.log(`⚠️ نوع الجائزة غير موجود: ${spec.prizeTitle} — تم التخطي`);
    return { created: false, skipped: true };
  }

  const filter = { type: prize._id, category: category._id, year: spec.year };
  const existing = await Award.findOne(filter).select("_id title").lean();
  if (existing) {
    console.log(`⚠️ موجودة بالفعل: ${existing.title || spec.prizeTitle} (${spec.year})`);
    return { created: false, skipped: true };
  }

  const payload = {
    type: prize._id,
    category: category._id,
    title: `${spec.prizeTitle} — ${spec.year}`,
    year: spec.year,
    description: spec.description,
    startDate: spec.startDate,
    endDate: spec.endDate,
    status: "draft",
    isActive: true,
  };

  if (DRY_RUN) {
    console.log(`🧪 (dry-run) هتُنشأ: ${payload.title}`);
    return { created: true, skipped: false };
  }

  const award = await Award.create(payload);
  console.log(`✅ تم إنشاء: ${award.title}`);
  return { created: true, skipped: false };
};

const seedHumanAwards = async () => {
  await mongoose.connect(process.env.MONGO_URL);
  console.log("✅ Connected to MongoDB");

  const category = await Category.findOne({ title: SECTOR_TITLE })
    .select("_id title")
    .lean();
  if (!category) {
    throw new Error(`الفئة غير موجودة: ${SECTOR_TITLE}`);
  }

  let created = 0;
  let skipped = 0;
  for (const spec of AWARDS) {
    const result = await ensureAward(category, spec);
    if (result.created) created += 1;
    if (result.skipped) skipped += 1;
  }

  console.log(
    `\n🎉 انتهى: تم إنشاء ${created}، موجود/متخطى ${skipped}${DRY_RUN ? " (dry-run)" : ""}`,
  );
  console.log("ℹ️ الحالة الافتراضية «مسودة» — افتح الجائزة من لوحة الإدارة عند البدء.");
};

seedHumanAwards()
  .catch((error) => {
    console.error("❌ Error:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
    console.log("🔌 MongoDB disconnected");
  });
