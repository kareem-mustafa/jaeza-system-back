// أنواع الأنشطة المجتمعية والمناصب الإدارية — مصدر واحد.
// الـsubschemas (communityActivityEntry / administrativePosition) والـmetadata
// (config/formRules.js) كلها تستورد من هنا.

const ADMINISTRATIVE_POSITION_PARENT = "مناصب إدارية";

/* كل أنواع الأنشطة المجتمعية (منها الأنواع التي لها منصب إداري) — بصياغة الـrubric الرسمي */
const COMMUNITY_ACTIVITY_TITLES = [
  "المشاركة في إعداد وتنفيذ البرامج الدراسية",
  "المشروعات القومية",
  "برامج ذات مردود مجتمعي",
  "القوافل",
  "عضوية لجان علمية بالجامعة أو خارجها",
  "استشارات وخدمات مجتمعية وثقافية",
  "الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني",
  "المشاركة في الأعمال الإنشائية",
  "المشاركة في أعمال الجودة",
  "مدير وحدة الجودة بالكلية",
  "رئيس معيار",
  "عضو بأحد المعايير",
  "الأنشطة الجامعية",
  "أنشطة طلابية ومجتمعية",
  "عضوية لجان ترقيات",
  ADMINISTRATIVE_POSITION_PARENT
];

/* صياغات قديمة محفوظة في طلبات سابقة — تبقى صالحة في الـenum ودرجاتها كما هي */
const LEGACY_COMMUNITY_ACTIVITY_TITLES = [
  "المشاريع القومية",
  "استشارات وخدمات مجتمعية",
  "مشاركة في أعمال إنسانية",
];

/* enum الـschema: الصياغة الرسمية + القديمة (حتى لا تكسر الطلبات المحفوظة) */
const COMMUNITY_ACTIVITY_TITLE_ENUM = [
  ...COMMUNITY_ACTIVITY_TITLES,
  ...LEGACY_COMMUNITY_ACTIVITY_TITLES,
];

/* أنواع المناصب الإدارية (تظهر في القائمة الثانية) */
const ADMINISTRATIVE_POSITIONS = [
  "رئيس جامعة",
  "نائب رئيس جامعة",
  "مناصب مرموقة خارج الجامعة",
  "عميد كلية",
  "وكيل كلية",
  "رئيس قسم",
  "مدير برنامج أكاديمي",
];

/* هل هذا النوع يتطلب اختيار منصب إداري؟ */
const requiresAdministrativePosition = (title) =>
  ADMINISTRATIVE_POSITION_PARENT === title;

module.exports = {
  ADMINISTRATIVE_POSITION_PARENT,
  COMMUNITY_ACTIVITY_TITLES,
  LEGACY_COMMUNITY_ACTIVITY_TITLES,
  COMMUNITY_ACTIVITY_TITLE_ENUM,
  ADMINISTRATIVE_POSITIONS,
  requiresAdministrativePosition,
};
