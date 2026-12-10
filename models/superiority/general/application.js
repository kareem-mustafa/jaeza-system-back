// نموذج Mongoose لـجائزة التفوق للقطاع العام: model SuperiorityApplicationGeneralSector، الحقول: _id، referenceCode، awardId، applicantId، judgmentIds، replacedJudges، judgmentsBy، judgeProgress.
const { Schema, model, Types } = require("mongoose");
const internationalPublishingSchema = require("../../../subschemas/superiority/general/internationalPublishing");
const internationalResearchSchema = require("../../../subschemas/superiority/general/internationalResearch");
const scientificActivitySchema = require("../../../subschemas/superiority/general/scientificActivity");
const {
  GENERAL_AWARD_STATUS_VALUES,
  STATUS,
  MAX_GENERAL_RESEARCH_ENTRIES,
} = require("../../../utils/superiority/general/status");
const {
  JUDGE_PROGRESS_STATUS,
  JUDGE_PROGRESS_STATUS_VALUES,
} = require("../../../utils/superiority/general/status");

const { applicationLifecyclePlugin } = require("../../global/applicationLifecyclePlugin");

const statusHistorySchema = new Schema(
  {
    changedBy: { type: Types.ObjectId, ref: "User" },
    from: { type: String, enum: GENERAL_AWARD_STATUS_VALUES, required: true },
    to: { type: String, enum: GENERAL_AWARD_STATUS_VALUES, required: true },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const judgeProgressSchema = new Schema(
  {
    judgeId: { type: Types.ObjectId, ref: "User", required: true },
    slot: { type: String, enum: ["primary", "fourth"], default: "primary" },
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

const replacedJudgeSchema = new Schema(
  {
    judge: { type: Types.ObjectId, ref: "User", required: true },
    replacedAt: { type: Date, default: Date.now },
    replacedBy: { type: Types.ObjectId, ref: "User" },
     
    slot: { type: String, enum: ["primary", "fourth"], default: "primary" },
     
    evaluation: { type: Schema.Types.Mixed, default: null },
    finalScore: { type: Number, default: null },
    statusOfJudgment: { type: String, default: "مستبدل" },
  },
  { _id: false },
);

const applicationGeneralSectorSchema = new Schema(
  {
    _id: { type: Types.ObjectId, auto: true },

    referenceCode: { type: String, default: null },

    awardId: { type: Types.ObjectId, ref: "Award" },
    applicantId: { type: Types.ObjectId, ref: "User" },
    judgmentIds: [{ type: Types.ObjectId, ref: "User" }],
    replacedJudges: { type: [replacedJudgeSchema], default: [] },
    judgmentsBy: [{ type: Types.ObjectId, ref: "User" }],
    judgeProgress: { type: [judgeProgressSchema], default: [] },
    
    
    finalAvgScore: { type: Number, min: 0, default: null },

    status: {
      type: String,
      enum: GENERAL_AWARD_STATUS_VALUES,
      default: STATUS.DRAFT,
    },
    statusReason: { type: String, default: null },
    statusHistory: { type: [statusHistorySchema], default: [] },

    
    internationalPublishing: internationalPublishingSchema,
    
    internationalResearchEvaluation: {
      type: [internationalResearchSchema],
      validate: {
        validator: (arr) => (arr?.length || 0) <= MAX_GENERAL_RESEARCH_ENTRIES,
        message: `لا يمكن إضافة أكثر من ${MAX_GENERAL_RESEARCH_ENTRIES} أبحاث علمية`,
      },
      default: [],
    },
    
    scientificActivity: scientificActivitySchema,
  },
  { timestamps: true },
);

applicationGeneralSectorSchema.index({ status: 1, createdAt: -1 });
applicationGeneralSectorSchema.index({ applicantId: 1, status: 1, createdAt: -1 });
applicationGeneralSectorSchema.index({ applicantId: 1, createdAt: -1 });
applicationGeneralSectorSchema.index({ awardId: 1, status: 1 });
applicationGeneralSectorSchema.index(
  { referenceCode: 1 },
  { unique: true, partialFilterExpression: { referenceCode: { $type: "string" } } },
);

applicationGeneralSectorSchema.plugin(applicationLifecyclePlugin);

module.exports = model(
  "SuperiorityApplicationGeneralSector",
  applicationGeneralSectorSchema,
);
