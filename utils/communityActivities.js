// أدوات مشترك: ADMINISTRATIVE_POSITION_PARENT، COMMUNITY_ACTIVITY_TITLES، LEGACY_COMMUNITY_ACTIVITY_TITLES، COMMUNITY_ACTIVITY_TITLE_ENUM، ADMINISTRATIVE_POSITIONS، requiresAdministrativePosition.
const ADMINISTRATIVE_POSITION_PARENT = "مناصب إدارية";

 
const COMMUNITY_ACTIVITY_TITLES = [
  "المشاركة في إعداد وتنفيذ البرامج الدراسية",
  "المشاريع القومية",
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
  "عضوية لجان ترقيات"
];

 
const LEGACY_COMMUNITY_ACTIVITY_TITLES = [
  ADMINISTRATIVE_POSITION_PARENT,
  "استشارات وخدمات مجتمعية",
  "مشاركة في أعمال إنسانية",
];

 
const COMMUNITY_ACTIVITY_TITLE_ENUM = [
  ...COMMUNITY_ACTIVITY_TITLES,
  ...LEGACY_COMMUNITY_ACTIVITY_TITLES,
];

 
const ADMINISTRATIVE_POSITIONS = [
  "رئيس جامعة",
  "نائب رئيس جامعة",
  "مناصب مرموقة خارج الجامعة",
  "عميد كلية",
  "وكيل كلية",
  "رئيس قسم",
  "مدير برنامج أكاديمي",
];

 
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
