//تقييم التقديم على جائزة التفوق فى قطاعات العلوم العامة
const { Schema, model, Types } = require("mongoose");
const {
  EVALUATION_LIMITS: L,
  calculateGrades,
} = require("../../../utils/superiority/general/generalSectorGrades");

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
    _id: { type: Types.ObjectId, auto: true },
    awardId: { type: Types.ObjectId, ref: "Award" },
    applicantId: { type: Types.ObjectId, ref: "User" },
    application: {
      type: Types.ObjectId,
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
gradesSchema.pre("validate", async function () {
  await this.populate("application");
  if (!this.application) return;
  const { evaluation, scoreDetails } = calculateGrades(this.application);
  this.evaluation = evaluation;
  this.scoreDetails = scoreDetails;
});

module.exports = model("SuperiorityGradesGeneralSector", gradesSchema);