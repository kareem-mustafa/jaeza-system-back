//التقديم للجائزة التقديرية فى العلوم الانسانية
const { Schema, model, Types } = require("mongoose");
const applicantInfoSchema = require("../../subschemas/applicantInfo");
const researchEntrySchema = require("../../subschemas/researchEntry");
const scientificActivitySchema = require("../../subschemas/scientificActivity");
const administrativePositionSchema = require("../../subschemas/administrativePosition");
const communityActivityEntrySchema = require("../../subschemas/communityActivityEntry");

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
    internationalPublishing: { type: Schema.Types.Mixed },
    councilApprovedResearch: [researchEntrySchema],
    scientificActivity: scientificActivitySchema,
    communityActivity: [communityActivityEntrySchema],
    administrativePosition: administrativePositionSchema,
  },
  { timestamps: true },
);

module.exports = model(
  "AppreciationApplicationHumanSector",
  applicationHumanSectorSchema,
);
