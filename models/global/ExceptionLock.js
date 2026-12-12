// نموذج Mongoose لمشترك: model ExceptionLock، الحقول: _id، applicant، prize، sector، startYear، releaseYear، openedEarlyFrom، active، createdBy، updatedBy.
const { Schema, model } = require("mongoose");

const exceptionLockSchema = new Schema(
  {
    _id: { type: Schema.Types.ObjectId, auto: true },
    applicant: { type: Schema.Types.ObjectId, ref: "User", required: true },
    prize: { type: Schema.Types.ObjectId, ref: "Prize", required: true },
    sector: { type: Schema.Types.ObjectId, ref: "Category", required: true },
    startYear: { type: Number, required: true },
    releaseYear: { type: Number, required: true },
    openedEarlyFrom: { type: Date, default: null },
    active: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

exceptionLockSchema.index(
  { applicant: 1, prize: 1, sector: 1 },
  { unique: true, partialFilterExpression: { active: true } },
);
exceptionLockSchema.index({ active: 1, createdAt: -1 });

module.exports = model("ExceptionLock", exceptionLockSchema);
