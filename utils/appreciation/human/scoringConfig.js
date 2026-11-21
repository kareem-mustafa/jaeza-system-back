// إعدادات وسقوف تقييم جائزة الجامعة التقديرية — قطاع العلوم الإنسانية والتربوية والتجارية.
// كل جداول الدرجات والأوزان في scoringTables.js، وكل السقوف والبنود هنا.
// المحرّك نفسه في utils/humanAwards/scoringCore.js (نفسه المستخدم في التشجيعية).

const tables = require("../../humanAwards/scoringTables");

const config = {
  key: "appreciation",
  prizeTitle: "جائزة الجامعة التقديرية",
  // التقديرية تقرأ دورًا واحدًا فقط من researcherRole (التشجيعية تحتفظ بالسلوك القديم).
  singleResearcherRole: true,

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

  // تفصيل درجة كل بحث داخل قسم النشر — للأبحاث الدولية تُفصل درجة البحث عن درجة دور الباحث
  // (درجة البحث = جدول الأرباع بعمود «مشارك»، ودرجة الدور = وحيد 2 / مراسل 1 / مشارك 0،
  //  ومجموعهما = قيمة خلية جدول الاستمارة). أبحاث المجلس بلا دور للباحث: درجة بحث فقط.
  researchDetail: {
    target: "publishing",
    // البحث الدولي: أعلى درجة بحث في جدول الأرباع بعمود «مشارك» = 5
    maxResearchScore: 5,
    // بحث المجلس الأعلى: أعلى درجة في جدول تقييم المجلس = 5
    councilMaxResearchScore: 5,
    // درجة دور الباحث في الأبحاث الدولية فقط
    maxRoleScore: 2,
    // فصل درجة الدور عن درجة البحث في القسمة المقترحة والتحقق
    splitRoleScore: true,
  },

  // الجمعية المحلية مش مسعّرة في الورقة الرسمية (Y2) — هيئة Scopus/WOS=1 ومتخصصة=0.5 فقط
  weights: {
    localAward: 0.5,
    localBodyMembership: 0,
  },

  activityItems: [
    {
      key: "awardsGrantsPatents",
      kind: "awardsGrantsPatents",
      max: 5,
      formula: "global=2, local=0.5",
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
      hint: "جدول أبحاث المجلس الأعلى + جدول الأبحاث الدولية (درجة البحث + درجة دور الباحث: وحيد=2، مراسل=1، مشارك=0)، لآخر 5 سنوات، بحد أقصى 40",
    },
    "scientificActivity.awardsGrantsPatents": {
      label: "الجوائز والمنح وبراءات الاختراع",
      hint: "عالمي=2، محلي=0.5، بحد أقصى 5",
    },
    "scientificActivity.scientificBodyMembership": {
      label: "الانضمام لهيئات النشر أو عضوية الجمعيات العلمية المتخصصة",
      hint: "هيئة تحرير مجلة دولية في Scopus/WOS=1، جمعية علمية متخصصة=0.5، بحد أقصى 5",
    },
    "scientificActivity.conferenceParticipation": {
      label: "المشاركة في المؤتمرات الدولية وورش العمل والمعارض الفنية",
      hint: "مؤتمر دولي بإلقاء بحث=1، محلي=0.5، تنظيم/رئاسة جلسات=0.5، المعارض الفنية=0.5، بحد أقصى 5",
    },
    "scientificActivity.thesisSupervision": {
      label: "الإشراف على الرسائل العلمية",
      hint: "درجة لكل رسالة ماجستير أو دكتوراه، بحد أقصى 10",
    },
    "scientificActivity.publishedWorks_reviewActivities_fundedResearch_bookTranslation":
      {
        label: "المؤلفات العلمية والتحكيم والمشروعات البحثية الممولة وتحقيق وترجمة الكتب",
        hint: "كتاب دولي=2، محلي=1، فصل=1؛ تحكيم دولي أو لجان ترقيات=1، تحكيم محلي أو رسائل أو كتب=0.5؛ تحقيق وترجمة=3/كتاب؛ مشروع ممول=2/1/0.5؛ بحد أقصى 10",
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

  // فورك خاص بالتقديرية وفق الورقة الرسمية (Y2):
  // - بند «مركز أو معمل بحثي» غير مسعّر في الـrubric (0 درجة).
  // - الجوائز الإقليمية غير مذكورة في الورقة (عالمي=2 ومحلي=0.5 فقط) → regional=0.
  // الجداول المشتركة تبقى كما هي للتشجيعية.
  tables: {
    ...tables,
    FUNDED_POINTS: { ...tables.FUNDED_POINTS, centerOrLab: 0 },
    AWARDS_POINTS: { ...tables.AWARDS_POINTS, regional: 0 },
  },
};

module.exports = config;
