//التقديم على جائزة التفوق فى قطاعات العلوم الانسانية
const { Schema, model, Types } = require("mongoose");
const applicantInfoSchema = require("../../subschemas/applicantInfo");
const internationalPublishingSchema = require("../../subschemas/internationalPublishing");
const researchEntrySchema = require("../../subschemas/researchEntry");
const scientificActivitySchema = require("../../subschemas/scientificActivity");

const applicationHumanSectorSchema = new Schema(
  {
    applicantId: { type: Types.ObjectId, ref: "User" },
    judgmentIds: [{ type: Types.ObjectId, ref: "User" }],
    judgmentsBy: [{ type: Types.ObjectId, ref: "User" }],
    awardId: { type: Types.ObjectId, ref: "Award" },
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
    referenceCode: { type: String, unique: true, sparse: true },
    finalAvgScore: { type: Number, min: 0, max: 100 },
    internationalPublishing: internationalPublishingSchema,
    // "Research published in specialized journals peer-reviewed by the
    // Supreme Council of Universities" - array, tier discriminates the
    // original isFromOneToThree/isFromFourToSeven/... flags
    councilApprovedResearch: [researchEntrySchema],
    // "Scientific evaluation of international research" - array, same shape
    internationalResearchEvaluation: [researchEntrySchema],
    scientificActivity: scientificActivitySchema,
  },
  { timestamps: true },
);

module.exports = model(
  "SuperiorityApplicationHumanSector",
  applicationHumanSectorSchema,
);
