//تقييم التقديم على جائزة التفوق فى قطاعات العلوم الانسانية
// الاستمارة الرسمية (عناصر التحكيم): أ = 55 (مجلس 20 + دولية 35) / ب = 45.
// الحساب يتم في utils/superiority/human/humanSectorGrades.js — الموديل للتخزين فقط.
const { Schema, model, Types } = require("mongoose");

const evaluationSchema = new Schema(
  {
    // أ-1: أبحاث المجلس الأعلى (آخر 5 سنين) — 20 درجة
    councilApprovedResearchScore: { type: Number, min: 0, max: 20 },
    // أ-2: الأبحاث الدولية (جدول الربع × دور الباحث × التخصص) — 35 درجة
    internationalResearchEvaluationScore: {
      total: { type: Number, min: 0, max: 35 },
    },
    scientificActivity: {
      // بنود 1-5: لكل بند سقف 7
      awardsGrantsPatents: { type: Number, min: 0, max: 7 },
      scientificBodyMembership: { type: Number, min: 0, max: 7 },
      conferenceParticipation: { type: Number, min: 0, max: 7 },
      thesisSupervision: { type: Number, min: 0, max: 7 },
      combinedGroupScore: { type: Number, min: 0, max: 7 },
      // مكونات بند 5 (للعرض فقط)
      publicationsScore: { type: Number, min: 0, max: 35 },
      reviewActivitiesScore: { type: Number, min: 0, max: 35 },
      translationWorksScore: { type: Number, min: 0, max: 35 },
      fundedResearchScore: { type: Number, min: 0, max: 35 },
      // بند 6 (الأنشطة الإدارية والمجتمعية) — مجموع البند كله مقصوص عند 10
      studyPrograms: { type: Number, min: 0, max: 2 },
      nationalProjects: { type: Number, min: 0, max: 3 },
      caravansConsultations: { type: Number, min: 0, max: 2 },
      communityPrograms: { type: Number, min: 0, max: 2 },
      charitableAssociations: { type: Number, min: 0, max: 2 },
      publicServiceWorks: { type: Number, min: 0, max: 2 },
      qualityActivities: { type: Number, min: 0, max: 10 },
      studentCommunityActivities: { type: Number, min: 0, max: 10 },
      administrativePositions: { type: Number, min: 0, max: 10 },
      universityActivities: { type: Number, min: 0, max: 0 },
    },
    // إجمالي قسم ب (الأنشطة) — 45 درجة
    scientificActivityTotal: { type: Number, min: 0, max: 45 },
    finalScore: { type: Number, min: 0, max: 100 },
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
      ref: "SuperiorityApplicationHumanSector",
    },
    evaluation: evaluationSchema,
    scoreDetails: { type: [Schema.Types.Mixed], default: [] },
  },
  { timestamps: true },
);

module.exports = model("SuperiorityGradesHumanSector", gradesSchema);
