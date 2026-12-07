// إعدادات وسقوف تقييم جائزة الجامعة التشجيعية — قطاع العلوم الإنسانية والتربوية والتجارية.
// كل محكّم يدخل درجته لكل بند (0..max)، والسقوف والبنود هنا.
//
// الاستمارة الرسمية (Z2): أ) النشر العلمي الدولي 45 — ب) التقييم العلمي للبحوث الدولية 15 —
// ج) النشاط العلمي والمجتمعي 40 — الإجمالي 100.

const config = {
  key: "encouraging",
  prizeTitle: "جائزة الجامعة التشجيعية",
  limits: {
    // أ) النشر العلمي الدولي (45): جدول المجلس + جدول الأرباع الدولية، مجموعها بحد 45
    publishing: 45,
    // ب) التقييم العلمي للبحوث الدولية (15) = 1) نوع البحث (12) + 2) نصف درجة للوحيد أو المراسل (3)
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
      max: 10,
    },
    {
      key: "publishedWorks_reviewActivities_thesisSupervision",
      kind: "academicZ2",
      max: 10,
    },
    {
      key: "fundedResearch",
      kind: "fundedResearch",
      max: 5,
    },
    {
      key: "communityActivities",
      kind: "communityCombined",
      max: 5,
    },
  ],

  scoreInfo: {
    councilApprovedResearchScore: {
      label: "النشر العلمي الدولي (أبحاث المجلس + الأبحاث الدولية)",
      hint: "جدول أبحاث المجلس الأعلى + جدول الأبحاث الدولية (درجة البحث + درجة دور الباحث: وحيد=2، مراسل=1، مشارك=0)، لآخر 5 سنوات، بحد أقصى 45",
    },
    "internationalResearchEvaluationScore.researchTypeScore": {
      label: "أبحاث منشورة في مجلات دولية أو أقسام متخصصة",
      hint: "مفهرسة في Scopus/WOS=3، فئة المجلس 4-7=2، فئة المجلس 1-3=1، لآخر 5 سنوات، بحد أقصى 12",
    },
    "internationalResearchEvaluationScore.researchRoleScore": {
      label: "نصف درجة للباحث الوحيد أو الباحث المراسل",
      hint: "نصف درجة لكل بحث يكون دور المتقدم فيه «وحيد» أو «مراسل»، وصفر لـ«مشارك»، بحد أقصى 3",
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
      label: "الإشراف على الرسائل العلمية - مؤلفات علمية منشورة في دور نشر دولي - التحكيم في المجلات العلمية",
      hint: "رسالة ماجستير/دكتوراه=1، كتاب دولي=2، محلي=1، فصل=1؛ تحكيم مجلة دولية Scopus/WOS=1، مجلة محلية متخصصة=0.5، رسالة أو كتاب=0.5، لجان ترقيات=1؛ تحقيق وترجمة كتب=3؛ بحد أقصى 10",
    },
    "scientificActivity.fundedResearch": {
      label: "المشروعات البحثية الممولة — إنشاء مراكز وعمليات بحثية بالجامعة",
      hint: "باحث رئيسي (أكاديمية البحث أو تمويل دولي)=2، باحث مشارك=1، مشاركة في مشروع جامعي=0.5، إنشاء مركز/معمل بحثي=2، بحد أقصى 5",
    },
    "scientificActivity.communityActivities": {
      label: "المشاركة في إعداد وتنفيذ البرامج الدراسية - المشاركة في المشروعات القومية - عضوية لجان علمية بالجامعة أو خارجها - استشارات وخدمات مجتمعية - الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني - المشاركة في أعمال الجودة - الأنشطة الطلابية والمجتمعية",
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

};

module.exports = config;
