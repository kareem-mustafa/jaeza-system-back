// إعدادات وسقوف تقييم جائزة الجامعة التقديرية — قطاع العلوم الإنسانية والتربوية والتجارية.
// كل جداول الدرجات والأوزان في scoringTables.js، وكل السقوف والبنود هنا.
// المحرّك نفسه في utils/humanAwards/scoringCore.js (نفسه المستخدم في التشجيعية).

const tables = require("../../humanAwards/scoringTables");

const config = {
  key: "appreciation",
  prizeTitle: "جائزة الجامعة التقديرية",

  limits: {
    // أ) النشر العلمي الدولي (40) — نفس جداول التشجيعية بدون قسم تقييم علمي منفصل
    publishing: 40,
    researchEvaluation: null,
    // ب) الأنشطة العلمية والمجتمعية (35)
    activity: { total: 35 },
    // ج) الأنشطة الإدارية والمجتمعية (25)
    community: {
      total: 25,
      communityActivitiesSub: 20,
      administrativePositions: 5,
    },
    finalScore: 100,
  },

  // تفصيل درجة كل بحث داخل قسم النشر (الدرجة كاملة من جدول الربع/الدور)
  researchDetail: {
    target: "publishing",
    // البحث الدولي: أعلى درجة في جدول الأرباع = 7
    maxResearchScore: 7,
    // بحث المجلس الأعلى: أعلى درجة في جدول تقييم المجلس = 5
    councilMaxResearchScore: 5,
    maxRoleScore: 1,
  },

  weights: {
    localAward: 0.5,
    localBodyMembership: 0.5,
  },

  activityItems: [
    {
      key: "awardsGrantsPatents",
      kind: "awardsGrantsPatents",
      max: 5,
      formula: "global=2, regional=1, local=0.5",
    },
    {
      key: "scientificBodyMembership",
      kind: "scientificBodyMembership",
      max: 5,
      formula: "Scopus/WOS membership=1, specialized/local society=0.5",
    },
    {
      key: "conferenceParticipation",
      kind: "conferenceParticipation",
      max: 5,
      formula: "international=1, local/participating/exhibition=0.5",
    },
    {
      key: "thesisSupervision",
      kind: "thesisSupervision",
      max: 10,
      formula: "1 point per master/doctorate thesis",
    },
    {
      key: "publishedWorks_reviewActivities_fundedResearch_bookTranslation",
      kind: "combined",
      max: 10,
      formula:
        "books/theses/review/funded research/translation combined (max 10)",
    },
  ],

  scoreInfo: {
    councilApprovedResearchScore: {
      label: "النشر العلمي الدولي (أبحاث المجلس + الأبحاث الدولية)",
      hint: "جدول أبحاث المجلس الأعلى + جدول الأبحاث الدولية، لآخر 5 سنوات، بحد أقصى 40",
    },
    "scientificActivity.awardsGrantsPatents": {
      label: "الجوائز والمنح وبراءات الاختراع",
      hint: "عالمي=2، إقليمي=1، محلي=0.5، بحد أقصى 5",
    },
    "scientificActivity.scientificBodyMembership": {
      label: "عضوية الهيئات العلمية",
      hint: "عضوية Scopus/WOS=1، جمعية متخصصة/محلية=0.5، بحد أقصى 5",
    },
    "scientificActivity.conferenceParticipation": {
      label: "المشاركة في المؤتمرات والمعارض",
      hint: "دولي=1، محلي/مشاركة/تنظيم=0.5، بحد أقصى 5",
    },
    "scientificActivity.thesisSupervision": {
      label: "الإشراف على الرسائل العلمية",
      hint: "درجة لكل رسالة ماجستير أو دكتوراه، بحد أقصى 10",
    },
    "scientificActivity.publishedWorks_reviewActivities_fundedResearch_bookTranslation":
      {
        label: "المؤلفات والتحكيم والبحوث الممولة وترجمة الكتب",
        hint: "مجموعة مجمعة بحد أقصى 10",
      },
    "scientificActivity.total": {
      label: "إجمالي الأنشطة العلمية والمجتمعية",
      hint: "مجموع بنود النشاط، بحد أقصى 35",
    },
    "communityActivities.communityActivitiesSub": {
      label: "الأنشطة المجتمعية",
      hint: "أوزان أنواع الأنشطة المجتمعية، بحد أقصى 20",
    },
    "communityActivities.administrativePositions": {
      label: "المناصب الإدارية",
      hint: "رئيس/نائب/مرموق=5، عميد/وكيل=4، رئيس قسم/مدير برنامج=3، بحد أقصى 5",
    },
    "communityActivities.total": {
      label: "إجمالي الأنشطة الإدارية والمجتمعية",
      hint: "الأنشطة المجتمعية + المناصب الإدارية، بحد أقصى 25",
    },
    finalScore: {
      label: "الدرجة النهائية",
      hint: "مجموع كل الأقسام، بحد أقصى 100",
    },
  },

  tables,
};

module.exports = config;
