//التقديم على جائزة التفوق فى قطاعات العلوم العامة
const { Schema, model, Types } = require("mongoose");
const applicantInfoSchema = require("../../subschemas/applicantInfo");
const internationalPublishingSchema = require("../../subschemas/internationalPublishing");
const journalEntrySchema = require("../../subschemas/journalEntry");
const scientificActivitySchema = require("../../subschemas/scientificActivity");

const applicationGeneralSectorSchema = new Schema(
  {
    applicantId: { type: Types.ObjectId, ref: "User" },
    judgmentIds: [{ type: Types.ObjectId, ref: "User" }],
    awardId: { type: Types.ObjectId, ref: "Award" },
    judgmentsBy: [{ type: Types.ObjectId, ref: "User" }],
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
      default: "pending",
    },
    referenceCode: { type: String, unique: true, sparse: true },
    finalAvgScore: { type: Number, min: 0, max: 100 },
    internationalPublishing: internationalPublishingSchema,
    internationalResearchEvaluation: {
      journals: [journalEntrySchema],
    },
    scientificActivity: scientificActivitySchema,
  },
  { timestamps: true },
);

module.exports = model(
  "SuperiorityApplicationGeneralSector",
  applicationGeneralSectorSchema,
);
