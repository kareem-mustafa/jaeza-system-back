// نموذج Mongoose لـمشترك: model ApplicantEligibility، الحقول: userId، lastParticipationYear، nextEligibleYear، lastParticipationId، bookedAt، bookingExpiresAt.
const mongoose = require("mongoose");

const applicantEligibilitySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    lastParticipationYear: { type: Number, default: null },
    nextEligibleYear: { type: Number, default: null },
    lastParticipationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ApplicationParticipation",
      default: null,
    },

     
    bookedAt: { type: Date, default: null },
    bookingExpiresAt: { type: Date, default: null },
  },
  { timestamps: true },
);

module.exports = mongoose.model("ApplicantEligibility", applicantEligibilitySchema);
