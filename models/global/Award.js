const mongoose = require("mongoose");
const Prize = require("./Prize");

const STATUSES = ["open", "closed", "draft", "in_progress", "completed"];

const SCIENTIFIC_PUBLISHING_TITLE = "جائزة مساهمة تكليف النشر العلمى";

/* ------------------------------ statusHistory ------------------------------ */
const statusHistorySchema = new mongoose.Schema(
  {
    from: {
      type: String,
      enum: STATUSES,
      required: true,
    },
    to: {
      type: String,
      enum: STATUSES,
      required: true,
    },
    changedAt: {
      type: Date,
      default: Date.now,
    },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  },
  { _id: false },
);

/* --------------------------------- Award --------------------------------- */
const awardSchema = new mongoose.Schema(
  {
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
    },
    type: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Prize",
      required: true,
    },
    title: {
      type: String,
      required: false,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    startDate: {
      type: Date,
      required: [true, "تاريخ البداية مطلوب"],
    },
    endDate: {
      type: Date,
      required: [true, "تاريخ النهاية مطلوب"],
    },
    status: {
      type: String,
      enum: STATUSES,
      default: "draft",
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    statusHistory: {
      type: [statusHistorySchema],
      default: [],
    },
  },
  { timestamps: true },
);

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