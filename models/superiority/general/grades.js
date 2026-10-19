//تقييم التقديم على جائزة التفوق فى قطاعات العلوم العامة
const { Schema, model } = require("mongoose");
const {
  EVALUATION_LIMITS: L,
  calculateGrades,
} = require("../../../utils/superiority/general/generalSectorGrades");

const DEBUG_GRADES = process.env.DEBUG_GRADES === "true";

const evaluationSchema = new Schema(
  {
    scipScore: {
      total: { type: Number, min: 0, max: L.scipScore.total },
      citationsScore: { type: Number, min: 0, max: L.scipScore.citationsScore },
      hindexScore: { type: Number, min: 0, max: L.scipScore.hindexScore },
    },
    internationalResearchEvaluationScore: {
      total: { type: Number, min: 0, max: L.internationalResearchEvaluationScore.total },
      researchRoleScore: {
        type: Number,
        min: 0,
        max: L.internationalResearchEvaluationScore.researchRoleScore,
      },
      quartileScore: {
        type: Number,
        min: 0,
        max: L.internationalResearchEvaluationScore.quartileScore,
      },
    },
    scientificActivity: {
      total: { type: Number, min: 0, max: L.scientificActivity.total },
      awardsGrantsPatents: {
        type: Number,
        min: 0,
        max: L.scientificActivity.awardsGrantsPatents,
      },
      scientificBodyMembership: {
        type: Number,
        min: 0,
        max: L.scientificActivity.scientificBodyMembership,
      },
      conferenceParticipation: {
        type: Number,
        min: 0,
        max: L.scientificActivity.conferenceParticipation,
      },
      thesisSupervision: {
        type: Number,
        min: 0,
        max: L.scientificActivity.thesisSupervision,
      },
      publishedWorks: {
        type: Number,
        min: 0,
        max: L.scientificActivity.publishedWorks,
      },
      reviewActivities: {
        type: Number,
        min: 0,
        max: L.scientificActivity.reviewActivities,
      },
      fundedResearch: {
        type: Number,
        min: 0,
        max: L.scientificActivity.fundedResearch,
      },
      communityActivities: {
        type: Number,
        min: 0,
        max: L.scientificActivity.communityActivities,
      },
    },
    finalScore: { type: Number, min: 0, max: L.finalScore },
  },
  { _id: false },
);

const gradesSchema = new Schema(
  {
    awardId: { type: Schema.Types.ObjectId, ref: "Award" },
    applicantId: { type: Schema.Types.ObjectId, ref: "User" },
    application: {
      type: Schema.Types.ObjectId,
      ref: "SuperiorityApplicationGeneralSector",
    },
    evaluation: evaluationSchema,
    scoreDetails: { type: [Schema.Types.Mixed], default: [] },
  },
  { timestamps: true },
);

// مستند درجات واحد لكل طلب (بيمنع التكرار لو اتعمل upsert متزامن).
// ملحوظة: لو فيه مستندات مكررة قديمة لازم تتمسح قبل ما الـ index يتبني.
gradesSchema.index({ application: 1 }, { unique: true });

// بيُعاد الحساب من الطلب المرتبط كل مرة Grades يتعمل له save (دالة نقية في utils).
// ملحوظة: الـ hook ده مبيشتغلش مع findOneAndUpdate / updateOne / upsert.
// لإعادة الحساب في الحالات دي استخدم Grades.recalculate(applicationId).
gradesSchema.pre("validate", async function () {
  await this.populate("application");
  if (!this.application) return;

  // نبعت plain object للدالة النقية بدل Mongoose document
  // (عشان ما يحصلش مشاكل مع spread / Object.keys / getters).
  const applicationData =
    typeof this.application.toObject === "function"
      ? this.application.toObject()
      : this.application;

  const { evaluation, scoreDetails } = calculateGrades(applicationData);

  if (DEBUG_GRADES) {
    console.log("[Grades] application:", String(applicationData._id));
    console.log("[Grades] scipScore result:", JSON.stringify(evaluation?.scipScore));
    console.log("[Grades] scipScore limits:", JSON.stringify(L.scipScore));
  }

  this.evaluation = evaluation;
  this.scoreDetails = scoreDetails;
});

// إعادة حساب الدرجات لطلب معين (بيمر على save فيشغّل الـ hook).
// لو مفيش مستند درجات للطلب ده بيتعمل واحد جديد.
gradesSchema.statics.recalculate = async function (applicationId, extra = {}) {
  let doc = await this.findOne({ application: applicationId });
  if (!doc) doc = new this({ application: applicationId, ...extra });
  return doc.save();
};

module.exports = model("SuperiorityGradesGeneralSector", gradesSchema);