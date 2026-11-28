// إعدادات وسقوف تقييم جائزة الجامعة التقديرية — قطاع العلوم الإنسانية والتربوية والتجارية.
// كل محكّم يدخل درجته لكل بند (0..max)، والسقوف والبنود هنا.

const config = {
  key: "appreciation",
  prizeTitle: "جائزة الجامعة التقديرية",
  limits: {
    // أ) النشر العلمي الدولي (40) — بدون قسم تقييم علمي منفصل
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

  activityItems: [
    {
      key: "awardsGrantsPatents",
      kind: "awardsGrantsPatents",
      max: 5,
    },
    {
      key: "scientificBodyMembership",
      kind: "scientificBodyMembership",
      max: 5,
    },
    {
      key: "conferenceParticipation",
      kind: "conferenceParticipation",
      max: 5,
    },
    {
      key: "thesisSupervision",
      kind: "thesisSupervision",
      max: 10,
    },
    {
      key: "publishedWorks_reviewActivities_fundedResearch_bookTranslation",
      kind: "combined",
      max: 10,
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
        label: "مؤلفات علمية منشورة في دور نشر ودوريات - التحكيم الخارجي للرسائل والكتب - المشاركة في المشروعات البحثية الممولة وتحقيق وترجمة الكتب",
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

};

module.exports = config;
