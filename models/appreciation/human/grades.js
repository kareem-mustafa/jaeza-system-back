// درجات التقييم المقترح — جائزة الجامعة التقديرية، قطاع العلوم الإنسانية.
const { Schema, model } = require("mongoose");
const config = require("../../../utils/appreciation/human/scoringConfig");
const { calculateGrades } = require("../../../utils/appreciation/human/humanGrades");
const {
  buildEvaluationSchema,
} = require("../../humanAwards/evaluationSchemaFactory");

const evaluationSchema = buildEvaluationSchema(config);

const gradesSchema = new Schema(
  {
    awardId: { type: Schema.Types.ObjectId, ref: "Award" },
    applicantId: { type: Schema.Types.ObjectId, ref: "User" },
    application: {
      type: Schema.Types.ObjectId,
      ref: "AppreciationApplicationHumanSector",
    },
    evaluation: evaluationSchema,
    scoreDetails: { type: [Schema.Types.Mixed], default: [] },
  },
  { timestamps: true },
);

gradesSchema.index({ application: 1 }, { unique: true });

gradesSchema.pre("validate", async function () {
  await this.populate("application");
  if (!this.application) return;

  const applicationData =
    typeof this.application.toObject === "function"
      ? this.application.toObject()
      : this.application;

  const { evaluation, scoreDetails } = calculateGrades(applicationData);
  this.evaluation = evaluation;
  this.scoreDetails = scoreDetails;
});

gradesSchema.statics.recalculate = async function (applicationId, extra = {}) {
  let doc = await this.findOne({ application: applicationId });
  if (!doc) doc = new this({ application: applicationId, ...extra });
  return doc.save();
};

module.exports = model("AppreciationGradesHumanSector", gradesSchema);
