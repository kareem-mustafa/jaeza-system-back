// مصدر الحقيقة الوحيد لأقصى درجات التقييم (جائزة التقديرية - العلوم).
// لا توجد imports هنا عن قصد: الموديل والـvalidators و`config/formRules.js`
// (الذي يُرسل للواجهة الأمامية كـmetadata) تستورد جميعها من هذا الملف دون
// حدوث circular import مع موديلات Mongoose.

const EVALUATION_LIMITS = {
  // أ) النشر العلمي الدولي (40)
  scipScore: { total: 40, citationsScore: 15, hindexScore: 25 },
  // ب) النشاط العلمي (40) — بنود 1-6 بسقف 5 والبند 7 بسقف 10
  scientificActivity: {
    total: 40,
    awardsGrantsPatents: 5,
    scientificBodyMembership: 5,
    conferenceParticipation: 5,
    thesisSupervision: 5,
    publishedWorks: 5,
    reviewActivities: 5,
    fundedResearch: 10,
  },
  // ج) النشاط المجتمعي والمناصب الإدارية (20) = أنشطة (15) + مناصب (5)
  communityActivity: {
    total: 20,
    communityActivitySub: 15,
    administrativePositions: 5,
  },
  finalScore: 100,
};

module.exports = { EVALUATION_LIMITS };
