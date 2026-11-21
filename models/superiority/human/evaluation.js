const { Schema, model, Types } = require("mongoose");
const { researchEvaluationsField } = require("../../humanAwards/researchEvaluationsField");

// الاستمارة الجديدة: أ (النشر العلمي) = 55، ب (الأنشطة) = 45، الإجمالي = 100.
// الحقول القديمة (researchRoleScore / publicationTierScore) محفوظة اختيارية
// عشان التقييمات المخزّنة قبل التعديل تفضل تتقرأ، والتقييمات الجديدة مبتكتبهاش.
const evaluationSchema = new Schema(
  {
    // أ-1: أبحاث المجلس الأعلى = 20
    councilApprovedResearchScore: { type: Number, min: 0, max: 20 },
    // أ-2: الأبحاث الدولية = 35 (دور الباحث جزء من جدول الدرجة)
    internationalResearchEvaluationScore: {
      total: { type: Number, min: 0, max: 35 },
      researchRoleScore: { type: Number, min: 0, max: 4 }, // legacy
      publicationTierScore: { type: Number, min: 0, max: 16 }, // legacy
    },
    // ب: الأنشطة = 45 (بنود 1-5 بحد 7 لكل بند + بلوك 6 بحد 10)
    scientificActivity: {
      awardsGrantsPatents: { type: Number, min: 0, max: 7 },
      scientificBodyMembership: { type: Number, min: 0, max: 7 },
      conferenceParticipation: { type: Number, min: 0, max: 7 },
      thesisSupervision: { type: Number, min: 0, max: 7 },
      // بلوك 5: الحد الأقصى على المجموعة فقط
      combinedGroupScore: { type: Number, min: 0, max: 7 },
      // مكونات داخلية لبلوك 5 (للعرض فقط، من غير حد مستقل ومش بتدخل في المجموع)
      publicationsScore: { type: Number, min: 0 },
      reviewActivitiesScore: { type: Number, min: 0 },
      translationWorksScore: { type: Number, min: 0 },
      fundedResearchScore: { type: Number, min: 0 },
      // بلوك 6: الحد الأقصى 10 على المجموع
      studyPrograms: { type: Number, min: 0, max: 2 },
      nationalProjects: { type: Number, min: 0, max: 3 },
      caravansConsultations: { type: Number, min: 0, max: 2 },
      communityPrograms: { type: Number, min: 0, max: 2 },
      charitableAssociations: { type: Number, min: 0, max: 2 },
      publicServiceWorks: { type: Number, min: 0, max: 2 },
      studentCommunityActivities: { type: Number, min: 0, max: 2 },
      qualityActivities: { type: Number, min: 0 },
      administrativePositions: { type: Number, min: 0 },
      // الأنشطة الجامعية: من غير درجة
      universityActivities: { type: Number, min: 0 },
    },
    // مجموع قسم ب (الأنشطة)، مقصوص عند 45. الاسم قديم ومحفوظ للتوافق مع الـ PDF
    scientificActivityTotal: { type: Number, min: 0, max: 45 },

    // ملاحظة المحكّم لكل بحث (الدرجات نفسها محسوبة من السيرفر في هذه الجائزة)
    researchScores: [
      {
        _id: false,
        researchId: { type: Types.ObjectId },
        note: { type: String, trim: true, maxlength: 1000, default: "" },
      },
    ],

    // بيانات المحكّم في تذييل الاستمارة + ملاحظات البنود (مفتاح البند → نص الملاحظة)
    reviewer: {
      name: { type: String, trim: true, maxlength: 500, default: "" },
      nationalId: { type: String, trim: true, maxlength: 500, default: "" },
      mobile: { type: String, trim: true, maxlength: 500, default: "" },
      specialization: { type: String, trim: true, maxlength: 500, default: "" },
      signature: { type: String, trim: true, maxlength: 500, default: "" },
    },
    notes: { type: Schema.Types.Mixed, default: {} },

    researchEvaluations: researchEvaluationsField(),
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

evaluationHumanSectorSchema.index({ application: 1, judgmentId: 1 }, { unique: true });

module.exports = model(
  "SuperiorityEvaluationHumanSector",
  evaluationHumanSectorSchema,
);