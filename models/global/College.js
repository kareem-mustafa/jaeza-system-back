const { Schema, model, Types } = require("mongoose");

const collegeSchema = new Schema(
  {
    university: {
      type: Types.ObjectId,
      ref: "University",
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true },
  },
  { timestamps: true },
);

collegeSchema.index({ university: 1, title: 1 }, { unique: true });

module.exports = model("College", collegeSchema);