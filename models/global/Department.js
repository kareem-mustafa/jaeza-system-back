// نموذج Mongoose لـمشترك: model Department، الحقول: _id، college، title.
const { Schema, model, Types } = require("mongoose");

const departmentSchema = new Schema(
  {
    _id: { type: Types.ObjectId, auto: true },
    college: {
      type: Types.ObjectId,
      ref: "College",
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
  },
  { timestamps: true },
);

departmentSchema.index({ college: 1, title: 1 }, { unique: true });

module.exports = model("Department", departmentSchema);