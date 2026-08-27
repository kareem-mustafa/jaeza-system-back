//التقرير المخرج من النظام
const { Schema, model, Types } = require("mongoose");

const reportSchema = new Schema(
  {
    applicantId: { type: Types.ObjectId, ref: "User" },
    type: { type: Types.ObjectId, ref: "Prize", required: true },
    awardId: { type: Types.ObjectId, ref: "Award" },
    category: { type: Types.ObjectId, ref: "Category", required: true },
    filename: { type: String },
  },
  { timestamps: true },
);

module.exports = model("Report", reportSchema);
