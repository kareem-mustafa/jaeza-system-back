// نموذج Mongoose لـالجائزة التشجيعية للقطاع الإنساني: model EncouragingApplicationHumanSector، الحقول: _id، referenceCode، awardId، applicantId، judgmentIds، replacedJudges، judgmentsBy، judgeProgress.
const { Schema, model, Types } = require("mongoose");
const councilResearchSchema = require("../../../subschemas/encouraging/human/councilResearch");
const internationalResearchSchema = require("../../../subschemas/encouraging/human/internationalResearch");
const scientificInternationalResearchSchema = require("../../../subschemas/encouraging/human/scientificInternationalResearch");
const scientificActivitySchema = require("../../../subschemas/encouraging/human/scientificActivity");
const {
  HUMAN_AWARD_STATUS_VALUES,
  STATUS,
} = require("../../../utils/encouraging/human/status");
const {
  JUDGE_PROGRESS_STATUS,
  JUDGE_PROGRESS_STATUS_VALUES,
} = require("../../../utils/encouraging/human/status");

const { applicationLifecyclePlugin } = require("../../global/applicationLifecyclePlugin");

const statusHistorySchema = new Schema(
  {
    changedBy: { type: Types.ObjectId, ref: "User" },
    from: { type: String, enum: HUMAN_AWARD_STATUS_VALUES, required: true },
    to: { type: String, enum: HUMAN_AWARD_STATUS_VALUES, required: true },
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
    
    
    finalAvgScore: { type: Number, min: 0, default: null },

    status: {
      type: String,
      enum: HUMAN_AWARD_STATUS_VALUES,
      default: STATUS.DRAFT,
    },
    statusReason: { type: String, default: null },
    statusHistory: { type: [statusHistorySchema], default: [] },


    councilApprovedResearch: [councilResearchSchema],
    internationalResearchEvaluation: {
      type: [internationalResearchSchema],
      default: [],
    },
    scientificInternationalResearch: {
      type: [scientificInternationalResearchSchema],
      default: [],
    },
    scientificActivity: scientificActivitySchema,
  },
  { timestamps: true },
);



applicationHumanSectorSchema.index({ status: 1, createdAt: -1 });
applicationHumanSectorSchema.index({ applicantId: 1, status: 1, createdAt: -1 });
applicationHumanSectorSchema.index({ applicantId: 1, createdAt: -1 });
applicationHumanSectorSchema.index({ awardId: 1, status: 1 });
applicationHumanSectorSchema.index(
  { referenceCode: 1 },
  { unique: true, partialFilterExpression: { referenceCode: { $type: "string" } } },
);

applicationHumanSectorSchema.plugin(applicationLifecyclePlugin);

module.exports = model(
  "EncouragingApplicationHumanSector",
  applicationHumanSectorSchema,
);
