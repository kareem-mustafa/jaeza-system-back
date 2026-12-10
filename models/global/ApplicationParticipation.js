// نموذج Mongoose لـمشترك: model ApplicationParticipation، الحقول: applicationId، userId، awardId، prizeId، sectorId، submissionYear، submittedAt، applicationStatus.
const mongoose = require("mongoose");

const participationSchema = new mongoose.Schema(
  {
    applicationId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      unique: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    awardId: { type: mongoose.Schema.Types.ObjectId, ref: "Award", default: null },
     
    prizeId: { type: mongoose.Schema.Types.ObjectId, ref: "Prize", default: null },
     
    sectorId: { type: mongoose.Schema.Types.ObjectId, ref: "Category", default: null },

     
    submissionYear: { type: Number, required: true, min: 1900, max: 3000 },
    submittedAt: { type: Date, required: true },
    applicationStatus: { type: String, required: true },

     
    source: {
      type: String,
      enum: ["submission", "backfill"],
      default: "submission",
    },
    note: { type: String, default: null },
  },
  { timestamps: true },
);

 
participationSchema.index({ userId: 1, submissionYear: -1, submittedAt: -1 });
 
participationSchema.index({ userId: 1, prizeId: 1, sectorId: 1 });
 
participationSchema.index({ awardId: 1, submissionYear: -1 });

module.exports = mongoose.model("ApplicationParticipation", participationSchema);
