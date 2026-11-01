const { Schema, model, Types } = require("mongoose");
const internationalPublishingSchema = require("../../../subschemas/internationalPublishing");
const humanCouncilResearchEntrySchema = require("../../../subschemas/humanCouncilResearchEntry");
const humanInternationalResearchEntrySchema = require("../../../subschemas/humanInternationalResearchEntry");
const scientificActivitySchema = require("../../../subschemas/scientificActivity");
const {
  ENCOURAGING_STATUS_VALUES,
  STATUS,
  MAX_ENCOURAGING_RESEARCH_ENTRIES,
} = require("../../../utils/applicationStatus");
const {
  JUDGE_PROGRESS_STATUS,
  JUDGE_PROGRESS_STATUS_VALUES,
} = require("../../../utils/superiority/general/judgeProgress");

/* ================================================================== */
/* سجل تغيّر الحالات                                                    */
/* ================================================================== */

const statusHistorySchema = new Schema(
  {
    changedBy: { type: Types.ObjectId, ref: "User" },
    from: { type: String, enum: ENCOURAGING_STATUS_VALUES, required: true },
    to: { type: String, enum: ENCOURAGING_STATUS_VALUES, required: true },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

/* تقدّم كل محكّم: لم يبدأ / بدأ / أنهى */
const judgeProgressSchema = new Schema(
  {
    judgeId: { type: Types.ObjectId, ref: "User", required: true },
    status: {
      type: String,
      enum: JUDGE_PROGRESS_STATUS_VALUES,
      default: JUDGE_PROGRESS_STATUS.NOT_STARTED,
    },
    startedAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
  },
  { _id: false },
);

/* كل محكّم اتستبدل */
const replacedJudgeSchema = new Schema(
  {
    judge: { type: Types.ObjectId, ref: "User", required: true },
    replacedAt: { type: Date, default: Date.now },
    replacedBy: { type: Types.ObjectId, ref: "User" },
    reason: { type: String, default: null },
  },
  { _id: false },
);

const applicationHumanSectorSchema = new Schema(
  {
    _id: { type: Types.ObjectId, auto: true },

    referenceCode: { type: String, default: null },

    awardId: { type: Types.ObjectId, ref: "Award" },
    applicantId: { type: Types.ObjectId, ref: "User" },
    judgmentIds: [{ type: Types.ObjectId, ref: "User" }],
    replacedJudges: { type: [replacedJudgeSchema], default: [] },
    judgmentsBy: [{ type: Types.ObjectId, ref: "User" }],
    judgeProgress: { type: [judgeProgressSchema], default: [] },

    status: {
      type: String,
      enum: ENCOURAGING_STATUS_VALUES,
      default: STATUS.DRAFT,
    },
    statusReason: { type: String, default: null },
    statusHistory: { type: [statusHistorySchema], default: [] },

    finalAvgScore: { type: Number, min: 0, max: 100 },

    internationalPublishing: internationalPublishingSchema,
    councilApprovedResearch: [humanCouncilResearchEntrySchema],
    internationalResearchEvaluation: {
      type: [humanInternationalResearchEntrySchema],
      validate: {
        validator: (arr) => arr.length <= MAX_ENCOURAGING_RESEARCH_ENTRIES,
        message: `لا يمكن إضافة أكثر من ${MAX_ENCOURAGING_RESEARCH_ENTRIES} أبحاث علمية`,
      },
      default: [],
    },
    scientificActivity: scientificActivitySchema,
  },
  { timestamps: true },
);

applicationHumanSectorSchema.index({ status: 1 });
applicationHumanSectorSchema.index({ judgmentIds: 1, status: 1 });
applicationHumanSectorSchema.index({ applicantId: 1, status: 1, createdAt: -1 });
applicationHumanSectorSchema.index({ awardId: 1, status: 1 });
applicationHumanSectorSchema.index(
  { referenceCode: 1 },
  { unique: true, partialFilterExpression: { referenceCode: { $type: "string" } } },
);
applicationHumanSectorSchema.index({ createdAt: -1 });
applicationHumanSectorSchema.index({ judgmentIds: 1, createdAt: -1 });

module.exports = model(
  "EncouragingApplicationHumanSector",
  applicationHumanSectorSchema,
);
