// إعدادات وسقوف تقييم جائزة الجامعة التقديرية — القطاع العلمي (العلوم والبحث العلمي التطبيقى).
// استمارة رقم (21) بإجمالي 100 درجة، مقسّمة: أ) النشر العلمي الدولي (40)
// ب) الأنشطة العلمية (40) ج) الأنشطة الإدارية والمجتمعية (20).
// كل محكّم يدخل درجته لكل بند (0..max) بنفسه — لا يوجد أي درجة مقترحة أو محسوبة تلقائيًا.
// هذا الملف هو المصدر الوحيد للسقوف والبنود (الموديل والـvalidators والكنترولر والـPDF).

const config = {
  key: "appreciation",
  prizeTitle: "جائزة الجامعة التقديرية",
  sectorTitle: "العلوم والبحث العلمى التطبيقى",
  // شرط الاستمارة: حصول المتقدم على 75% من جملة التقييم — قيمة استرشادية فقط
  // (تُعرض في الـform-rules ولا يفرضها السيرفر ولا يرفض بناءً عليها تلقائيًا).
  minimumPercent: 75,
  limits: {
    // أ) النشر العلمي الدولي (40): H-index (25) + الاستشهادات (15)
    scipScore: { total: 40, hindexScore: 25, citationsScore: 15 },
    // ب) الأنشطة العلمية (40) — بنود 1-6 بسقف 5 والبند 7 بسقف 10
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
    // ج) الأنشطة الإدارية والمجتمعية (20) = أنشطة (15) + مناصب إدارية (5)
    communityActivity: {
      total: 20,
      communityActivitySub: 15,
      administrativePositions: 5,
    },
    finalScore: 100,
  },

  // بنود التقييم (ورقة الاستمارة) بالترتيب — يبني منها الموديل والـvalidators وصفوف الـPDF.
  scipItems: [
    { key: "hindexScore", max: 25 },
    { key: "citationsScore", max: 15 },
  ],
  activityItems: [
    { key: "awardsGrantsPatents", max: 5 },
    { key: "scientificBodyMembership", max: 5 },
    { key: "conferenceParticipation", max: 5 },
    { key: "thesisSupervision", max: 5 },
    { key: "publishedWorks", max: 5 },
    { key: "reviewActivities", max: 5 },
    { key: "fundedResearch", max: 10 },
  ],
  communityItems: [
    { key: "communityActivitySub", max: 15 },
    { key: "administrativePositions", max: 5 },
  ],

  scoreInfo: {
    "scipScore.total": {
      label: "إجمالي النشر العلمي الدولي",
      hint: "H-index + الاستشهادات، بحد أقصى 40",
    },
    "scipScore.hindexScore": {
      label: "عدد H-index",
      hint: "درجة واحدة لكل H-index، بحد أقصى 25 درجة",
    },
    "scipScore.citationsScore": {
      label: "معدل عدد الاستشهادات Citations",
      hint: "درجة واحدة لكل 100 استشهاد Citations، بحد أقصى 15 درجة",
    },
    "scientificActivity.total": {
      label: "إجمالي الأنشطة العلمية",
      hint: "مجموع بنود النشاط، بحد أقصى 40",
    },
    "scientificActivity.awardsGrantsPatents": {
      label: "الجوائز والمنح وبراءات الاختراع",
      hint: "عالمي=2، إقليمي=1، محلي=0.5؛ جوائز النشر الجامعية لا تُحتسب، وبراءات الاختراع بغير جهة إصدار مستبعدة، بحد أقصى 5",
    },
    "scientificActivity.scientificBodyMembership": {
      label: "الانضمام لهيئات النشر الدولية أو عضوية الجمعيات العلمية المتخصصة",
      hint: "هيئة تحرير مجلة دولية مفهرسة في Scopus/WoS=1، عضوية جمعية علمية متخصصة=1، هيئة تحرير مجلة محلية=0.5، بحد أقصى 5",
    },
    "scientificActivity.conferenceParticipation": {
      label: "المشاركة في المؤتمرات الدولية وورش العمل",
      hint: "حضور مؤتمر دولي=1، حضور مؤتمر محلي=0.5، تنظيم مؤتمر أو ورشة عمل أو رئاسة جلسات=0.5، بحد أقصى 5",
    },
    "scientificActivity.thesisSupervision": {
      label: "الإشراف على الرسائل العلمية",
      hint: "درجة واحدة لكل 3 رسائل ماجستير أو دكتوراه، بحد أقصى 5",
    },
    "scientificActivity.publishedWorks": {
      label: "مؤلفات علمية نشرتها دور نشر دولية",
      hint: "كتاب دولي=2، كتاب محلي=1، فصل من كتاب=0.5، ورقة مراجعة=0.5، بحد أقصى 5",
    },
    "scientificActivity.reviewActivities": {
      label: "التحكيم العلمي للمجلات المتخصصة والتحكيم الخارجي للرسائل والكتب ولجان الترقيات",
      hint: "0.5 لكل مجلة مفهرسة في Scopus/WoS، و0.5 لكل رسالة أو كتاب أو لجنة علمية، بحد أقصى 5",
    },
    "scientificActivity.fundedResearch": {
      label: "الحصول على منح المشروعات البحثية الممولة أو إنشاء المعامل والمراكز البحثية",
      hint: "باحث رئيسي لمشروع ممول من أكاديمية البحث العلمي أو جهة دولية=1.5، باحث مشارك=1، مشروع ممول من الجامعة=0.5، إنشاء معمل تخصصي أو مركز بحثي=2، بحد أقصى 10",
    },
    "communityActivity.total": {
      label: "إجمالي الأنشطة الإدارية والمجتمعية",
      hint: "الأنشطة + المناصب الإدارية، بحد أقصى 20",
    },
    "communityActivity.communityActivitySub": {
      label: "الأنشطة الإدارية والمجتمعية",
      hint: "درجة واحدة عن كل نشاط مختلف، بحد أقصى 15",
    },
    "communityActivity.administrativePositions": {
      label: "المناصب الإدارية",
      hint: "رئيس جامعة/نائب رئيس جامعة/مناصب مرموقة خارج الجامعة=5، عميد كلية/وكيل كلية=4، رئيس قسم/مدير برنامج أكاديمي=3، بحد أقصى 5",
    },
    finalScore: {
      label: "الدرجة النهائية",
      hint: "مجموع كل الأقسام، بحد أقصى 100",
    },
  },
};

// فحص الاتساق عند الإقلاع: بنود كل قسم = سقف القسم، ومجموع الأقسام = الإجمالي.
const assertTotals = () => {
  const L = config.limits;
  const scipSum = config.scipItems.reduce((sum, item) => sum + item.max, 0);
  if (scipSum !== L.scipScore.total) {
    throw new Error(
      `[scoringConfig.general] بنود النشر العلمي ${scipSum} لا تساوي ${L.scipScore.total}`,
    );
  }
  const activitySum = config.activityItems.reduce((sum, item) => sum + item.max, 0);
  if (activitySum !== L.scientificActivity.total) {
    throw new Error(
      `[scoringConfig.general] بنود الأنشطة العلمية ${activitySum} لا تساوي ${L.scientificActivity.total}`,
    );
  }
  const communitySum = config.communityItems.reduce((sum, item) => sum + item.max, 0);
  if (communitySum !== L.communityActivity.total) {
    throw new Error(
      `[scoringConfig.general] بنود الأنشطة الإدارية والمجتمعية ${communitySum} لا تساوي ${L.communityActivity.total}`,
    );
  }
  const total = L.scipScore.total + L.scientificActivity.total + L.communityActivity.total;
  if (total !== L.finalScore) {
    throw new Error(`[scoringConfig.general] مجموع الأقسام ${total} لا يساوي ${L.finalScore}`);
  }
};

assertTotals();

module.exports = config;
module.exports.assertTotals = assertTotals;
