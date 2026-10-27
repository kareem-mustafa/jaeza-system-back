// مصدر الحقيقة الوحيد لأقصى درجات التقييم (جائزة التفوق - العلوم).
// لا توجد imports هنا عن قصد: الموديل والـvalidators و`config/formRules.js`
// (الذي يُرسل للواجهة الأمامية كـmetadata) تستورد جميعها من هذا الملف دون
// حدوث circular import مع موديلات Mongoose.

const EVALUATION_LIMITS = {
  // أ) النشر العلمي الدولي (35)
  scipScore: { total: 35, citationsScore: 15, hindexScore: 20 },
  // ب) التقييم العلمي للبحوث الدولية (30) — 6 أبحاث: 6×4 للـ Quartile + 6×1 للدور
  internationalResearchEvaluationScore: {
    total: 30,
    researchRoleScore: 6,
    quartileScore: 24,
  },
  // ج) النشاط العلمي (35)
  scientificActivity: {
    total: 35,
    awardsGrantsPatents: 6,
    scientificBodyMembership: 4,
    conferenceParticipation: 4,
    thesisSupervision: 4,
    publishedWorks: 3,
    reviewActivities: 3,
    fundedResearch: 6,
    communityActivities: 5,
  },
  finalScore: 100,
};

module.exports = { EVALUATION_LIMITS };
