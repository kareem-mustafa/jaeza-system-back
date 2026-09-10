const { Schema, model, Types } = require("mongoose");

// سجل كل حركة ناجحة في الموقع
const activityLogSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: "User", index: true },
    email: { type: String },
    role: { type: String },

    // 1- بواسطة مين اتعملت الحركة
    actor: { type: String, index: true },

    // 2- التاريخ والوقت (نص عربي جاهز للعرض، بالإضافة لـ createdAt الأصلي)
    date: { type: String },

    // 3- الحدث - الاسم بالعربي (للعرض) + المفتاح الداخلي (للفلترة/البحث)
    action: { type: String, required: true }, // مثال: "تعديل جائزة"
    actionKey: { type: String, required: true, index: true }, // مثال: "prizes_*_PUT"
    event: { type: String, required: true },

    method: { type: String },
    details: { type: Schema.Types.Mixed },
  },
  { timestamps: true },
);

activityLogSchema.index({ createdAt: -1 });

module.exports = model("ActivityLog", activityLogSchema);