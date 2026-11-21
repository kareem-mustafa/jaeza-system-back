// جداول وأوزان مشتركة بين جائزتي التشجيعية والتقديرية (قطاع العلوم الإنسانية).
// لا سقوف هنا: كل استمارة لها ملف config مستقل يحدد سقوفها وبنودها.
// أي تعديل في قاعدة درجة (جدول/وزن) يتم هنا فقط حتى لا تتفرّق النسخ بين الجائزتين.

// أبحاث المجلس الأعلى للجامعات: [متخصصة, غير متخصصة] حسب فئة تقييم المجلة
const COUNCIL_TABLE = {
  "7": { true: 5, false: 4 },
  "5-6": { true: 4, false: 3 },
  "3-4": { true: 3, false: 2 },
  "1-2": { true: 2, false: 1 },
};

// الأبحاث الدولية: الربع × دور الباحث × (متخصصة/غير متخصصة)
const INTERNATIONAL_TABLE = {
  q1: {
    "وحيد": { true: 7, false: 6 },
    "مراسل": { true: 6, false: 5 },
    "مشارك": { true: 5, false: 4 },
  },
  q2: {
    "وحيد": { true: 6, false: 5 },
    "مراسل": { true: 5, false: 4 },
    "مشارك": { true: 4, false: 3 },
  },
  q3: {
    "وحيد": { true: 5, false: 4 },
    "مراسل": { true: 4, false: 3 },
    "مشارك": { true: 3, false: 2 },
  },
  q4: {
    "وحيد": { true: 4, false: 3 },
    "مراسل": { true: 3, false: 2 },
    "مشارك": { true: 2, false: 1 },
  },
};

// بحث مفهرس في Scopus بدون فئة مجلس = 3 درجات (في قسم النشر وقسم التقييم العلمي)
const SCOPUS_INDEXED_POINTS = 3;

// الجوائز والمنح وبراءات الاختراع
const AWARDS_POINTS = {
  global: 2,
  regional: 1,
  local: 0.5,
};

// الهيئات العلمية والجمعيات
const BODY_POINTS = { international: 1, specialized: 0.5, local: 0.5 };

// المؤتمرات وورش العمل والمعارض
const CONFERENCE_POINTS = {
  international: 1,
  local: 0.5,
  participating: 0.5,
  internationalExhibition: 0.5,
  localExhibition: 0.5,
};

// المؤلفات العلمية
const BOOK_POINTS = { international: 2, local: 1, chapter: 1, review: 0.5 };

// التحكيم العلمي
const REVIEW_POINTS = {
  international: 1,
  local: 0.5,
  thesis: 0.5,
  book: 0.5,
  promotionCommittee: 1,
};

// المشروعات البحثية الممولة والمراكز والمعامل
const FUNDED_POINTS = {
  main: 2,
  participant: 1,
  university: 0.5,
  centerOrLab: 2,
};

// الإشراف على الرسائل: درجة لكل رسالة (ماجستير/دكتوراه)
const THESIS_POINT = 1;

// تحقيق وترجمة الكتب: 3 درجات لكل كتاب
const TRANSLATION_POINT = 3;

// الأنشطة المجتمعية (بنود استمارة العلوم الإنسانية) — بصياغة الـrubric الرسمي
// + الصياغات القديمة بنفس الدرجات (طلبات محفوظة قبل تغيير الصياغة)
const COMMUNITY_ACTIVITY_WEIGHTS = {
  "المشاركة في إعداد وتنفيذ البرامج الدراسية": 2,
  "المشاريع القومية": 3,
  "استشارات وخدمات مجتمعية وثقافية": 2,
  "استشارات وخدمات مجتمعية": 2, // صياغة قديمة
  "برامج ذات مردود مجتمعي": 2,
  "الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني": 2,
  "المشاركة في الأعمال الإنشائية": 2,
  "مشاركة في أعمال إنسانية": 2, // صياغة قديمة
  "مدير وحدة الجودة بالكلية": 3,
  "رئيس معيار": 2,
  "عضو بأحد المعايير": 1,
  "أنشطة طلابية ومجتمعية": 2,
};

// المناصب الإدارية (تُقرأ من عناصر النشاط المجتمعي ذات النوع «مناصب إدارية»)
const ADMINISTRATIVE_WEIGHTS = {
  "رئيس جامعة": 5,
  "نائب رئيس جامعة": 5,
  "مناصب مرموقة خارج الجامعة": 5,
  "عميد كلية": 4,
  "وكيل كلية": 4,
  "رئيس قسم": 3,
  "مدير برنامج أكاديمي": 3,
};

module.exports = {
  COUNCIL_TABLE,
  INTERNATIONAL_TABLE,
  SCOPUS_INDEXED_POINTS,
  AWARDS_POINTS,
  BODY_POINTS,
  CONFERENCE_POINTS,
  BOOK_POINTS,
  REVIEW_POINTS,
  FUNDED_POINTS,
  THESIS_POINT,
  TRANSLATION_POINT,
  COMMUNITY_ACTIVITY_WEIGHTS,
  ADMINISTRATIVE_WEIGHTS,
};
