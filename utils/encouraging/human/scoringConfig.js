// إعدادات وسقوف تقييم جائزة الجامعة التشجيعية — قطاع العلوم الإنسانية والتربوية والتجارية.
// كل جداول الدرجات والأوزان في scoringTables.js، وكل السقوف والبنود هنا.
// المحرّك نفسه في utils/humanAwards/scoringCore.js (نفسه المستخدم في التقديرية).

const tables = require("../../humanAwards/scoringTables");

const config = {
  key: "encouraging",
  prizeTitle: "جائزة الجامعة التشجيعية",
  gradesModelPath: "../../../models/encouraging/human/grades",

  limits: {
    publishing: 45,
    // ب) التقييم العلمي للبحوث الدولية (15) = كل بحث بدرجة جدول الربع
    //    كاملة (وحيد/متخصص/Q1 = 7) — دور الباحث داخل الجدول نفسه
    researchEvaluation: {
      total: 15,
      researchTypeScore: 15,
      researchRoleScore: 0,
      rolePoints: 0,
    },
    // ج) النشاط العلمي والمجتمعي (40)
    activity: { total: 40 },
    community: null,
    finalScore: 100,
  },

  // تفصيل درجة كل بحث: جدول الربع/المجلس كامل (بحد 7) — زي التقديرية
  researchDetail: {
    target: "researchEvaluation",
    kind: "table",
    maxResearchScore: 7,
    maxRoleScore: 0,
  },

  weights: {
    localAward: 0, // الجوائز المحلية لا تُحتسب في التشجيعية
    localBodyMembership: 0,
  },

  activityItems: [
    {
      key: "awardsGrantsPatents",
      kind: "awardsGrantsPatents",
      max: 5,
      formula: "global=2, regional=1, local not counted",
    },
    {
      key: "scientificBodyMembership",
      kind: "scientificBodyMembership",
      max: 5,
      formula: "Scopus/WOS membership=1, specialized society=0.5",
    },
    {
      key: "conferenceParticipation",
      kind: "conferenceParticipation",
      max: 10,
      formula: "international=1, local/participating/exhibition=0.5",
    },
    {
      key: "publishedWorks_reviewActivities_thesisSupervision",
      kind: "academicZ2",
      max: 10,
      formula:
        "thesis=1, intl book=2, local book/chapter=1, intl review=1, local/thesis/book review=0.5, promotion committee=1, translation=3/book",
    },
    {
      key: "fundedResearch",
      kind: "fundedResearch",
      max: 5,
      formula: "PI/center=2, participant=1, university=0.5",
    },
    {
      key: "communityActivities",
      kind: "communityCombined",
      max: 5,
      formula: "community and administrative positions combined (max 5)",
    },
  ],

  scoreInfo: {
    councilApprovedResearchScore: {
      label: "النشر العلمي الدولي (أبحاث المجلس + الأبحاث الدولية)",
      hint: "جدول أبحاث المجلس الأعلى + جدول الأبحاث الدولية، لآخر 5 سنوات، بحد أقصى 45",
    },
    "internationalResearchEvaluationScore.researchTypeScore": {
      label: "التقييم العلمي للبحوث — جدول الربع",
      hint: "لكل بحث درجة جدول الربع كاملة (Q1/وحيد/متخصص = 7) — بحد أقصى 15 للقسم",
    },
    "internationalResearchEvaluationScore.researchRoleScore": {
      label: "دور الباحث",
      hint: "دور الباحث محسوب داخل جدول الربع (وحيد/مراسل/مشارك)",
    },
    "internationalResearchEvaluationScore.total": {
      label: "إجمالي التقييم العلمي للبحوث الدولية",
      hint: "مجموع نوع المجلة ودور الباحث، بحد أقصى 15",
    },
    "scientificActivity.awardsGrantsPatents": {
      label: "الجوائز والمنح وبراءات الاختراع",
      hint: "عالمي=2، إقليمي=1، والمحلي لا يُحتسب، بحد أقصى 5",
    },
    "scientificActivity.scientificBodyMembership": {
      label: "عضوية الهيئات العلمية",
      hint: "عضوية Scopus/WOS=1، جمعية متخصصة=0.5، بحد أقصى 5",
    },
    "scientificActivity.conferenceParticipation": {
      label: "المشاركة في المؤتمرات والمعارض",
      hint: "دولي=1، محلي/مشاركة/تنظيم=0.5، بحد أقصى 10",
    },
    "scientificActivity.publishedWorks_reviewActivities_thesisSupervision": {
      label: "الرسائل والمؤلفات والتحكيم",
      hint: "رسالة=1، كتاب دولي=2، كتاب محلي/فصل=1، تحكيم دولي=1، محلي/رسالة/كتاب=0.5، لجان ترقية=1، ترجمة=3، بحد أقصى 10",
    },
    "scientificActivity.fundedResearch": {
      label: "البحوث الممولة والمراكز",
      hint: "باحث رئيسي/مركز=2، مشارك=1، مشاركة جامعية=0.5، بحد أقصى 5",
    },
    "scientificActivity.communityActivities": {
      label: "الأنشطة المجتمعية والمناصب الإدارية",
      hint: "أوزان الأنشطة والمناصب معًا، بحد أقصى 5",
    },
    "scientificActivity.total": {
      label: "إجمالي النشاط العلمي والمجتمعي",
      hint: "مجموع بنود النشاط، بحد أقصى 40",
    },
    finalScore: {
      label: "الدرجة النهائية",
      hint: "مجموع كل الأقسام، بحد أقصى 100",
    },
  },

  tables,
};

module.exports = config;
