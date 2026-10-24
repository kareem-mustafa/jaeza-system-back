// أنواع الأنشطة المجتمعية والمناصب الإدارية — مصدر واحد.
// الـsubschemas (communityActivityEntry / administrativePosition) والـmetadata
// (config/formRules.js) كلهم بيستوردوا من هنا.

const ADMINISTRATIVE_POSITION_PARENT = "مناصب إدارية";

/* كل أنواع الأنشطة المجتمعية (بينها الأنواع اللي ليها منصب إداري) */
const COMMUNITY_ACTIVITY_TITLES = [
  "المشاركة في إعداد وتنفيذ البرامج الدراسية",
  "المشاريع القومية",
  "برامج ذات مردود مجتمعي",
  "القوافل",
  "عضوية لجان علمية بالجامعة أو خارجها",
  "استشارات وخدمات مجتمعية",
  "الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني",
  "مشاركة في أعمال إنسانية",
  "المشاركة في أعمال الجودة",
  "مدير وحدة الجودة بالكلية",
  "رئيس معيار",
  "عضو بأحد المعايير",
  "الأنشطة الجامعية",
  "أنشطة طلابية ومجتمعية",
  "عضوية لجان ترقيات",
  ADMINISTRATIVE_POSITION_PARENT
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

/* هل النوع ده محتاج يختار منصب إداري؟ */
const requiresAdministrativePosition = (title) =>
  ADMINISTRATIVE_POSITION_PARENT === title;

module.exports = {
  ADMINISTRATIVE_POSITION_PARENT,
  COMMUNITY_ACTIVITY_TITLES,
  ADMINISTRATIVE_POSITIONS,
  requiresAdministrativePosition,
};
