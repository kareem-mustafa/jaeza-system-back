const dns = require("dns");
dns.setServers([
  "8.8.8.8",
  "8.8.4.4"
]);
require("dotenv").config();

const mongoose = require("mongoose");
const User = require("../models/global/User");

const MONGO_URL = process.env.MONGO_URL || "mongodb://mongodb:27017/jaeza-system";

async function createUser() {
  try {
    await mongoose.connect(MONGO_URL);

    console.log("✅ Connected to MongoDB");

    const userData = {
      email: "admin@svu.edu.eg",
      password: "12345678",
      fullName: "مدير النظام",
      role: "admin",

      // لو مش محتاجهم حاليًا ممكن تشيلهم
      phoneNumber: "01012345678",
      NID: "29001011234567",

      isActive: true,
      isVerified: true,
    };

    // التأكد إن الإيميل مش موجود
    const existingUser = await User.findOne({
      email: userData.email,
    });

    if (existingUser) {
      console.log("⚠️ المستخدم موجود بالفعل:");
      console.log(existingUser.email);

      await mongoose.disconnect();
      return;
    }

    const user = await User.create(userData);

    console.log("✅ User created successfully");
    console.log({
      id: user._id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      isVerified: user.isVerified,
    });

    await mongoose.disconnect();
    console.log("🔌 MongoDB disconnected");
  } catch (error) {
    console.error("❌ Error creating user:");

    if (error.code === 11000) {
      console.error("المستخدم موجود بالفعل أو هناك قيمة unique مكررة.");
    } else {
      console.error(error.message);
    }

    await mongoose.disconnect();
    process.exit(1);
  }
}

createUser();