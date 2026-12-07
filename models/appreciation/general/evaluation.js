// تقييم المحكّم — جائزة الجامعة التقديرية، القطاع العلمي (استمارة 21).
const { Schema, model } = require("mongoose");
const config = require("../../../utils/appreciation/general/scoringConfig");
const {
  buildEvaluationSchema,
} = require("./evaluationSchemaFactory");

const evaluationSchema = buildEvaluationSchema(config);

const evaluationGeneralSectorSchema = new Schema(
  {
    _id: { type: Schema.Types.ObjectId, auto: true },
    awardId: { type: Schema.Types.ObjectId, ref: "Award" },
    applicantId: { type: Schema.Types.ObjectId, ref: "User" },
    judgmentId: { type: Schema.Types.ObjectId, ref: "User" },
    application: {
      type: Schema.Types.ObjectId,
      ref: "AppreciationApplicationGeneralSector",
    },
    evaluation: evaluationSchema,
    // متوسط درجات المحكّمين المحتسبة (snapshot يُكتب في كل حفظ/تغيير حالة)
    finalAvgScore: {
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
  { application: 1, judgmentId: 1 },
  { unique: true },
);

module.exports = model(
  "AppreciationEvaluationGeneralSector",
  evaluationGeneralSectorSchema,
);
