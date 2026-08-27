// التقديم على جائزة النشر العلمى
const { Schema, model, Types } = require("mongoose");
const applicantInfoSchema = require("../../subschemas/applicantInfo");
const journalEntrySchema = require("../../subschemas/journalEntry");
const financialDetailsSchema = require("./financialDetails");

const applicationSchema = new Schema(
  {
    awardId: { type: Types.ObjectId, ref: "Award", required: true },
    applicantId: { type: Types.ObjectId, ref: "User", required: true },
    judgmentIds: [{ type: Types.ObjectId, ref: "User" }],
    judgmentsBy: [{ type: Types.ObjectId, ref: "User" }],
    referenceCode: { type: String, unique: true, sparse: true }, // auto generated
    applicantInfo: applicantInfoSchema,
    status: {
      type: String,
      enum: [
        "draft",
        "pending",
        "under_review",
        "evaluated",
        "rejected",
        "accepted",
      ],
      default: "draft",
    },
    internationalResearchEvaluation: {
      journals: [journalEntrySchema],
      financialDetails: financialDetailsSchema,
    },
  },
  { timestamps: true },
);

module.exports = model("ScientificPublishingApplication", applicationSchema);
