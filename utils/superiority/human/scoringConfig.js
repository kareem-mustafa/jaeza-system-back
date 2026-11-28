// إعدادات وسقوف تقييم جائزة الجامعة للتفوق — قطاع العلوم الإنسانية والتربوية والتجارية.
// كل محكّم يدخل درجته لكل بند (0..max)، والسقوف والبنود هنا.

const config = {
  key: "superiority",
  prizeTitle: "جائزة الجامعة للتفوق",
  limits: {
    // أ-1 مجلات المجلس الأعلى بحد 20، وأ-2 المجلات الدولية بحد 35 (حقلان منفصلان)
    councilCap: 20,
    internationalCap: 35,
    // أ) النشر العلمي (55): أ-1 مجلات المجلس الأعلى (20) + أ-2 المجلات الدولية (35)
    publishing: 55,
    researchEvaluation: null,
    // ب) الأنشطة العلمية والمجتمعية (45): 7+7+7+7+7+10
    activity: { total: 45 },
    // البند السادس (10) يجمع الأنشطة المجتمعية والمناصب الإدارية داخل قسم ب،
    // فلا يوجد قسم «ج» مستقل في ورقة التفوق.
    community: null,
    finalScore: 100,
  },

  activityItems: [
    {
      key: "awardsGrantsPatents",
      kind: "awardsGrantsPatents",
      max: 7,
    },
    {
      key: "scientificBodyMembership",
      kind: "scientificBodyMembership",
      max: 7,
    },
    {
      key: "conferenceParticipation",
      kind: "conferenceParticipation",
      max: 7,
    },
    {
      key: "thesisSupervision",
      kind: "thesisSupervision",
      max: 7,
    },
    {
      key: "combinedGroupScore",
      kind: "combined",
      max: 7,
    },
    {
      key: "block6",
      kind: "communityCombined",
      max: 10,
    },
  ],

  scoreInfo: {
    councilApprovedResearchScore: {
      label: "النشر العلمي (أبحاث المجلس + الأبحاث الدولية)",
      hint: "أ-1 جدول أبحاث المجلس الأعلى (بحد أقصى 20) + أ-2 جدول الأبحاث الدولية (بحد أقصى 35)، لآخر 5 سنوات؛ درجة البحث + درجة دور الباحث: وحيد=2، مراسل=1، مشارك=0",
    },
    "scientificActivity.awardsGrantsPatents": {
      label: "الجوائز والمنح وبراءات الاختراع",
      hint: "عالمي=2، إقليمي=1، محلي=0.5، بحد أقصى 7",
    },
    "scientificActivity.scientificBodyMembership": {
      label: "الانضمام لهيئات النشر الدولية أو عضوية الجمعيات العلمية المتخصصة",
      hint: "هيئة تحرير مجلة دولية في Scopus/WOS=1، جمعية علمية متخصصة=0.5، بحد أقصى 7",
    },
    "scientificActivity.conferenceParticipation": {
      label: "المشاركة في المؤتمرات الدولية وورش العمل والمعارض الفنية",
      hint: "مؤتمر دولي بإلقاء بحث=1، محلي=0.5، تنظيم/رئاسة جلسات=0.5، المعارض الفنية=0.5، بحد أقصى 7",
    },
    "scientificActivity.thesisSupervision": {
      label: "الإشراف على الرسائل العلمية",
      hint: "درجة لكل رسالة ماجستير أو دكتوراه، بحد أقصى 7",
    },
    "scientificActivity.combinedGroupScore": {
      label:
        "مؤلفات علمية منشورة في دور نشر ودوريات - التحكيم الخارجي للرسائل والكتب - المشاركة في المشروعات البحثية الممولة وتحقيق وترجمة الكتب",
      hint: "كتاب دولي=2، محلي=1، فصل=1؛ تحكيم دولي أو لجان ترقيات=1، تحكيم محلي أو رسائل أو كتب=0.5؛ تحقيق وترجمة=3/كتاب؛ مشروع ممول=2/1/0.5؛ بحد أقصى 7",
    },
    "scientificActivity.block6": {
      label: "الأنشطة المجتمعية والمناصب الإدارية",
      hint: "برامج دراسية=2، مشاريع قومية=3، استشارات=2، برامج ذات مردود=2، جمعيات خيرية=2، أعمال إنشائية=2، مدير وحدة جودة=3، رئيس معيار=2، عضو معيار=1، أنشطة طلابية ومجتمعية=2، رئيس/نائب/مرموق=5، عميد/وكيل=4، رئيس قسم/مدير برنامج=3، بحد أقصى 10",
    },
    "scientificActivity.total": {
      label: "إجمالي الأنشطة العلمية والمجتمعية",
      hint: "مجموع بنود النشاط الستة، بحد أقصى 45",
    },
    finalScore: {
      label: "الدرجة النهائية",
      hint: "مجموع أ + ب، بحد أقصى 100",
    },
  },

};

module.exports = config;
