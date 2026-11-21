// إعدادات وسقوف تقييم جائزة الجامعة التشجيعية — قطاع العلوم الإنسانية والتربوية والتجارية.
// كل جداول الدرجات والأوزان في scoringTables.js، وكل السقوف والبنود هنا.
// المحرّك المشترك في utils/encouraging/human/scoringCore.js، والسقوف والبنود هنا فقط.
//
// الاستمارة الرسمية (Z2): أ) النشر العلمي الدولي 45 — ب) التقييم العلمي للبحوث الدولية 15 —
// ج) النشاط العلمي والمجتمعي 40 — الإجمالي 100.

const tables = require("./scoringTables");

const config = {
  key: "encouraging",
  prizeTitle: "جائزة الجامعة التشجيعية",
  // دور واحد فقط من researcherRole، ودرجة البحث مفصولة عن درجة الدور (splitRoleScore).
  singleResearcherRole: true,

  limits: {
    // أ) النشر العلمي الدولي (45): جدول المجلس + جدول الأرباع الدولية، مجموعها بحد 45
    publishing: 45,
    // ب) التقييم العلمي للبحوث الدولية (15) = 1) نوع البحث (12) + 2) أول ومراسل (3)
    researchEvaluation: {
      total: 15,
      researchTypeScore: 12,
      researchRoleScore: 3,
      rolePoints: 0.5,
    },
    // ج) النشاط العلمي والمجتمعي (40)
    activity: { total: 40 },
    community: null,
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
    // المجلات الإقليمية: بوجود ربع تُسجّر بجدول الأرباع (A-ii)، وبغير ذلك بجدول المجلس (A-i)
    councilFallback: true,
  },

  // جوائز النشر العلمي للجامعة نفسها لا تُحتسب (بنود بلا وزن هنا يقررها المحكّم ضمن السقف).
  weights: {
    localAward: 0.5,
    localBodyMembership: 0,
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
      formula: "Scopus/WOS editorial board=1, specialized society=0.5",
    },
    {
      key: "conferenceParticipation",
      kind: "conferenceParticipation",
      max: 10,
      formula: "international=1, local/organizing/session chairing/exhibition=0.5",
    },
    {
      key: "publishedWorks_reviewActivities_thesisSupervision",
      kind: "academicZ2",
      max: 10,
      formula:
        "thesis=1, intl book=2, local book/chapter=1, intl review=1, local/thesis/book review=0.5, promotion committee=1, translation/verification=3/book",
    },
    {
      key: "fundedResearch",
      kind: "fundedResearch",
      max: 5,
      formula: "PI or center/lab=2, co-investigator=1, university-funded=0.5",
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
      hint: "جدول أبحاث المجلس الأعلى + جدول الأبحاث الدولية (درجة البحث + درجة دور الباحث: وحيد=2، مراسل=1، مشارك=0)، لآخر 5 سنوات، بحد أقصى 45",
    },
    "internationalResearchEvaluationScore.researchTypeScore": {
      label: "أبحاث منشورة في مجلات أو أقسام متخصصة",
      hint: "مفهرسة في Scopus=3، فئة المجلس 4-7=2، فئة المجلس 1-3=1، لآخر 5 سنوات، بحد أقصى 12",
    },
    "internationalResearchEvaluationScore.researchRoleScore": {
      label: "أول باحث ومراسل",
      hint: "نصف درجة لكل بحث يكون فيه الباحث أول المؤلفين ومراسلًا، بحد أقصى 3",
    },
    "internationalResearchEvaluationScore.total": {
      label: "إجمالي التقييم العلمي للبحوث الدولية",
      hint: "نوع البحث + أول ومراسل، بحد أقصى 15",
    },
    "scientificActivity.awardsGrantsPatents": {
      label: "الجوائز والمنح وبراءات الاختراع",
      hint: "دولي=2، إقليمي=1، محلي=0.5 (لا تُحتسب جوائز الجامعة للنشر العلمي)، بحد أقصى 5",
    },
    "scientificActivity.scientificBodyMembership": {
      label: "الانتماء لهيئات النشر الدولية والجمعيات العلمية المتخصصة",
      hint: "هيئة تحرير مجلة دولية مفهرسة Scopus/WOS=1، جمعية علمية متخصصة=0.5، بحد أقصى 5",
    },
    "scientificActivity.conferenceParticipation": {
      label: "المشاركة في المؤتمرات الدولية أو ورش العمل والتقديم للجائزة",
      hint: "مؤتمر دولي بإلقاء بحث=1، محلي بإلقاء بحث=0.5، تنظيم مؤتمر/ورشة أو رئاسة جلسات=0.5، المعارض الفنية=0.5، بحد أقصى 10",
    },
    "scientificActivity.publishedWorks_reviewActivities_thesisSupervision": {
      label: "الإشراف على الرسائل العلمية ومؤلفات الكتب العلمية والتحكيم في المجلات العلمية",
      hint: "رسالة ماجستير/دكتوراه=1، كتاب دولي=2، محلي=1، فصل=1؛ تحكيم مجلة دولية Scopus/WOS=1، مجلة محلية متخصصة=0.5، رسالة أو كتاب=0.5، لجان ترقيات=1؛ تحقيق وترجمة كتب=3؛ بحد أقصى 10",
    },
    "scientificActivity.fundedResearch": {
      label: "المشروعات البحثية الممولة — إنشاء مراكز وعمليات بحثية بالجامعة",
      hint: "باحث رئيسي (أكاديمية البحث أو تمويل دولي)=2، باحث مشارك=1، مشاركة في مشروع جامعي=0.5، إنشاء مركز/معمل بحثي=2، بحد أقصى 5",
    },
    "scientificActivity.communityActivities": {
      label: "المشاركة في البرامج الدراسية والمشروعات القومية والاستشارات وخدمات المجتمع والجودة والمناصب",
      hint: "برامج دراسية=2، مشروعات قومية=3، استشارات وخدمات=2، برامج بمردود مجتمعي=2، جمعيات أهلية=2، أعمال إنشائية=2، مدير وحدة جودة=3، رئيس معيار=2، عضو معيار=1، أنشطة طلابية=2؛ مناصب: رئيس جامعة/نائب/مرموقة=5، عميد/وكيل=4، رئيس قسم/مدير برنامج=3؛ بنود بلا وزن (قوافل/لجان علمية/أنشطة جامعية)=0؛ بحد أقصى 5",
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

  // الجداول المشتركة مطابقة للاستمارة الرسمية (Z2) بدون أي تعديل.
  tables,
};

module.exports = config;
