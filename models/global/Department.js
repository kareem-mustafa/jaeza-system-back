const { Schema, model, Types } = require("mongoose");

const departmentSchema = new Schema(
  {
    college: {
      type: Types.ObjectId,
      ref: "College",
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
  },
  { timestamps: true },
);

departmentSchema.index({ college: 1, title: 1 });

module.exports = model("Department", departmentSchema);
