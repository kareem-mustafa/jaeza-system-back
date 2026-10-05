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
const RESEARCH_AUTHOR_FIELDS = `nameAr nameEn email ${ACADEMIC_FIELDS} job academicDegree belongsToQU`;

const RESEARCH_AUTHORS_PATH = "internationalResearchEvaluation.researchAuthors";

const userPopulate = (path, fields) => ({
  path,
  select: fields,
  populate: ACADEMIC_NESTED_POPULATE,
});

const applicantPopulate = (fields = APPLICANT_PROFILE_FIELDS) =>
  userPopulate("applicantId", fields);

const judgePopulate = (fields = JUDGE_PROFILE_FIELDS) =>
  userPopulate("judgmentIds", fields);

const researchAuthorsPopulate = (fields = RESEARCH_AUTHOR_FIELDS) => ({
  path: RESEARCH_AUTHORS_PATH,
  select: fields,
});

// بيشتغل مع القيمة populated ({ _id, title }) أو ObjectId أو string.
const academicRef = (ref) => {
  if (!ref) return null;
  return { _id: ref._id ?? ref, title: ref.title ?? null };
};

const academicTitle = (ref) => {
  if (ref === null || ref === undefined) return null;
  if (typeof ref === "object") return ref.title ?? ref._id?.toString() ?? null;
  return String(ref);
};

const authorDisplayName = (author) => {
  if (!author) return "";
  if (typeof author === "string") return author;
  return author.nameAr || author.nameEn || String(author._id || "");
};

module.exports = {
  ACADEMIC_POPULATE,
  ACADEMIC_NESTED_POPULATE,
  APPLICANT_PROFILE_FIELDS,
  JUDGE_PROFILE_FIELDS,
  RESEARCH_AUTHOR_FIELDS,
  RESEARCH_AUTHORS_PATH,
  applicantPopulate,
  judgePopulate,
  researchAuthorsPopulate,
  academicRef,
  academicTitle,
  authorDisplayName,
};