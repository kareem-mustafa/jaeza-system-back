const { Schema, model, Types } = require("mongoose");
const internationalPublishingSchema = require("../../../subschemas/internationalPublishing");
const humanCouncilResearchEntrySchema = require("../../../subschemas/humanCouncilResearchEntry");
const humanInternationalResearchEntrySchema = require("../../../subschemas/humanInternationalResearchEntry");
const scientificActivitySchema = require("../../../subschemas/scientificActivity");

const applicationHumanSectorSchema = new Schema(
  {
    _id: { type: Types.ObjectId, auto: true },
    referenceCode: { type: String, default: null },
    awardId: { type: Types.ObjectId, ref: "Award" },
    applicantId: { type: Types.ObjectId, ref: "User" },
    preciseSpecialization: { type: String, default: null },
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
    councilApprovedResearch: [humanCouncilResearchEntrySchema],
    internationalResearchEvaluation: [humanInternationalResearchEntrySchema],
    scientificActivity: scientificActivitySchema,
  },
  { timestamps: true },
);

// الرقم المرجعي فريد بس لما يكون موجود (المسودات بتفضل null)
// ⚠️ partialFilterExpression: { referenceCode: { $type: "string" } }
// يمنع index من تطبيق uniqueness على null values (المسودات).
applicationHumanSectorSchema.index(
  { referenceCode: 1 },
  { unique: true, partialFilterExpression: { referenceCode: { $type: "string" } } },
);

module.exports = model(
  "SuperiorityApplicationHumanSector",
  applicationHumanSectorSchema,
);
