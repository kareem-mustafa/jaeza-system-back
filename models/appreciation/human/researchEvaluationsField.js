// حقول تقييم المحكّم لكل بحث على حدة (اختيارية) — تُحفظ مع التقييم
// وتُستخدم لحساب درجة القسم بحدها الأقصى. لا تؤثر على أي تقييم قديم.
const { Schema } = require("mongoose");

const researchEvaluationsField = () => [
  {
    _id: false,
    researchId: { type: Schema.Types.ObjectId },
    role: { type: String, trim: true },
    quartile: { type: String, trim: true },
    councilRating: { type: String, trim: true },
    isSpecialized: { type: Boolean, default: null },
    score: { type: Number, min: 0 },
    note: { type: String, trim: true, maxlength: 2000 },
  },
];

module.exports = { researchEvaluationsField };
