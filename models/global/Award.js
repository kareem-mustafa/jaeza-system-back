// موديل الجائزة: النوع (Prize) والفئة (Category) والتواريخ والحالة وسجل تغيّر الحالات. جائزة النشر العلمي بتتحفظ من غير فئة.

const mongoose = require("mongoose");
const Prize = require("./Prize");
const {
  AWARD_STATUS,
  AWARD_STATUS_VALUES,
  SCIENTIFIC_PUBLISHING_TITLE,
} = require("../../utils/awardStatus");

/* ================================================================== */
/* سجل تغيّر الحالات                                                    */
/* ================================================================== */

/* كل عنصر = تغيير حالة واحد: من إيه، لإيه، امتى، وبواسطة مين */
const statusHistorySchema = new mongoose.Schema(
  {
    from: { type: String, enum: AWARD_STATUS_VALUES, required: true },
    to: { type: String, enum: AWARD_STATUS_VALUES, required: true },
    changedAt: { type: Date, default: Date.now },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { _id: false },
);

/* ================================================================== */
/* الجائزة                                                              */
/* ================================================================== */

const awardSchema = new mongoose.Schema(
  {
    _id: { type: mongoose.Schema.Types.ObjectId, auto: true },
    category: { type: mongoose.Schema.Types.ObjectId, ref: "Category" },

    type: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Prize",
      required: true,
    },

    title: { type: String, required: false, trim: true },
    description: { type: String, required: true, trim: true },

    /* دورة الجائزة كما تُكتب في الاستمارة (مثال: 2025-2026) — نص اختياري */
    year: { type: String, trim: true, default: null },

    startDate: { type: Date, required: [true, "تاريخ البداية مطلوب"] },
    endDate: { type: Date, required: [true, "تاريخ النهاية مطلوب"] },

    status: {
      type: String,
      enum: AWARD_STATUS_VALUES,
      default: AWARD_STATUS.DRAFT,
    },
    isActive: { type: Boolean, default: true },
    statusHistory: { type: [statusHistorySchema], default: [] },
  },
  { timestamps: true },
);

/* ================================================================== */
/* الفهارس (للأداء)                                                     */
/* ================================================================== */

// البحث بالنوع وبالفئة
awardSchema.index({ type: 1 });
awardSchema.index({ category: 1 });

// الـcron والفلترة على حالة الجائزة
awardSchema.index({ status: 1 });

/* ================================================================== */
/* فحص النوع والفئة                                                     */
/* ================================================================== */

/*
 * جائزة النشر العلمي: بتتشال منها الفئة.
 * أي نوع تاني: الفئة مطلوبة.
 * (بيتنفذ على save/create فقط، وfindByIdAndUpdate بيتفحص في الكنترولر)
 */
awardSchema.pre("validate", async function () {
  if (this.isModified("type") || this.isNew) {
    const prize = await Prize.findById(this.type);
    if (prize) {
      if (prize.title === SCIENTIFIC_PUBLISHING_TITLE) {
        this.category = undefined;
      } else if (!this.category) {
        this.invalidate("category", "الفئة مطلوبة لهذا النوع من الجوائز");
      }
    }
  }
});

module.exports = mongoose.model("Award", awardSchema);