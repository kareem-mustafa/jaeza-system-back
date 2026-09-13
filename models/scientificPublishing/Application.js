const { Schema, model, Types } = require("mongoose");
const journalEntrySchema = require("./Scientificpublishingjournalentry");

const applicationSchema = new Schema(
  {
    awardId: { type: Types.ObjectId, ref: "Award", required: true },
    applicantId: { type: Types.ObjectId, ref: "User", required: true },
    judgmentIds: [{ type: Types.ObjectId, ref: "User" }],
    referenceCode: { type: String, unique: true, sparse: true },
    status: {
      type: String,
      enum: ["draft", "pending", "under_review", "evaluated", "rejected", "accepted"],
      default: "draft",
    },
    statusReason: {
      type: String,
      default: null,
    },
    internationalResearchEvaluation: {
      type: [journalEntrySchema],
      validate: {
        validator: (arr) => arr.length <= 3,
        message: "لا يمكن إضافة أكثر من 3 أبحاث علمية",
      },
      default: [],
    },
  },
  { timestamps: true },
);

applicationSchema.index({ awardId: 1, applicantId: 1 }, { unique: true });

module.exports = model("ScientificPublishingApplication", applicationSchema);
