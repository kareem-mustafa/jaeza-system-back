const { Schema, model } = require("mongoose");

const universitySchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
  },
  { timestamps: true },
);

universitySchema.index({ title: 1 }, { unique: true });

module.exports = model("University", universitySchema);