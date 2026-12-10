// نموذج Mongoose لـمشترك: model University، الحقول: _id، title.
const { Schema, model } = require("mongoose");

const universitySchema = new Schema(
  {
    _id: { type: Schema.Types.ObjectId, auto: true },
    title: { type: String, required: true, trim: true },
  },
  { timestamps: true },
);

universitySchema.index({ title: 1 }, { unique: true });

module.exports = model("University", universitySchema);