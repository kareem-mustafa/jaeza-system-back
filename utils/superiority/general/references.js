// أدوات الجائزة التفوق للقطاع العام: ACADEMIC_POPULATE، ACADEMIC_NESTED_POPULATE، APPLICANT_PROFILE_FIELDS، JUDGE_PROFILE_FIELDS، applicantPopulate، judgePopulate، academicRef، academicTitle، COMMUNITY_ACTIVITY_TITLES، COMMUNITY_ACTIVITY_TITLE_ENUM، ADMINISTRATIVE_POSITIONS.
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

// القائمة المعيارية الوحيدة للقطاع العام في التفوق (ب-6 الأنشطة العلمية والإدارية
// والمجتمعية — مطابقة لاستمارات التقييم ولما ترسله الواجهة
// (formRules.communityActivityTitles من utils/communityActivities) حتى لا يتعارض
// الاختيار عند الإرسال ولا يضيع عند الاستدعاء (المسودة/التعديل).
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
  "عضوية لجان ترقيات",
];

// أسماء قديمة كانت تُخزَّن في مسودات سابقة: تُقبَل عند القراءة وتُحوَّل للمعياري عند الحفظ.
const COMMUNITY_ACTIVITY_TITLE_ALIASES = {
  "المشروعات القومية": "المشاريع القومية",
  "مشاركة في أعمال إنشائية": "المشاركة في الأعمال الإنشائية",
  "أعمال إنسانية": "المشاركة في الأعمال الإنشائية",
  "مشاركة في أعمال إنسانية": "المشاركة في الأعمال الإنشائية",
  "استشارات وخدمات مجتمعية": "استشارات وخدمات مجتمعية وثقافية",
};

const normalizeCommunityTitle = (title) =>
  COMMUNITY_ACTIVITY_TITLE_ALIASES[String(title || "").trim()] ||
  String(title || "").trim();

const COMMUNITY_ACTIVITY_TITLE_ENUM = [
  ...COMMUNITY_ACTIVITY_TITLES,
  ...Object.keys(COMMUNITY_ACTIVITY_TITLE_ALIASES),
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

const firstTitleValue = (row) => {
  const titles = Array.isArray(row?.title) ? row.title : [row?.title];
  return titles.map((t) => String(t || "").trim()).find(Boolean) || "";
};

// توحيد (ب-6) عند كل حفظ: تحويل الأسماء القديمة للمعياري، ونقل أي صف قديم عنوانه
// «مناصب إدارية» داخل الأنشطة المجتمعية إلى المناصب الإدارية (المنصب الحقيقي في
// `administrativePosition`) مع الحفاظ على `_id` والملف — حتى لا يتعارض الاستدعاء أبدًا.
// دالة نقية وقابلة للتكرار (idempotent) فتصلح داخل تحقق Zod الذي يُستدعى مرتين.
const normalizeCommunityAndPositions = (scientificActivity) => {
  if (!scientificActivity || typeof scientificActivity !== "object") return scientificActivity;

  const positions = (Array.isArray(scientificActivity.administrativePositions)
    ? scientificActivity.administrativePositions
    : []
  ).map((row) => {
    const title = firstTitleValue(row);
    const realTitle =
      title && title !== ADMINISTRATIVE_POSITION_PARENT
        ? title
        : String(row?.administrativePosition || "").trim();
    const { administrativePosition, ...rest } = row || {};
    return { ...rest, title: realTitle ? [realTitle] : [] };
  });

  const communityActivities = [];
  for (const row of Array.isArray(scientificActivity.communityActivities)
    ? scientificActivity.communityActivities
    : []) {
    const { administrativePosition, ...rest } = row || {};
    const titles = (Array.isArray(row?.title) ? row.title : [row?.title])
      .map((t) => normalizeCommunityTitle(t))
      .filter(Boolean);
    if (titles.includes(ADMINISTRATIVE_POSITION_PARENT)) {
      const realTitle =
        String(administrativePosition || "").trim() ||
        titles.find((t) => t !== ADMINISTRATIVE_POSITION_PARENT) ||
        "";
      if (realTitle && ADMINISTRATIVE_POSITIONS.includes(realTitle)) {
        positions.push({ ...rest, title: [realTitle] });
      }
      continue;
    }
    communityActivities.push({ ...rest, title: titles });
  }

  return { ...scientificActivity, communityActivities, administrativePositions: positions };
};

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
  COMMUNITY_ACTIVITY_TITLE_ENUM,
  COMMUNITY_ACTIVITY_TITLE_ALIASES,
  normalizeCommunityTitle,
  normalizeCommunityAndPositions,
  ADMINISTRATIVE_POSITIONS,
};
