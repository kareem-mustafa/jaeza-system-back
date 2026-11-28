// إعدادات وسقوف تقييم جائزة الجامعة للتفوق — القطاع العلمي (استمارة X1).
// مصدر واحد لكل سقف وكل تلميح: الموديل والفاليديشن والاستمارة وقواعد الفورم كلها تقرأ من هنا.

const config = {
  key: "superiority",
  prizeTitle: "جائزة الجامعة للتفوق",
  sectorTitle: "العلوم",

  // الحد الأقصى لعدد الأبحاث في القسم ب (أعمدة الجدول 1..6)
  maxResearches: 6,

  limits: {
    // أ) النشر العلمي الدولي (35) = H-index (20) + الاقتباسات (15)
    hindex: 20,
    citations: 15,
    scipScore: 35,
    // ب) التقييم العلمي للبحوث الدولية (30) = ربع المجلة (24) + دور الباحث (6)
    quartile: 24,
    researchRole: 6,
    researchEvaluation: 30,
    // ج) النشاط العلمي (35) — 8 بنود
    activity: {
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
  },

  publicationItems: [
    {
      key: "hindexScore",
      max: 20,
      label: "عدد H-index",
      hint: "بواقع درجة لكل H-index واحد، بحد أقصى 20 درجة",
    },
    {
      key: "citationsScore",
      max: 15,
      label: "معدل عدد الاستشهادات Citations",
      hint: "بواقع درجة لكل 50 استشهادًا، بحد أقصى 15 درجة",
    },
  ],

  researchItems: [
    {
      key: "quartileScore",
      max: 24,
      label: "تصنيف المجلة حسب سنة النشر وفق الربع في Quartile للبحث (WOS)",
      hint: "Q1=4، Q2=3، Q3=2، Q4=1، بحد أقصى 24 درجة",
    },
    {
      key: "researchRoleScore",
      max: 6,
      label: "نصف درجة إذا كان اسم الباحث الأول ونصف درجة إذا كان باحثًا مراسلًا ولا يعطي أي درجة إذا كان خلاف ذلك",
      hint: "نصف درجة للباحث الأول، ونصف درجة للباحث المراسل، ولا درجة فيما عدا ذلك، بحد أقصى 6 درجات",
    },
  ],

  activityItems: [
    {
      key: "awardsGrantsPatents",
      kind: "awardsGrantsPatents",
      max: 6,
      label: "الجوائز والمنح وبراءات الاختراع",
      hint:
        "بواقع درجتين للجوائز وبراءات الاختراع والمنح العلمية الدولية، ودرجة واحدة للإقليمية، ونصف درجة للمحلية، ولا تُحتسب جوائز النشر العلمي الجامعية، وتستبعد براءات الاختراع في حالة عدم وجود اسم الجهة التي تم إجراء البراءة بها، بحد أقصى 6 درجات",
    },
    {
      key: "scientificBodyMembership",
      kind: "scientificBodyMembership",
      max: 4,
      label:
        "الانضمام لهيئات النشر الدولية أو عضوية الجمعيات العلمية المتخصصة الدولية",
      hint:
        "درجتان لهيئة تحرير مجلة دولية مفهرسة في Scopus أو WOS، ودرجة واحدة لعضوية جمعية علمية متخصصة، ونصف درجة لهيئة تحرير مجلة علمية محلية، بحد أقصى 4 درجات",
    },
    {
      key: "conferenceParticipation",
      kind: "conferenceParticipation",
      max: 4,
      label: "المشاركة في المؤتمرات الدولية أو ورش العمل",
      hint:
        "درجة واحدة لحضور مؤتمر دولي، ونصف درجة لحضور مؤتمر محلي، ونصف درجة للمشاركة في تنظيم مؤتمر أو ورشة عمل أو رئاسة جلسات، بحد أقصى 4 درجات",
    },
    {
      key: "thesisSupervision",
      kind: "thesisSupervision",
      max: 4,
      label: "الإشراف على الرسائل العلمية",
      hint: "بواقع درجة لكل 3 رسائل ماجستير أو دكتوراه، بحد أقصى 4 درجات",
    },
    {
      key: "publishedWorks",
      kind: "publishedWorks",
      max: 3,
      label: "المؤلفات العلمية المنشورة بدور النشر الدولية",
      hint:
        "كتاب دولي=2، كتاب محلي=1، فصل من كتاب=0.5، بحث مراجعة=0.5، بحد أقصى 3 درجات",
    },
    {
      key: "reviewActivities",
      kind: "reviewActivities",
      max: 3,
      label:
        "التحكيم للمجلات العلمية المتخصصة والتحكيم الخارجي للرسائل العلمية وتحكيم الكتب المنشورة بدور نشر دولية",
      hint:
        "نصف درجة لكل تحكيم في مجلة مفهرسة في Scopus أو WOS، ونصف درجة لكل رسالة علمية أو كتاب، بحد أقصى 3 درجات",
    },
    {
      key: "fundedResearch",
      kind: "fundedResearch",
      max: 6,
      label: "الحصول على المشروعات البحثية الممولة أو إنشاء مراكز ومعامل بحثية بالجامعة",
      hint:
        "درجة واحدة كباحث رئيسي لمشروع ممول من الأكاديمية أو تمويل دولي، ونصف درجة كمشارك في مشروع ممول، ودرجتان لكل معمل أو مركز بحثي متخصص، بحد أقصى 6 درجات",
    },
    {
      key: "communityActivities",
      kind: "communityActivities",
      max: 5,
      label:
        "المشاركة في إعداد وتنفيذ البرامج الدراسية، المشاريع القومية، القوافل، عضوية لجان علمية، استشارات وخدمات مجتمعية، الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني، أعمال إنسانية، أعمال الجودة، الأنشطة الجامعية، المناصب الإدارية",
      hint: "درجة لكل نشاط مختلف، بحد أقصى 5 درجات",
    },
  ],

  scoreInfo: {
    "scipScore.hindexScore": {
      label: "عدد H-index",
      hint: "بواقع درجة لكل H-index واحد، بحد أقصى 20 درجة",
    },
    "scipScore.citationsScore": {
      label: "معدل عدد الاستشهادات Citations",
      hint: "بواقع درجة لكل 50 استشهادًا، بحد أقصى 15 درجة",
    },
    "internationalResearchEvaluationScore.quartileScore": {
      label: "تصنيف المجلة حسب سنة النشر وفق الربع في Quartile للبحث (WOS)",
      hint: "Q1=4، Q2=3، Q3=2، Q4=1، بحد أقصى 24 درجة",
    },
    "internationalResearchEvaluationScore.researchRoleScore": {
      label: "دور الباحث (الباحث الأول / الباحث المراسل)",
      hint: "نصف درجة للباحث الأول، ونصف درجة للباحث المراسل، ولا درجة فيما عدا ذلك، بحد أقصى 6 درجات",
    },
    "scientificActivity.total": {
      label: "إجمالي النشاط العلمي",
      hint: "مجموع بنود النشاط العلمي الثمانية، بحد أقصى 35 درجة",
    },
    finalScore: {
      label: "الدرجة النهائية",
      hint: "مجموع أ + ب + ج، بحد أقصى 100 درجة",
    },
  },

  // كل القوائم المنسدلة تأتي من هنا وتُعرض في form-rules.
  enums: {
    quartiles: ["q1", "q2", "q3", "q4"],
    quartileLabels: { q1: "Q1", q2: "Q2", q3: "Q3", q4: "Q4" },
    applicantRoles: ["first_author", "corresponding_author", "other"],
    applicantRoleLabels: {
      first_author: "باحث أول",
      corresponding_author: "باحث مراسل",
      other: "غير ذلك",
    },
    publicationScopes: ["international", "local", "chapter", "review"],
    publicationScopeLabels: {
      international: "كتاب دولي",
      local: "كتاب محلي",
      chapter: "فصل من كتاب",
      review: "بحث مراجعة",
    },
    statusValues: ["draft", "pending", "under_review", "evaluated"],
  },
};

// البنود الثمانية لسطر النشاط العلمي في استمارة التحكيم (بترتيب الاستمارة).
const activityItemOf = (key) => config.activityItems.find((item) => item.key === key);

const assertTotals = () => {
  const L = config.limits;
  const publicationSum = config.publicationItems.reduce((sum, item) => sum + item.max, 0);
  if (publicationSum !== L.scipScore) {
    throw new Error(
      `[scoringConfig.general] بنود النشر العلمي ${publicationSum} لا تساوي ${L.scipScore}`,
    );
  }
  const researchSum = config.researchItems.reduce((sum, item) => sum + item.max, 0);
  if (researchSum !== L.researchEvaluation) {
    throw new Error(
      `[scoringConfig.general] بنود تقييم الأبحاث ${researchSum} لا تساوي ${L.researchEvaluation}`,
    );
  }
  const activitySum = config.activityItems.reduce((sum, item) => sum + item.max, 0);
  if (activitySum !== L.activity.total) {
    throw new Error(
      `[scoringConfig.general] بنود النشاط العلمي ${activitySum} لا تساوي ${L.activity.total}`,
    );
  }
  const total =
    L.scipScore + L.researchEvaluation + L.activity.total;
  if (total !== L.finalScore) {
    throw new Error(`[scoringConfig.general] مجموع الأقسام ${total} لا يساوي ${L.finalScore}`);
  }
};

assertTotals();

/*
 * نفس السقوف بالشكل الذي تقرأه قواعد الفورم المشتركة (config/formRules.js):
 * scipScore / internationalResearchEvaluationScore / scientificActivity / finalScore.
 */
const EVALUATION_LIMITS = {
  scipScore: {
    total: config.limits.scipScore,
    ...Object.fromEntries(config.publicationItems.map((item) => [item.key, item.max])),
  },
  internationalResearchEvaluationScore: {
    total: config.limits.researchEvaluation,
    ...Object.fromEntries(config.researchItems.map((item) => [item.key, item.max])),
  },
  scientificActivity: {
    total: config.limits.activity.total,
    ...Object.fromEntries(config.activityItems.map((item) => [item.key, item.max])),
  },
  finalScore: config.limits.finalScore,
};

module.exports = config;
module.exports.activityItemOf = activityItemOf;
module.exports.assertTotals = assertTotals;
module.exports.EVALUATION_LIMITS = EVALUATION_LIMITS;
