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

// يعمل مع القيمة populated ({ _id, title }) أو ObjectId أو string.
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

// يحوّل بيانات مقدّم الطلب (User) إلى عنصر مؤلف للعرض.
const applicantAuthor = (applicant) => {
  if (!applicant || typeof applicant !== "object") return null;
  const name =
    applicant.fullName || applicant.nameAr || applicant.nameEn || "";
  if (!name && !applicant.email) return null;

  return {
    _id: applicant._id ?? null,
    nameAr: name,
    nameEn: name,
    email: applicant.email || "",
    nationalId: applicant.NID || applicant.nationalId || "",
    university: applicant.university ?? null,
    college: applicant.college ?? null,
    department: applicant.department ?? null,
    job: applicant.scientificDegree || "",
    academicDegree: applicant.scientificDegree || "",
    belongsToQU: true,
    isApplicant: true,
  };
};

const isSameAuthorAsApplicant = (author, applicant) => {
  if (!author || !applicant) return false;
  if (typeof author === "object" && author.isApplicant === true) return true;

  const applicantId = String(applicant._id || applicant.id || "");
  const authorId = String(author?._id || author);
  if (applicantId && authorId === applicantId) return true;

  const email = String(applicant.email || "").toLowerCase();
  if (email && String(author?.email || "").toLowerCase() === email) return true;

  const nationalId = String(applicant.NID || applicant.nationalId || "");
  if (nationalId && String(author?.nationalId || "") === nationalId) return true;

  return false;
};

// يجمع كل معرّفات مقدّم الطلب (User id) من القيم المختلفة.
const applicantIds = (applicantId, applicantUser) => {
  const ids = new Set();
  const collect = (value) => {
    if (!value) return;
    if (typeof value === "object") {
      const id = value._id ?? value.id;
      if (id) ids.add(String(id));
      return;
    }
    ids.add(String(value));
  };

  collect(applicantId);
  if (applicantUser) collect(applicantUser._id ?? applicantUser.id);
  return ids;
};

// هل العنصر هو صف مقدّم الطلب (isApplicant أو نفس User id)؟
const isApplicantAuthorEntry = (author, applicantIdSet) => {
  if (author && typeof author === "object" && author.isApplicant === true) {
    return true;
  }

  const authorId = String(
    author && typeof author === "object" ? author._id ?? author.id ?? "" : author ?? "",
  ).trim();
  return Boolean(authorId && applicantIdSet.has(authorId));
};

// يستبعد صفوف مقدّم الطلب من قائمة مؤلفين (بدون تعديل الأصل).
const stripApplicantAuthors = (authors, applicantId, applicantUser) => {
  if (!Array.isArray(authors)) return [];
  const ids = applicantIds(applicantId, applicantUser);
  return authors.filter((author) => !isApplicantAuthorEntry(author, ids));
};

// يطبّق الاستبعاد على كل بحث/عنصر قبل فحص الملكية وقبل الحفظ.
const dropApplicantFromAuthors = (entries, applicantId, applicantUser) => {
  if (!Array.isArray(entries)) return entries;
  for (const entry of entries) {
    if (Array.isArray(entry?.researchAuthors)) {
      entry.researchAuthors = stripApplicantAuthors(
        entry.researchAuthors,
        applicantId,
        applicantUser,
      );
    }
  }
  return entries;
};

// يضع مقدّم الطلب أول المؤلفين مع isApplicant، ويستبعد أي نسخة مكررة منه.
const withApplicantFirst = (entry, applicant) => {
  if (!entry) return entry;
  const applicantEntry = applicantAuthor(applicant);
  if (!applicantEntry) return entry;

  const list = Array.isArray(entry.researchAuthors) ? entry.researchAuthors : [];
  entry.researchAuthors = [
    applicantEntry,
    ...list.filter((author) => !isSameAuthorAsApplicant(author, applicant)),
  ];
  return entry;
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
  applicantAuthor,
  isSameAuthorAsApplicant,
  stripApplicantAuthors,
  dropApplicantFromAuthors,
  withApplicantFirst,
};