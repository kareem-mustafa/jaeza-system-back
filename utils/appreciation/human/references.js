// أدوات الجائزة التقديرية للقطاع الإنساني: ACADEMIC_POPULATE، ACADEMIC_NESTED_POPULATE، APPLICANT_PROFILE_FIELDS، JUDGE_PROFILE_FIELDS، applicantPopulate، judgePopulate، academicRef، academicTitle، ADMINISTRATIVE_POSITION_PARENT، COMMUNITY_ACTIVITY_TITLES، LEGACY_COMMUNITY_ACTIVITY_TITLES، COMMUNITY_ACTIVITY_TITLE_ENUM، ADMINISTRATIVE_POSITIONS، requiresAdministrativePosition.
const ACADEMIC_PATHS = ["university", "college", "department"];
const ACADEMIC_FIELDS = ACADEMIC_PATHS.join(" ");
const TITLE_ONLY = "title";

const ACADEMIC_POPULATE = { path: ACADEMIC_FIELDS, select: TITLE_ONLY };

const ACADEMIC_NESTED_POPULATE = ACADEMIC_PATHS.map((path) => ({
  path,
  select: TITLE_ONLY,
}));

const APPLICANT_PROFILE_FIELDS = `fullName email NID phoneNumber scientificDegree ${ACADEMIC_FIELDS}`;
const JUDGE_PROFILE_FIELDS = `fullName email scientificDegree ${ACADEMIC_FIELDS}`;

const userPopulate = (path, fields) => ({
  path,
  select: fields,
  populate: ACADEMIC_NESTED_POPULATE,
});

const applicantPopulate = (fields = APPLICANT_PROFILE_FIELDS) =>
  userPopulate("applicantId", fields);

const judgePopulate = (fields = JUDGE_PROFILE_FIELDS) =>
  userPopulate("judgmentIds", fields);


const academicRef = (ref) => {
  if (!ref) return null;
  return { _id: ref._id ?? ref, title: ref.title ?? null };
};

const academicTitle = (ref) => {
  if (ref === null || ref === undefined) return null;
  if (typeof ref === "object") return ref.title ?? ref._id?.toString() ?? null;
  return String(ref);
};

const ADMINISTRATIVE_POSITION_PARENT = "مناصب إدارية";

 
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
  "عضوية لجان ترقيات"
];

 
const LEGACY_COMMUNITY_ACTIVITY_TITLES = [
  "المشاريع القومية",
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
  ACADEMIC_POPULATE,
  ACADEMIC_NESTED_POPULATE,
  APPLICANT_PROFILE_FIELDS,
  JUDGE_PROFILE_FIELDS,
  applicantPopulate,
  judgePopulate,
  academicRef,
  academicTitle,
  ADMINISTRATIVE_POSITION_PARENT,
  COMMUNITY_ACTIVITY_TITLES,
  LEGACY_COMMUNITY_ACTIVITY_TITLES,
  COMMUNITY_ACTIVITY_TITLE_ENUM,
  ADMINISTRATIVE_POSITIONS,
  requiresAdministrativePosition,
};
