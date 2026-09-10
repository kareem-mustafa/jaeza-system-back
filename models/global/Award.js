const mongoose = require("mongoose");

const STATUSES = ["open", "closed", "draft", "in_progress", "completed"];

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
      ref: "User", // عدّل اسم الموديل لو مختلف عندك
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
      required: function () {
        // مش مطلوبة لو الـ title بتاع جائزة النشر العلمي
        return this.title !== "جائزة مساهمة تكليف النشر العلمى";
      },
    },
    type: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Prize",
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    startDate: {
      type: Date,
      required: [true, "\u062A\u0627\u0631\u064A\u062E \u0627\u0644\u0628\u062F\u0627\u064A\u0629 \u0645\u0637\u0644\u0648\u0628"],
    },
    endDate: {
      type: Date,
      required: [true, "\u062A\u0627\u0631\u064A\u062E \u0627\u0644\u0646\u0647\u0627\u064A\u0629 \u0645\u0637\u0644\u0648\u0628"],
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

module.exports = mongoose.model("Award", awardSchema);
