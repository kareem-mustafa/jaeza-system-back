const { Schema, model } = require("mongoose");

const collegeSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
  },
  { timestamps: true },
);

module.exports = model("College", collegeSchema);
