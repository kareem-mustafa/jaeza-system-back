// الجائزة
const { Schema, model, Types } = require("mongoose");

const awardSchema = new Schema(
  {
    category: { type: Types.ObjectId, ref: "Category", required: true },
    type: { type: Types.ObjectId, ref: "Prize", required: true },
    title: { type: String, required: true },
    description: { type: String, required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    status: {
      type: String,
      enum: ["open", "closed", "draft", "in_progress", "completed"],
      default: "open",
    },
    minApplicant: { type: Number },
    maxApplicant: { type: Number },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

module.exports = model("Award", awardSchema);
