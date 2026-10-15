const { Schema, model, Types } = require("mongoose");
const internationalPublishingSchema = require("../../../subschemas/internationalPublishing");
const scientificActivitySchema = require("../../../subschemas/scientificActivity");
const administrativePositionSchema = require("../../../subschemas/administrativePosition");
const communityActivityEntrySchema = require("../../../subschemas/communityActivityEntry");

const applicationGeneralSectorSchema = new Schema(
  {
    _id: { type: Types.ObjectId, auto: true },
    referenceCode: { type: String, default: null },
    awardId: { type: Types.ObjectId, ref: "Award" },
    applicantId: { type: Types.ObjectId, ref: "User" },
    judgmentIds: [{ type: Types.ObjectId, ref: "User" }],
    judgmentsBy: [{ type: Types.ObjectId, ref: "User" }],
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
    finalAvgScore: { type: Number, min: 0, max: 100 },
    internationalPublishing: internationalPublishingSchema,
    scientificActivity: scientificActivitySchema,
    communityActivity: [communityActivityEntrySchema],
    administrativePosition: administrativePositionSchema,
  },
  { timestamps: true },
);

// الرقم المرجعي فريد بس لما يكون موجود (المسودات بتفضل null)
applicationGeneralSectorSchema.index(
  { referenceCode: 1 },
  { unique: true, partialFilterExpression: { referenceCode: { $type: "string" } } },
);

module.exports = model(
  "AppreciationApplicationGeneralSector",
  applicationGeneralSectorSchema,
);
