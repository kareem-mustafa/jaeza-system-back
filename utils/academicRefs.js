/**
 * college/ department في الـUser بقوا ObjectId بيأشروا على College/ Department.
 * فلو الـpopulate اتساب، الرد بيبعت ObjectId خام والـfrontend مش هيعرف يعرض
 * اسم الكلية/القسم في التفاصيل. فأي رد بيعرضهم لازم يستخدم الـspecs دي.
 */

const ACADEMIC_TITLE_SELECT = "title";

/** college/ department على query أو doc من نوع User. */
const ACADEMIC_POPULATE = {
  path: "college department",
  select: ACADEMIC_TITLE_SELECT,
};

/** نفس الـpopulate بالشكل اللي بيتحط جوّه populate تاني (nested). */
const ACADEMIC_NESTED_POPULATE = [
  { path: "college", select: ACADEMIC_TITLE_SELECT },
  { path: "department", select: ACADEMIC_TITLE_SELECT },
];

/** حقول المتقدم اللي بتظهر في تفاصيل الطلب/التقرير. */
const APPLICANT_PROFILE_FIELDS = "fullName email NID phoneNumber college department";

/**
 * populate لـapplicantId بيجيب الـUser ومعاه الكلية/القسم كأسماء.
 * @param {string} [fields] حقول الـUser المطلوبة ( college/ department لازم تكون فيها ).
 * @returns {{ path: string, select: string, populate: object[] }}
 */
const applicantPopulate = (fields = APPLICANT_PROFILE_FIELDS) => ({
  path: "applicantId",
  select: fields,
  populate: ACADEMIC_NESTED_POPULATE,
});

/**
 * populate لـjudgmentIds (المحكمين) — المحكمين/users ليهم college & department برضه.
 * @param {string} [fields] حقول الـUser المطلوبة.
 * @returns {{ path: string, select: string, populate: object[] }}
 */
const judgePopulate = (fields = "fullName name email college department") => ({
  path: "judgmentIds",
  select: fields,
  populate: ACADEMIC_NESTED_POPULATE,
});

/**
 * يقرأ عنوان الكلية/القسم من مرجع متpopulated أو raw.
 * @param {object|string|null|undefined} ref
 * @returns {string|null}
 */
const academicTitle = (ref) => {
  if (ref === null || ref === undefined) return null;
  if (typeof ref === "object") return ref.title ?? ref._id?.toString() ?? null;
  return String(ref);
};

module.exports = {
  ACADEMIC_POPULATE,
  ACADEMIC_NESTED_POPULATE,
  APPLICANT_PROFILE_FIELDS,
  applicantPopulate,
  judgePopulate,
  academicTitle,
};