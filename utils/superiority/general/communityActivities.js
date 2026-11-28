// أنواع الأنشطة المجتمعية والمناصب الإدارية — القطاع العلمي.
// القائمة من جدول النشاط العلمي في استمارة X1 (بند المشاركة المجتمعية والإدارية).

const ADMINISTRATIVE_POSITION_PARENT = "مناصب إدارية";

const COMMUNITY_ACTIVITY_TITLES = [
  "المشاركة في إعداد وتنفيذ البرامج الدراسية",
  "المشروعات القومية",
  "القوافل",
  "عضوية لجان علمية بالجامعة أو خارجها",
  "استشارات وخدمات مجتمعية وثقافية",
  "الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني",
  "أعمال إنسانية",
  "المشاركة في أعمال الجودة",
  "الأنشطة الجامعية",
  ADMINISTRATIVE_POSITION_PARENT,
];

const COMMUNITY_ACTIVITY_TITLE_ENUM = [...COMMUNITY_ACTIVITY_TITLES];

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
  COMMUNITY_ACTIVITY_TITLE_ENUM,
  ADMINISTRATIVE_POSITIONS,
  requiresAdministrativePosition,
};
