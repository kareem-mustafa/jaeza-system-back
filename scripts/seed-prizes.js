
const dns = require("dns");
dns.setServers([
  "8.8.8.8",
  "8.8.4.4"
]);
require("dotenv").config();

const mongoose = require("mongoose");
const Prize = require("../models/global/Prize");

const prizes = [
  "جائزة الجامعة التقديرية",
  "جائزة الجامعة التشجيعية",
  "جائزة الجامعة للتفوق",
  "جائزة مساهمة تكليف النشر العلمى",
];

async function seedPrizes() {
  try {
    await mongoose.connect(process.env.MONGO_URL);

    console.log("✅ Connected to MongoDB");

    for (const title of prizes) {
      const existingPrize = await Prize.findOne({ title });

      if (existingPrize) {
        console.log(`⚠️ موجود بالفعل: ${title}`);
        continue;
      }

      const prize = await Prize.create({ title });

      console.log(`✅ تم إنشاء: ${prize.title}`);
    }

    console.log("\n🎉 تم الانتهاء من إضافة أنواع الجوائز");

    const allPrizes = await Prize.find().sort({ createdAt: 1 });

    console.log("\n📋 الجوائز الموجودة:");
    allPrizes.forEach((prize, index) => {
      console.log(`${index + 1}. ${prize.title}`);
    });

    await mongoose.disconnect();
    console.log("\n🔌 MongoDB disconnected");
  } catch (error) {
    console.error("❌ Error:", error);
    await mongoose.disconnect();
    process.exit(1);
  }
}

seedPrizes();