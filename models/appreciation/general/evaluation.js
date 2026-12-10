// نموذج Mongoose لـالجائزة التقديرية للقطاع العام: model AppreciationEvaluationGeneralSector، الحقول: _id، awardId، applicantId، judgeId، application، evaluation، myFinalScore، statusOfJudgment.
const { Schema, model } = require("mongoose");
const config = require("../../../utils/appreciation/general/scoring");
const {
  buildEvaluationSchema,
} = require("./evaluationSchemaFactory");

const evaluationSchema = buildEvaluationSchema(config);

const evaluationGeneralSectorSchema = new Schema(
  {
    _id: { type: Schema.Types.ObjectId, auto: true },
    awardId: { type: Schema.Types.ObjectId, ref: "Award" },
    applicantId: { type: Schema.Types.ObjectId, ref: "User" },
    judgeId: { type: Schema.Types.ObjectId, ref: "User" },
    application: {
      type: Schema.Types.ObjectId,
      ref: "AppreciationApplicationGeneralSector",
    },
    evaluation: evaluationSchema,
    
    myFinalScore: {
      type: Number,
      min: 0,
      max: config.limits.finalScore,
      default: null,
    },
    statusOfJudgment: {
      type: String,
      enum: ["قيد المراجعة", "مقبول", "مرفوض", "مستبدل"],
      default: "قيد المراجعة",
    },
    lockedByJudgeAt: { type: Date, default: null },
  },
  { timestamps: true },
);

evaluationGeneralSectorSchema.index(
  { application: 1, judgeId: 1 },
  { unique: true, partialFilterExpression: { judgeId: { $type: "objectId" } } },
);

module.exports = model(
  "AppreciationEvaluationGeneralSector",
  evaluationGeneralSectorSchema,
);
