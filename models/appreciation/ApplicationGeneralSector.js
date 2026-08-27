//التقديم للجائزة التقديرية فى العلوم العام

const { Schema, model, Types } = require("mongoose");
const applicantInfoSchema = require("../../subschemas/applicantInfo");
const internationalPublishingSchema = require("../../subschemas/internationalPublishing");
const scientificActivitySchema = require("../../subschemas/scientificActivity");
const administrativePositionSchema = require("../../subschemas/administrativePosition");
const communityActivityEntrySchema = require("../../subschemas/communityActivityEntry");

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
      default: "draft",
    },
    referenceCode: { type: String, unique: true, sparse: true },
    finalAvgScore: { type: Number, min: 0, max: 100 },
    internationalPublishing: internationalPublishingSchema,
    scientificActivity: scientificActivitySchema,
    communityActivity: [communityActivityEntrySchema],
    administrativePosition: administrativePositionSchema,
  },
  { timestamps: true },
);

module.exports = model(
  "AppreciationApplicationGeneralSector",
  applicationGeneralSectorSchema,
);
