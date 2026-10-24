const { Schema, model, Types } = require("mongoose");

const evaluationSchema = new Schema(
  {
    // القسم أ: النشر العلمي = 40
    councilApprovedResearchScore: { type: Number, min: 0, max: 40 },
    // القسم ب: التقييم العلمي للبحوث الدولية = 20
    internationalResearchEvaluationScore: {
      total: { type: Number, min: 0, max: 20 },
      researchRoleScore: { type: Number, min: 0, max: 4 },
      publicationTierScore: { type: Number, min: 0, max: 16 },
    },
    // القسم ج = 40 (الجزء الأول 25 + بلوك 6 بحد أقصى 15)
    scientificActivity: {
      awardsGrantsPatents: { type: Number, min: 0, max: 5 },
      scientificBodyMembership: { type: Number, min: 0, max: 5 },
      conferenceParticipation: { type: Number, min: 0, max: 5 },
      thesisSupervision: { type: Number, min: 0, max: 5 },
      // بلوك 5: الحد الأقصى على المجموعة فقط
      combinedGroupScore: { type: Number, min: 0, max: 5 },
      // مكونات داخلية لبلوك 5 (للعرض فقط، من غير حد مستقل ومش بتدخل في المجموع)
      publicationsScore: { type: Number, min: 0 },
      reviewActivitiesScore: { type: Number, min: 0 },
      translationWorksScore: { type: Number, min: 0 },
      fundedResearchScore: { type: Number, min: 0 },
      // بلوك 6: الحد الأقصى 15 على المجموع
      studyPrograms: { type: Number, min: 0, max: 2 },
      nationalProjects: { type: Number, min: 0, max: 3 },
      caravansConsultations: { type: Number, min: 0, max: 2 },
      communityPrograms: { type: Number, min: 0, max: 2 },
      charitableAssociations: { type: Number, min: 0, max: 2 },
      publicServiceWorks: { type: Number, min: 0, max: 2 },
      qualityActivities: { type: Number, min: 0 },
      studentCommunityActivities: { type: Number, min: 0 },
      administrativePositions: { type: Number, min: 0 },
      // الأنشطة الجامعية: من غير درجة (TODO)
      universityActivities: { type: Number, min: 0 },
    },
    // مجموع القسم ج (مقصوص عند 40)
    scientificActivityTotal: { type: Number, min: 0, max: 40 },
    finalScore: { type: Number, min: 0, max: 100 },
  },
  { _id: false },
);

const evaluationHumanSectorSchema = new Schema(
  {
    _id: { type: Types.ObjectId, auto: true },
    awardId: { type: Types.ObjectId, ref: "Award" },
    applicantId: { type: Types.ObjectId, ref: "User" },
    judgmentId: { type: Types.ObjectId, ref: "User" },
    application: {
      type: Types.ObjectId,
      ref: "SuperiorityApplicationHumanSector",
    },
    evaluation: evaluationSchema,
    statusOfJudgment: {
      type: String,
      enum: ["قيد المراجعة", "مقبول", "مرفوض", "مستبدل"],
      default: "قيد المراجعة",
    },
  },
  { timestamps: true },
);

module.exports = model(
  "SuperiorityEvaluationHumanSector",
  evaluationHumanSectorSchema,
);