const { Schema, model, Types } = require("mongoose");
const { SCIENTIFIC_DEGREES } = require("../../utils/academicDegrees");

const authorSchema = new Schema(
  {
    owner: {
      type: Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    belongsToQU: { type: Boolean, required: true },
    nationalId: { type: String, trim: true },
    nameAr: { type: String, required: true, trim: true },
    nameEn: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    university: { type: String, trim: true },
    college: { type: String, trim: true },
    department: { type: String, trim: true },
    job: { type: String, required: true, trim: true },
    academicDegree: {
      type: String,
      required: true,
      trim: true,
      enum: SCIENTIFIC_DEGREES,
    },
  },
  { timestamps: true },
);

authorSchema.index(
  { owner: 1, nationalId: 1 },
  {
    unique: true,
    partialFilterExpression: { nationalId: { $type: "string" } },
  },
);

module.exports = model("Author", authorSchema);