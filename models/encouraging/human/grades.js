// درجات التقييم المقترح — جائزة الجامعة التشجيعية، قطاع العلوم الإنسانية.
// تُكتب دائمًا من السيرفر عبر upsertSuggestedGrades (محسوبة من scoringConfig)،
// ومخطط evaluation هنا نفسه مخطط تقييم المحكّم لضمان نفس السقوف.

const { Schema, model } = require("mongoose");
const config = require("../../../utils/encouraging/human/scoringConfig");
const {
  buildEvaluationSchema,
} = require("./evaluationSchemaFactory");

const evaluationSchema = buildEvaluationSchema(config);

const gradesSchema = new Schema(
  {
    awardId: { type: Schema.Types.ObjectId, ref: "Award" },
    applicantId: { type: Schema.Types.ObjectId, ref: "User" },
    application: {
      type: Schema.Types.ObjectId,
      ref: "EncouragingApplicationHumanSector",
    },
    evaluation: evaluationSchema,
    scoreDetails: { type: [Schema.Types.Mixed], default: [] },
  },
  { timestamps: true },
);

gradesSchema.index({ application: 1 }, { unique: true });

module.exports = model("EncouragingGradesHumanSector", gradesSchema);
