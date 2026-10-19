const mongoose = require("mongoose");
const Application = require("../../../models/superiority/general/application");
const Evaluation = require("../../../models/superiority/general/evaluation");
const Grades = require("../../../models/superiority/general/grades");
const Attachment = require("../../../models/global/Attachment");
const Award = require("../../../models/global/Award");
const Counter = require("../../../models/global/Counter");
const User = require("../../../models/global/User");
const Author = require("../../../models/global/Author");
const { sendNotificationToUser, sendNotificationToUsers } = require("../../global/notifications");
const {
  getRequestFiles,
  fileToUrl,
  safeUnlinkByUrl,
  deleteMulterFiles,
} = require("../../../utils/files");
const {
  groupResearchFilesByIndex,
  researchAttachmentsFromFiles,
  sanitizeAttachmentKey,
  collectItemFileRefs,
  collectEmbeddedFileUrls,
  mergeItemFiles,
} = require("../../../utils/superiority/general/generalSectorFiles");
const {
  applicantPopulate,
  judgePopulate,
  researchAuthorsPopulate,
  RESEARCH_AUTHORS_PATH,
  APPLICANT_PROFILE_FIELDS,
  JUDGE_PROFILE_FIELDS,
} = require("../../../utils/academicRefs");
const {
  STATUS,
  SUPERIORITY_STATUS_VALUES,
  AWARD_OPEN_STATUS,
  statusLabel,
  isEditableStatus,
  MAX_GENERAL_JUDGES,
} = require("../../../utils/applicationStatus");
const { getEffectiveStatus } = require("../../../utils/effectiveStatus");
const { isInvalidPageRange } = require("../../../validators/superiority/generalApplicationValidators");
const { upsertSuggestedGrades } = require("../../../utils/superiority/general/generalSectorGrades");
// ───────── 0) دوال عامة ─────────

const PRIVILEGED_ROLES = ["admin", "supervisor"];

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);
const getRequesterId = (req) => String(req.user._id || req.user.id);
const isPrivileged = (role) => PRIVILEGED_ROLES.includes(role);

// صاحب الطلب؟ (applicantId ممكن يكون ObjectId أو object متعمله populate)
const isOwnerOf = (application, userId) =>
  String(application.applicantId?._id || application.applicantId) === userId;

const isAssignedJudge = (application, userId) =>
  (application.judgmentIds || []).some((judge) => String(judge?._id || judge) === userId);

const ok = (res, data, statusCode = 200, extra = {}) =>
  res.status(statusCode).json({ success: true, ...extra, data });

const fail = (res, statusCode, message, extra = {}) =>
  res.status(statusCode).json({ success: false, message, ...extra });

// بينفذ في الخلفية: الرد مبيستناش، والفشل بيتسجل بس
const runInBackground = (label, fn) => {
  Promise.resolve()
    .then(fn)
    .catch((err) => console.error(`${label}:`, err?.message));
};

// بيستنى كل الـ promises تخلص (نجحت أو فشلت) وبعدين يرمي أول خطأ.
// ده بيمنع إن عملية تفضل شغالة وإحنا بنعمل rollback.
const settleAll = async (promises) => {
  const results = await Promise.allSettled(promises);
  const rejected = results.find((r) => r.status === "rejected");
  if (rejected) throw rejected.reason;
  return results.map((r) => r.value);
};

// ───────── 1) الثوابت والرسائل ─────────

// حالة التقييم اللي بتسمح بتعيين محكّم بديل (وبالتالي تجاوز حد الـ 3)
const REPLACED_JUDGMENT_STATUS = "مستبدل";

// حقول البحث اللي السيرفر وحده يتحكم فيها (بتتشال لو جاية من الفرونت)
const SERVER_MANAGED_ENTRY_FIELDS = [
  "_id",
  "status",
  "rejectionReason",
  "attachments",
  "createdAt",
  "updatedAt",
  "__v",
];

const REQUIRED_TEXT_FIELDS = [
  ["journalTitle", "عنوان المجلة"],
  ["journalUrl", "رابط المجلة"],
  ["isDrafted", "مسودة"],
  ["journalRole", "دور الباحث"],
  ["researchTitle", "عنوان البحث"],
  ["researchUrl", "رابط البحث"],
  ["publishDate", "تاريخ النشر"],
  ["journal_ISSN", "رقم المجلة"],
  ["pageCountFrom", "رقم الصفحة الابتدائية"],
  ["pageCountTo", "رقم الصفحة النهائية"],
  ["DOIFactor", "DOI"],
];

// الجذور المسموح تتحط عليها ملفات (pdf/image) المدمجة، والمقاطع المرفوضة (حماية من prototype pollution)
const ITEM_FILE_ROOTS = new Set(["scientificActivity", "internationalPublishing"]);
const UNSAFE_PATH_SEGMENTS = new Set(["__proto__", "constructor", "prototype"]);

const MSG = {
  INVALID_ID: "صيغة الـ ID غير صحيحة",
  INVALID_DATA: "بيانات غير صالحة",
  APPLICATION_NOT_FOUND: "الطلب غير موجود",
  INVALID_STATUS: "حالة الطلب غير صحيحة",
  INVALID_PAGE_RANGE: "رقم الصفحة الابتدائية يجب أن يكون أصغر من أو يساوي رقم الصفحة النهائية",
  INVALID_JUDGES_LIST: "يجب إرسال قائمة المحكّمين (ويمكن أن تكون فارغة)",
  INVALID_JUDGES: "بعض المحكّمين غير موجودين أو غير مفعّلين",

  ENTRY_NOT_FOUND: "البحث غير موجود",
  AWARD_NOT_FOUND: "الجائزة غير موجودة",
  AWARD_NOT_OPEN: "لا يمكن التقديم على هذه الجائزة إلا عندما تكون الحالة متاح للتقديم",

  FORBIDDEN_VIEW: "غير مسموح لك بعرض هذا الطلب",
  FORBIDDEN_VIEW_USER: "غير مسموح لك بعرض طلبات هذا المستخدم",
  FORBIDDEN_EDIT: "غير مسموح لك بتعديل هذا الطلب",
  FORBIDDEN_DELETE: "غير مسموح لك بحذف هذا الطلب",
  FORBIDDEN_DELETE_SUBMITTED: "لا يمكن حذف طلب تم تقديمه",
  FORBIDDEN_DELETE_ENTRY: "غير مسموح لك بحذف هذا البحث",

  INCOMPLETE_PENDING: "بيانات الطلب ناقصة للتحويل إلى معلق",
  AUTHORS_NOT_OWNED: "مؤلف أو أكثر غير موجودين في قائمة المؤلفين الخاصة بصاحب الطلب",

  CANNOT_REVERT_DRAFT: "لا يمكن إرجاع الطلب لحالة مسودة بعد أن أصبح معلقًا",
  CANNOT_SET_DRAFT: "لا يمكن إرجاع الطلب إلى حالة مسودة",
  CANNOT_CHANGE_STATUS_HERE: "لا يمكن تغيير حالة الطلب من هذا المسار",
  CANNOT_CHANGE_UNSUBMITTED: "لا يمكن تغيير حالة طلب لم يتم تقديمه بعد",
  CANNOT_ASSIGN_ON_DRAFT: "لا يمكن تعيين محكمين على طلب مسودة",
  CANNOT_ASSIGN_APPLICANT: "لا يمكن تعيين المتقدم محكمًا على بحثه الخاص",
  EXCEED_MAX_JUDGES_WITHOUT_REPLACEMENT: `لا يمكن تعيين أكثر من ${MAX_GENERAL_JUDGES} محكّمين إلا بعد استبدال أحدهم`,
  CANNOT_EDIT_AFTER_REVIEW: "لا يمكن تعديل الطلب بعد بدء مراجعته",

  CANNOT_DELETE_LAST_ENTRY: "لا يمكن حذف آخر بحث في طلب مقدَّم",
  CANNOT_DELETE_ENTRY_AFTER_REVIEW: "لا يمكن حذف بحث بعد بدء مراجعة الطلب",
};

// ───────── 2) دوال صغيرة عامة ─────────

const hasText = (value) => Boolean(value && String(value).trim());
// قيمة موجودة فعلًا: نص غير فاضي، أو boolean (حتى false)، أو رقم (حتى 0)
const isFilled = (value) =>
  typeof value === "boolean" || typeof value === "number" || hasText(value);
const refId = (ref) => (ref && typeof ref === "object" && ref._id ? ref._id : ref);

const omit = (obj, keys) =>
  Object.fromEntries(Object.entries(obj || {}).filter(([key]) => !keys.includes(key)));

const warnedOnce = new Set();
const warnOnce = (message, key = message) => {
  if (warnedOnce.has(key)) return;
  warnedOnce.add(key);
  console.warn(`[general-application] ${message}`);
};

const splitPath = (path) => String(path).split(".");
const isIndexSegment = (part) => /^\d+$/.test(part);
const getByPath = (root, path) =>
  splitPath(path).reduce((acc, key) => (acc == null ? acc : acc[key]), root);

const setByPath = (root, path, value) => {
  const parts = splitPath(path);
  let current = root;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    if (current[key] == null || typeof current[key] !== "object") {
      current[key] = isIndexSegment(parts[i + 1]) ? [] : {};
    }
    current = current[key];
  }
  current[parts[parts.length - 1]] = value;
};

const entryPath = (idx, ...rest) =>
  ["internationalResearchEvaluation", String(idx), ...rest].join(".");

const getAttachmentsObj = (attachments) =>
  attachments && typeof attachments === "object" && !Array.isArray(attachments)
    ? attachments instanceof Map
      ? Object.fromEntries(attachments)
      : { ...attachments }
    : {};

// ───────── معالجة الأخطاء وجلب الطلب ─────────

const mongooseErrorsByField = (err) => {
  const out = {};
  for (const [path, detail] of Object.entries(err.errors || {})) {
    const key = path || "root";
    if (key in out) continue;
    out[key] = detail?.message || MSG.INVALID_DATA;
  }
  return out;
};

const summarizeFieldErrors = (errorsByField) => {
  const keys = Object.keys(errorsByField);
  if (keys.length === 0) return MSG.INVALID_DATA;
  return keys.length === 1
    ? errorsByField[keys[0]]
    : `بيانات غير صالحة (${keys.length} أخطاء)`;
};

// أخطاء البيانات والـ ID بترجع 400، والباقي لـ error middleware
const handleError = (err, res, next) => {
  if (err.name === "ValidationError") {
    const errorsByField = mongooseErrorsByField(err);
    return fail(res, 400, summarizeFieldErrors(errorsByField), {
      errors: Object.entries(errorsByField).map(([field, message]) =>
        field === "root" ? message : `[${field}]: ${message}`,
      ),
      errorsByField,
    });
  }
  if (err.name === "CastError") {
    return fail(res, 400, MSG.INVALID_ID, { errors: [MSG.INVALID_ID], errorsByField: {} });
  }
  return next(err);
};

// بيجيب الطلب، ولو فيه مشكلة بيرد بنفسه ويرجّع null
const findApplicationOrFail = async (res, id) => {
  if (!isValidId(id)) {
    fail(res, 400, MSG.INVALID_ID);
    return null;
  }
  const application = await Application.findById(id);
  if (!application) {
    fail(res, 404, MSG.APPLICATION_NOT_FOUND);
    return null;
  }
  return application;
};

// ───────── 3) الصلاحيات ─────────

// صاحبه دايمًا | المسودة له بس | الإدارة أي طلب مش مسودة | المحكّم المعيّن عليه
const canViewApplication = (application, user) => {
  const userId = String(user._id || user.id);
  if (isOwnerOf(application, userId)) return true;
  if (application.status === STATUS.DRAFT) return false;
  if (isPrivileged(user.role)) return true;
  if (user.role === "judge") return isAssignedJudge(application, userId);
  return false;
};

/*
 * المحكّم مينفعش يعرف باقي المحكمين المعيّنين معاه ولا تقييماتهم ولا المتوسط
 * النهائي (اللي بيتحسب منهم). فبنشيل بياناتهم من الرد ونسيب المحكّم الحالي بس.
 */
const hidePeerJudgesForJudge = (data, user) => {
  if (!data || !user || user.role !== "judge") return data;
  const myId = String(user._id || user.id);
  const isMe = (judge) => String(judge?._id || judge) === myId;

  if (Array.isArray(data.judgmentIds)) data.judgmentIds = data.judgmentIds.filter(isMe);
  if (Array.isArray(data.judgmentsBy)) data.judgmentsBy = data.judgmentsBy.filter(isMe);
  delete data.finalAvgScore;
  return data;
};

// ───────── 4) الجائزة والرقم المرجعي ─────────

// الجائزة (lean). withTitles بتجيب عناوين النوع والفئة (للرقم المرجعي بس)
const getAward = (awardId, { withTitles = false } = {}) => {
  const query = Award.findById(awardId).select("status title category type");
  if (withTitles) query.populate("type", "title").populate("category", "title");
  return query.lean();
};

const referenceArgs = (award) => ({
  prizeTitle: award?.type?.title,
  categoryTitle: award?.category?.title,
});

// الرقم المرجعي: بادئة لكل جائزة/فئة + عدّاد ذرّي منفصل لكل فئة (مثال: تفوق + علوم تطبيقية = SGA)
const PRIZE_PREFIX = {
  "جائزة الجامعة التقديرية": "A",
  "جائزة الجامعة التشجيعية": "E",
  "جائزة الجامعة للتفوق": "S",
  "جائزة مساهمة تكليف النشر العلمى": "SP",
};
const SECTOR_PREFIX = {
  "العلوم والبحث العلمى التطبيقى": "GA",
  "العلوم الإنسانية والتربوية والتجارية": "HA",
};
const buildReferencePrefix = (prizeTitle, categoryTitle) =>
  `${PRIZE_PREFIX[prizeTitle] || "APP"}${SECTOR_PREFIX[categoryTitle] || ""}`;

const nextReferenceCode = async ({ prizeTitle, categoryTitle }) => {
  const prefix = buildReferencePrefix(prizeTitle, categoryTitle);
  const counterKey = [prizeTitle, categoryTitle].filter(Boolean).join(" - ") || prefix;
  const counter = await Counter.findByIdAndUpdate(
    counterKey,
    { $inc: { seq: 1 } },
    { returnDocument: "after", upsert: true },
  );
  return `${prefix}-${String(counter.seq).padStart(4, "0")}`;
};

// بيحط الرقم المرجعي في save خفيفة (بتفحص الحقل المتغيّر بس)
const assignReferenceCode = async (application, award) => {
  application.referenceCode = await nextReferenceCode(referenceArgs(award));
  await application.save({ validateModifiedOnly: true });
};

// ───────── 5) الملفات (على الـ disk، كلها في الخلفية) ─────────

const unlinkFilesLater = (urls) => {
  if (urls.length === 0) return;
  runInBackground("حذف الملفات", () =>
    Promise.allSettled(urls.map((url) => safeUnlinkByUrl(url))),
  );
};

const discardUploadsLater = (files) => {
  if (files.length === 0) return;
  runInBackground("حذف الملفات المرفوعة", () => deleteMulterFiles(files));
};

const discardUnusedUploads = (uploadedFiles, usedUrls) =>
  discardUploadsLater(uploadedFiles.filter((f) => !usedUrls.has(fileToUrl(f))));

// ───────── 6) تجهيز الرد للفرونت ─────────

const getAttachmentDocs = (applicationIds) =>
  Attachment.find({ applicationId: { $in: applicationIds } }).lean();

/*
 * قائمة مرفقات الطلب الموحّدة: ملفات الأبحاث (kind: research) + ملفات عناصر
 * الأنشطة المدمجة صور/PDF (kind: item). كل ملف فيه isImage لسهولة الفلترة.
 */
const buildAttachmentsList = (application, attachmentDocs) => {
  const entries = application.internationalResearchEvaluation || [];
  const entryIndexById = new Map(entries.map((entry, idx) => [String(entry._id), idx]));
  const entryTitleById = new Map(
    entries.map((entry) => [String(entry._id), entry.researchTitle || null]),
  );

  return attachmentDocs.map((att) => {
    const isResearch = Boolean(att.journalEntryId);
    const base = {
      _id: att._id,
      kind: isResearch ? "research" : "item",
      category: att.category,
      url: att.url,
      originalName: att.fileName,
      mimeType: att.mimeType,
      isImage: String(att.mimeType || "").startsWith("image/"),
      ...(att.createdAt ? { createdAt: att.createdAt } : {}),
    };

    if (isResearch) {
      return {
        ...base,
        journalEntryId: att.journalEntryId,
        entryIndex: entryIndexById.get(String(att.journalEntryId)) ?? 0,
        researchTitle: entryTitleById.get(String(att.journalEntryId)) ?? null,
      };
    }
    return { ...base, itemType: att.itemType ?? null, itemId: att.itemId ?? null };
  });
};

// بيضيف الحالة الفعلية والمرفقات على object عادي
const shapeApplication = (data, attachmentDocs, viewer) => {
  for (const entry of data.internationalResearchEvaluation || []) {
    entry.attachments = getAttachmentsObj(entry.attachments);
  }
  data.effectiveStatus = getEffectiveStatus(data);
  data.attachments = buildAttachmentsList(data, attachmentDocs);
  return hidePeerJudgesForJudge(data, viewer);
};

// populate المتقدم والمؤلفين في مرة واحدة. فشل المؤلفين القدام متسامح، المتقدم لأ.
const populateRefs = async (application) => {
  const paths = [];
  if (!application.populated("applicantId")) {
    paths.push(applicantPopulate(APPLICANT_PROFILE_FIELDS));
  }
  if (!application.populated(RESEARCH_AUTHORS_PATH)) {
    paths.push(researchAuthorsPopulate());
  }
  if (paths.length === 0) return;

  try {
    await application.populate(paths);
  } catch (err) {
    warnOnce(`populate refs: ${err.message}`, `populateRefs:${application._id}`);
    const required = paths.filter((p) => p.path !== RESEARCH_AUTHORS_PATH);
    if (required.length > 0) await application.populate(required);
  }
};

// طلب واحد (document) → JSON كامل. الـ populate والمرفقات بيشتغلوا مع بعض.
const toApiApplication = async (application, attachmentDocs, viewer) => {
  const [docs] = await Promise.all([
    attachmentDocs ?? getAttachmentDocs([application._id]),
    populateRefs(application),
  ]);
  return shapeApplication(application.toObject({ flattenMaps: true }), docs, viewer);
};

// قائمة طلبات (lean أو documents) بـ query واحدة للمرفقات
const toApiApplications = async (applications, viewer) => {
  if (applications.length === 0) return [];

  const docs = await getAttachmentDocs(applications.map((app) => app._id));
  const docsByApplication = new Map();
  for (const doc of docs) {
    const key = String(doc.applicationId);
    if (!docsByApplication.has(key)) docsByApplication.set(key, []);
    docsByApplication.get(key).push(doc);
  }

  // GET متسامح: أي سجل مش قادر يتبني بيتخطى بسطر لوج بدل ما يرجّع 500
  const list = [];
  for (const app of applications) {
    try {
      const plain =
        typeof app.toObject === "function" ? app.toObject({ flattenMaps: true }) : app;
      list.push(shapeApplication(plain, docsByApplication.get(String(app._id)) || [], viewer));
    } catch (err) {
      console.error("general-application toApiApplications:", String(app._id), err?.message);
    }
  }
  return list;
};

// لو التجهيز فشل بعد نجاح العملية يرجّع نسخة بسيطة بدل 500
const sendApplication = async (
  res,
  application,
  { statusCode = 200, message, viewer } = {},
) => {
  let data;
  try {
    data = await toApiApplication(application, undefined, viewer);
  } catch (err) {
    console.error("فشل تجهيز الاستجابة:", err.message);
    data = hidePeerJudgesForJudge(application.toObject({ flattenMaps: true }), viewer);
  }
  return ok(res, data, statusCode, message ? { message } : {});
};

// query موحّدة للقوائم (lean أسرع بكتير من الـ documents)
const listApplications = (filter, { withJudges = false } = {}) => {
  const query = Application.find(filter)
    .populate("awardId")
    .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS));
  if (withJudges) query.populate(judgePopulate(JUDGE_PROFILE_FIELDS));
  return query.populate(researchAuthorsPopulate()).sort({ createdAt: -1 }).lean();
};

// ───────── 7) الإشعارات (بتتنفذ في الخلفية على نسخة خفيفة من الطلب) ─────────

// بنسجّل الحقول المطلوبة قبل أي populate، عشان الإشعار ميتأثرش بتوقيت الـ populate
const briefOf = (application) => ({
  _id: application._id,
  applicantId: refId(application.applicantId),
  awardId: refId(application.awardId),
  statusReason: application.statusReason,
});

const notifyInBackground = (label, fn) =>
  runInBackground(`${label}: فشل إرسال الإشعارات`, fn);

const getApplicantName = async (applicantId) => {
  const applicant = await User.findById(applicantId).select("fullName").lean();
  return applicant?.fullName || "مستخدم";
};

const notifyAdmins = async (payload) => {
  const admins = await User.find({ role: "admin", isActive: true }).select("_id").lean();
  await sendNotificationToUsers({ ...payload, userIds: admins.map((admin) => admin._id) });
};

const adminApplicationNotice = (application, award) => ({
  category: refId(award?.category),
  type: refId(award?.type),
  awardId: application.awardId,
  link: `admin/applications/${application._id}?mode=view`,
});

const notifyAdminsOfNewApplication = async (application, award) => {
  const applicantName = await getApplicantName(application.applicantId);
  await notifyAdmins({
    title: "طلب تقديم جديد",
    message: `قام ${applicantName} بتقديم طلب جديد على جائزة "${award?.title || ""}"`,
    notificationType: "NEW_APPLICATION",
    ...adminApplicationNotice(application, award),
  });
};

const notifyAdminsOfAddedEntries = async (application, award, count) => {
  const applicantName = await getApplicantName(application.applicantId);
  const label = count === 1 ? "بحث جديد" : `${count} أبحاث جديدة`;
  await notifyAdmins({
    title: "بحث جديد على طلب سابق",
    message: `قام ${applicantName} بإضافة ${label} على طلبه المُقدَّم على جائزة "${award?.title || ""}"`,
    notificationType: "APPLICATION_ENTRY_ADDED",
    ...adminApplicationNotice(application, award),
  });
};

const notifyApplicantOfStatusChange = async (application, award, newStatus) => {
  const reasonSuffix = application.statusReason ? ` — السبب: ${application.statusReason}` : "";
  await sendNotificationToUser({
    userId: application.applicantId,
    title: "تحديث حالة طلبك",
    message: `تم تغيير حالة طلبك على جائزة "${award?.title || ""}" إلى "${statusLabel(newStatus)}"${reasonSuffix}`,
    notificationType: "APPLICATION_STATUS_CHANGED",
    category: refId(award?.category),
    type: refId(award?.type),
    awardId: application.awardId,
    link: "applicant/my-applications",
  });
};

// الدرجات المقترحة بيانات مشتقّة: فشلها مبيأثرش على الطلب
const saveSuggestedGrades = async (application) => {
  try {
    await upsertSuggestedGrades(application);
  } catch (err) {
    console.error("saveSuggestedGrades failed:", err.message);
  }
};

// ───────── 8) فحص البيانات ─────────

const validatePendingApplicationData = (entries) => {
  if (!entries || entries.length === 0) {
    return { errors: ["يجب إضافة بحث واحد على الأقل"], errorsByField: {} };
  }

  const errors = [];
  const errorsByField = {};

  entries.forEach((entry, idx) => {
    const missing = [];
    const requireAt = (path, label, valid, feminine = false) => {
      if (valid) return;
      missing.push(label);
      if (!errorsByField[path]) {
        errorsByField[path] = `${label} ${feminine ? "مطلوبة" : "مطلوب"}`;
      }
    };

    for (const [field, label, feminine] of REQUIRED_TEXT_FIELDS) {
      requireAt(entryPath(idx, field), label, isFilled(entry[field]), feminine);
    }

    if (isInvalidPageRange(entry.pageCountFrom, entry.pageCountTo)) {
      errorsByField[entryPath(idx, "pageCountTo")] = MSG.INVALID_PAGE_RANGE;
      errors.push(`البحث رقم ${idx + 1}: ${MSG.INVALID_PAGE_RANGE}`);
    }

    requireAt(
      entryPath(idx, "researchAuthors"),
      "مؤلف واحد على الأقل",
      Array.isArray(entry.researchAuthors) && entry.researchAuthors.length > 0,
      true,
    );
    requireAt(
      entryPath(idx, "impactFactor"),
      "معامل التأثير",
      entry.impactFactor !== null && entry.impactFactor !== undefined,
    );

    if (entry.wosClassification?.active) {
      requireAt(
        entryPath(idx, "wosClassification", "wosQuartile"),
        "تصنيف WOS",
        hasText(entry.wosClassification.wosQuartile),
      );
    }

    if (missing.length > 0) {
      errors.push(`البحث رقم ${idx + 1}: الحقول التالية ناقصة — ${missing.join("، ")}`);
    }
  });

  return { errors, errorsByField };
};

// كل المؤلفين لازم يكونوا من قائمة مؤلفين صاحب الطلب نفسه
const validateAuthorsBelongTo = async (entries, applicantId) => {
  const errors = [];
  const errorsByField = {};

  const referencedIds = new Set();
  for (const entry of entries) {
    for (const authorId of entry.researchAuthors || []) {
      const value = String(authorId || "").trim();
      if (value) referencedIds.add(value);
    }
  }
  if (referencedIds.size === 0) return { errors, errorsByField };

  const owned = new Set(
    (
      await Author.find({ _id: { $in: [...referencedIds] }, owner: applicantId })
        .select("_id")
        .lean()
    ).map((doc) => String(doc._id)),
  );

  const missing = [...referencedIds].filter((id) => !owned.has(id));
  if (missing.length === 0) return { errors, errorsByField };

  entries.forEach((entry, idx) => {
    const badHere = (entry.researchAuthors || []).filter((authorId) =>
      missing.includes(String(authorId || "").trim()),
    );
    if (badHere.length === 0) return;

    errorsByField[entryPath(idx, "researchAuthors")] = MSG.AUTHORS_NOT_OWNED;
    errors.push(
      `البحث رقم ${idx + 1}: يوجد مؤلفون غير مضافين في قائمة المؤلفين الخاصة بك (${badHere.length} مؤلف)`,
    );
  });

  return { errors, errorsByField };
};

// ───────── 9) ملفات عناصر الأنشطة (pdf__ / image__) ─────────

// بيحط روابط الملفات المرفوعة جوه الـ body ويرجّع الروابط المستخدمة
const applyItemFiles = (body, uploadedFiles) => {
  const usedUrls = new Set();

  for (const file of uploadedFiles) {
    const match = /^(pdf|image)__(.+)$/.exec(file.fieldname);
    if (!match) continue;
    const [, field, path] = match;

    const segments = splitPath(path);
    if (!ITEM_FILE_ROOTS.has(segments[0])) continue;
    if (segments.some((segment) => UNSAFE_PATH_SEGMENTS.has(segment))) continue;

    const url = fileToUrl(file);
    const current = getByPath(body, path);

    if (current && typeof current === "object") {
      current[field] = url;
      usedUrls.add(url);
      continue;
    }

    if (isIndexSegment(segments[segments.length - 1])) continue;

    setByPath(body, path, { [field]: url });
    usedUrls.add(url);
  }

  return usedUrls;
};

// بيظبّط مستندات Attachment الخاصة بعناصر الأنشطة. بيرجّع الروابط اللي لازم تتمسح من الـ disk.
// isNew: طلب جديد، فمفيش مرفقات قديمة نقرأها.
const syncItemAttachmentDocs = async (application, uploadedFiles, uploadedBy, { isNew = false } = {}) => {
  const data = application.toObject({ flattenMaps: true });
  const refs = collectItemFileRefs(data.scientificActivity, data.internationalPublishing).filter(
    (ref) => ref.itemId,
  );

  const uploadedByUrl = new Map(uploadedFiles.map((file) => [fileToUrl(file), file]));
  const existing = isNew
    ? []
    : await Attachment.find({ applicationId: application._id, journalEntryId: null }).lean();

  const keyOf = (ref) => `${ref.itemType}|${String(ref.itemId)}|${ref.category}`;
  const existingByKey = new Map(existing.map((att) => [keyOf(att), att]));
  const expectedKeys = new Set(refs.map(keyOf));
  const urlsToUnlink = [];
  const operations = [];

  for (const ref of refs) {
    const file = uploadedByUrl.get(ref.url);
    if (!file) continue;

    // لو الملف القديم اتبدّل بملف جديد، القديم لازم يتمسح من الـ disk
    const previous = existingByKey.get(keyOf(ref));
    if (previous && previous.url !== ref.url) urlsToUnlink.push(previous.url);

    operations.push({
      updateOne: {
        filter: {
          applicationId: application._id,
          journalEntryId: null,
          itemType: ref.itemType,
          itemId: ref.itemId,
          category: ref.category,
        },
        update: {
          $set: {
            url: ref.url,
            fileName: file.originalname,
            mimeType: file.mimetype,
            uploadedBy,
            applicationId: application._id,
            journalEntryId: null,
            itemType: ref.itemType,
            itemId: ref.itemId,
            category: ref.category,
          },
        },
        upsert: true,
      },
    });
  }

  for (const att of existing) {
    if (expectedKeys.has(keyOf(att))) continue;
    urlsToUnlink.push(att.url);
    operations.push({ deleteOne: { filter: { _id: att._id } } });
  }

  if (operations.length > 0) await Attachment.bulkWrite(operations);
  return urlsToUnlink;
};

// ───────── 10) مرفقات الأبحاث وخطة التعديل ─────────

const buildAttachmentDocs = (application, filesByEntry, uploadedBy) =>
  application.internationalResearchEvaluation.flatMap((savedEntry, idx) =>
    Array.from(filesByEntry.get(idx) || [], ([category, file]) => ({
      url: fileToUrl(file),
      fileName: file.originalname,
      mimeType: file.mimetype,
      category,
      uploadedBy,
      applicationId: application._id,
      journalEntryId: savedEntry._id,
    })),
  );

// نسخة احتياطية من الطلب والمرفقات قبل التعديل + دالة استرجاع.
// لقطة المرفقات بتتجلب بالتوازي مع باقي الخطوات ومبتعطّلش حد.
const createRestorer = (application) => {
  const appSnapshot = application.toObject();
  const attachmentSnapshot = Attachment.find({ applicationId: application._id })
    .lean()
    .exec()
    .catch((err) => {
      console.error("updateApplication: فشل أخذ نسخة المرفقات", err.message);
      return null;
    });

  return async () => {
    try {
      for (const field of [
        "internationalResearchEvaluation",
        "internationalPublishing",
        "scientificActivity",
      ]) {
        application[field] = appSnapshot[field];
        application.markModified(field);
      }
      application.status = appSnapshot.status;
      application.referenceCode = appSnapshot.referenceCode;
      application.statusReason = appSnapshot.statusReason;
      application.statusHistory = appSnapshot.statusHistory;
      await application.save();
    } catch (err) {
      console.error("updateApplication: فشل استرجاع الطلب", err.message);
    }

    const attachments = await attachmentSnapshot;
    if (!attachments) return;
    try {
      await Attachment.deleteMany({ applicationId: application._id });
      if (attachments.length) await Attachment.insertMany(attachments);
    } catch (err) {
      console.error("updateApplication: فشل استرجاع المرفقات", err.message);
    }
  };
};

/*
 * بيقارن الأبحاث الجديدة بالقديمة ويطلّع خطة:
 *  - بحث معاه _id موجود: يتربط بنظيره القديم
 *  - بحث من غير _id: يتربط بالقديم اللي في نفس الترتيب
 *  - بحث ملوش نظير: جديد (isNew) | بحث قديم ملوش نظير: محذوف (removedEntries)
 *  - filesToDelete: الملفات اللي لازم تتمسح من الـ disk
 */
const prepareEntries = (application, incomingEntries, filesByEntry) => {
  const oldEntries = application.internationalResearchEvaluation;
  const oldById = new Map(oldEntries.map((e) => [String(e._id), e]));
  const claimedIds = new Set();

  const explicitMatches = incomingEntries.map((entry) => {
    const id = entry._id ? String(entry._id) : null;
    if (id && oldById.has(id) && !claimedIds.has(id)) {
      claimedIds.add(id);
      return oldById.get(id);
    }
    return null;
  });

  const entries = incomingEntries.map((entry, idx) => {
    let oldEntry = explicitMatches[idx];

    if (!oldEntry && !entry._id) {
      const positional = oldEntries[idx];
      if (positional && !claimedIds.has(String(positional._id))) {
        oldEntry = positional;
        claimedIds.add(String(positional._id));
      }
    }

    const oldAttachments = oldEntry ? getAttachmentsObj(oldEntry.attachments) : {};
    const finalAttachments = { ...oldAttachments };

    // مفاتيح "remove": بيقبل المفتاح منسّف (بدون نقطة) أو الاسم الخام بالامتداد
    const removedKeys = new Set();
    for (const [rawKey, value] of Object.entries(entry.attachments || {})) {
      if (value !== "remove") continue;
      const key = sanitizeAttachmentKey(rawKey);
      if (key) removedKeys.add(key);
      removedKeys.add(String(rawKey).trim());
    }
    for (const key of removedKeys) delete finalAttachments[key];

    const entryFiles = filesByEntry.get(idx);
    Object.assign(finalAttachments, researchAttachmentsFromFiles(entryFiles));

    const base = oldEntry ? omit(oldEntry.toObject(), ["attachments"]) : {};

    return {
      _id: oldEntry?._id,
      doc: { ...base, ...omit(entry, SERVER_MANAGED_ENTRY_FIELDS) },
      finalAttachments,
      oldAttachments,
      entryFiles,
      isNew: !oldEntry,
    };
  });

  const removedEntries = oldEntries.filter((e) => !claimedIds.has(String(e._id)));

  const filesToDelete = [
    ...removedEntries.flatMap((e) => Object.values(getAttachmentsObj(e.attachments))),
    ...entries.flatMap(({ oldAttachments, finalAttachments }) =>
      Object.entries(oldAttachments)
        .filter(([category, url]) => finalAttachments[category] !== url)
        .map(([, url]) => url),
    ),
  ];

  return { entries, removedEntries, filesToDelete };
};

const toEntryPayload = (entry) => ({
  ...entry.doc,
  ...(entry._id ? { _id: entry._id } : {}),
  attachments: entry.finalAttachments,
});

// بيظبّط مرفقات الأبحاث على الحالة الجديدة: كل العمليات في bulkWrite واحدة
const syncAttachmentDocs = async (application, plan, uploadedBy) => {
  const operations = [];
  const staleFilters = [];

  plan.entries.forEach(({ entryFiles }, idx) => {
    const savedEntry = application.internationalResearchEvaluation[idx];

    for (const [category, file] of entryFiles || []) {
      operations.push({
        updateOne: {
          filter: {
            applicationId: application._id,
            journalEntryId: savedEntry._id,
            category,
          },
          update: {
            $set: {
              url: fileToUrl(file),
              fileName: file.originalname,
              mimeType: file.mimetype,
              uploadedBy,
              applicationId: application._id,
              journalEntryId: savedEntry._id,
              category,
            },
          },
          upsert: true,
        },
      });
    }

    // أي مرفق فئته مبقتش في المرفقات النهائية
    staleFilters.push({
      journalEntryId: savedEntry._id,
      category: { $nin: Object.keys(getAttachmentsObj(savedEntry.attachments)) },
    });
  });

  if (plan.removedEntries.length > 0) {
    staleFilters.push({ journalEntryId: { $in: plan.removedEntries.map((e) => e._id) } });
  }
  if (staleFilters.length > 0) {
    operations.push({
      deleteMany: { filter: { applicationId: application._id, $or: staleFilters } },
    });
  }

  if (operations.length > 0) await Attachment.bulkWrite(operations);
};

// ───────── 11) إنشاء وتعديل وحذف الطلب ─────────

const rollbackApplication = (applicationId) =>
  Promise.allSettled([
    Application.deleteOne({ _id: applicationId }),
    Attachment.deleteMany({ applicationId }),
  ]);

const createApplication = async (req, res, next) => {
  const uploadedFiles = getRequestFiles(req);
  let application = null;
  let persisted = false;

  const stop = (statusCode, message, extra) => {
    discardUploadsLater(uploadedFiles);
    return fail(res, statusCode, message, extra);
  };

  try {
    const { awardId, internationalResearchEvaluation } = req.body;
    const status = req.body.status || STATUS.DRAFT;
    const isPending = status === STATUS.PENDING;
    const applicantId = getRequesterId(req);

    if (!isValidId(awardId)) return stop(400, MSG.INVALID_ID);
    if (![STATUS.DRAFT, STATUS.PENDING].includes(status)) {
      return stop(400, MSG.INVALID_STATUS);
    }

    const filesByEntry = groupResearchFilesByIndex(uploadedFiles);
    const itemUsedUrls = applyItemFiles(req.body, uploadedFiles);

    // لازم نقرأهم بعد applyItemFiles: ممكن الدالة تنشئ العنصر لو كان مش موجود في الـ body
    const { internationalPublishing, scientificActivity } = req.body;

    const entries = (
      Array.isArray(internationalResearchEvaluation) ? internationalResearchEvaluation : []
    ).map((entry, idx) => ({
      ...omit(entry, SERVER_MANAGED_ENTRY_FIELDS),
      attachments: researchAttachmentsFromFiles(filesByEntry.get(idx)),
    }));

    // فحص المؤلفين شغال بالتوازي مع جلب الجائزة (وخطؤه بيطلع عند الـ await تحت)
    const authorsPromise = validateAuthorsBelongTo(entries, applicantId);
    authorsPromise.catch(() => {});

    // عناوين النوع والفئة محتاجينها للرقم المرجعي (التقديم) بس
    const award = await getAward(awardId, { withTitles: isPending });
    if (!award) return stop(404, MSG.AWARD_NOT_FOUND);
    if (award.status !== AWARD_OPEN_STATUS) return stop(400, MSG.AWARD_NOT_OPEN);

    if (isPending) {
      const { errors, errorsByField } = validatePendingApplicationData(entries);
      if (errors.length > 0) return stop(400, MSG.INCOMPLETE_PENDING, { errors, errorsByField });
    }

    const authorsCheck = await authorsPromise;
    if (authorsCheck.errors.length > 0) {
      return stop(400, MSG.INCOMPLETE_PENDING, authorsCheck);
    }

    application = new Application({
      referenceCode: null,
      awardId,
      applicantId,
      status,
      statusHistory: isPending
        ? [{ from: STATUS.DRAFT, to: STATUS.PENDING, changedBy: applicantId }]
        : [],
      internationalPublishing,
      scientificActivity,
      internationalResearchEvaluation: entries,
    });
    await application.save();
    persisted = true;

    // مرفقات الأبحاث ومرفقات العناصر مستقلين عن بعض، فبيتحفظوا بالتوازي
    const attachmentDocs = buildAttachmentDocs(application, filesByEntry, applicantId);
    await settleAll([
      attachmentDocs.length > 0 ? Attachment.insertMany(attachmentDocs) : null,
      uploadedFiles.length > 0
        ? syncItemAttachmentDocs(application, uploadedFiles, applicantId, { isNew: true })
        : null,
    ]);

    // الرقم المرجعي بيتولّد بعد ما كل حاجة تنجح (عشان مفيش أرقام ضايعة)
    if (isPending) await assignReferenceCode(application, award);

    discardUnusedUploads(
      uploadedFiles,
      new Set([...itemUsedUrls, ...entries.flatMap((e) => Object.values(e.attachments))]),
    );
    await saveSuggestedGrades(application);

    if (isPending) {
      const brief = briefOf(application);
      notifyInBackground("createApplication", () => notifyAdminsOfNewApplication(brief, award));
    }

    return sendApplication(res, application, { statusCode: 201, viewer: req.user });
  } catch (err) {
    // أي فشل بعد الحفظ: نمسح الطلب ومرفقاته كأنه محصلش
    if (persisted) await rollbackApplication(application._id);
    discardUploadsLater(uploadedFiles);
    return handleError(err, res, next);
  }
};

const updateApplication = async (req, res, next) => {
  const uploadedFiles = getRequestFiles(req);
  const application = req._existingApplication;

  const stop = (statusCode, message, extra) => {
    discardUploadsLater(uploadedFiles);
    return fail(res, statusCode, message, extra);
  };

  try {
    const { status: requestedStatus, internationalResearchEvaluation: incomingEntries } = req.body;
    const requesterId = getRequesterId(req);
    const privileged = isPrivileged(req.user.role);
    const isOwner = isOwnerOf(application, requesterId);
    const isReviewer = req.user.role === "judge" && isAssignedJudge(application, requesterId);
    const previousStatus = application.status;

    const canEditAnyStatus = privileged || isReviewer;
    const isSubmission = previousStatus === STATUS.DRAFT && requestedStatus === STATUS.PENDING;

    // --- الصلاحيات ---
    if (!isOwner && !privileged && !isReviewer) return stop(403, MSG.FORBIDDEN_EDIT);

    // المسودة والتقديم لصاحب الطلب فقط
    if (previousStatus === STATUS.DRAFT && !isOwner) return stop(403, MSG.FORBIDDEN_EDIT);

    if (!canEditAnyStatus && !isEditableStatus(previousStatus)) {
      return stop(403, MSG.CANNOT_EDIT_AFTER_REVIEW);
    }

    // --- الحالة ---
    if (requestedStatus === STATUS.DRAFT && previousStatus !== STATUS.DRAFT) {
      return stop(400, MSG.CANNOT_REVERT_DRAFT);
    }
    if (requestedStatus && requestedStatus !== previousStatus && !isSubmission) {
      return stop(400, MSG.CANNOT_CHANGE_STATUS_HERE);
    }

    let award = null;
    if (isSubmission) {
      award = await getAward(application.awardId, { withTitles: true });
      if (!award) return stop(404, MSG.AWARD_NOT_FOUND);
      if (award.status !== AWARD_OPEN_STATUS) return stop(400, MSG.AWARD_NOT_OPEN);
    }

    // --- خطة التعديل ---
    const filesByEntry = groupResearchFilesByIndex(uploadedFiles);
    const itemUsedUrls = applyItemFiles(req.body, uploadedFiles);
    const hasEntries = Array.isArray(incomingEntries);
    const touchesItems =
      req.body.internationalPublishing !== undefined || req.body.scientificActivity !== undefined;

    const restore = hasEntries || touchesItems ? createRestorer(application) : null;
    const plan = hasEntries ? prepareEntries(application, incomingEntries, filesByEntry) : null;

    // --- تطبيق التعديلات في الذاكرة ---
    if (plan) application.internationalResearchEvaluation = plan.entries.map(toEntryPayload);

    for (const field of ["internationalPublishing", "scientificActivity"]) {
      if (req.body[field] === undefined) continue;
      mergeItemFiles(application[field]?.toObject?.() ?? application[field], req.body[field]);
      application[field] = req.body[field];
    }

    if (requestedStatus) application.status = requestedStatus;
    if (isSubmission) {
      application.statusHistory.push({
        from: STATUS.DRAFT,
        to: STATUS.PENDING,
        changedBy: requesterId,
      });
    }

    // --- فحوصات البيانات (المؤلفين بتتفحص لو الأبحاث اتغيّرت أو الطلب بيتقدّم) ---
    if (hasEntries || isSubmission) {
      const authorsCheck = await validateAuthorsBelongTo(
        application.internationalResearchEvaluation,
        application.applicantId,
      );
      if (authorsCheck.errors.length > 0) {
        return stop(400, MSG.INCOMPLETE_PENDING, authorsCheck);
      }
    }

    if (application.status === STATUS.PENDING) {
      const { errors, errorsByField } = validatePendingApplicationData(
        application.internationalResearchEvaluation,
      );
      if (errors.length > 0) return stop(400, MSG.INCOMPLETE_PENDING, { errors, errorsByField });
    }

    await application.save();

    // --- المرفقات والرقم المرجعي (ولو فشلت نرجّع النسخة الاحتياطية) ---
    let itemUrlsToUnlink = [];
    try {
      const researchSync = plan ? syncAttachmentDocs(application, plan, requesterId) : null;
      const itemSync =
        touchesItems || uploadedFiles.length > 0
          ? syncItemAttachmentDocs(application, uploadedFiles, requesterId)
          : null;
      const [, itemUrls] = await settleAll([researchSync, itemSync]);
      itemUrlsToUnlink = itemUrls || [];

      if (application.status === STATUS.PENDING && !application.referenceCode) {
        award ??= await getAward(application.awardId, { withTitles: true });
        await assignReferenceCode(application, award);
      }
    } catch (attachErr) {
      if (restore) await restore();
      throw attachErr;
    }

    unlinkFilesLater([...(plan?.filesToDelete || []), ...itemUrlsToUnlink]);
    discardUnusedUploads(
      uploadedFiles,
      new Set([
        ...itemUsedUrls,
        ...(plan ? plan.entries.flatMap((e) => Object.values(e.finalAttachments)) : []),
      ]),
    );
    await saveSuggestedGrades(application);

    // --- إشعار الأدمن (لو المالك قدّم أو أضاف أبحاث بعد التقديم) ---
    const wasDraft = previousStatus === STATUS.DRAFT;
    const addedEntries = plan ? plan.entries.filter((e) => e.isNew).length : 0;
    const justSubmitted = wasDraft && application.status === STATUS.PENDING;

    if (isOwner && (justSubmitted || (!wasDraft && addedEntries > 0))) {
      const brief = briefOf(application);
      notifyInBackground("updateApplication", async () => {
        const info = award ?? (await getAward(brief.awardId));
        if (justSubmitted) {
          await notifyAdminsOfNewApplication(brief, info);
        } else {
          await notifyAdminsOfAddedEntries(brief, info, addedEntries);
        }
      });
    }

    return sendApplication(res, application, { viewer: req.user });
  } catch (err) {
    discardUploadsLater(uploadedFiles);
    return handleError(err, res, next);
  }
};

const deleteApplication = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    const isOwner = isOwnerOf(application, getRequesterId(req));
    const privileged = isPrivileged(req.user.role);
    if (!isOwner && !privileged) return fail(res, 403, MSG.FORBIDDEN_DELETE);
    if (isOwner && !privileged && application.status !== STATUS.DRAFT) {
      return fail(res, 403, MSG.FORBIDDEN_DELETE_SUBMITTED);
    }

    const attachments = await Attachment.find({ applicationId: application._id }).lean();

    const urlsToDelete = new Set(
      [
        ...attachments.map((att) => att.url),
        ...application.internationalResearchEvaluation.flatMap((entry) =>
          Object.values(getAttachmentsObj(entry.attachments)),
        ),
        ...collectEmbeddedFileUrls(application.toObject({ flattenMaps: true })),
      ].filter(Boolean),
    );

    await application.deleteOne();

    // التنظيف بعد الحذف في الخلفية
    runInBackground("deleteApplication: فشل تنظيف المرفقات", () =>
      Attachment.deleteMany({ applicationId: application._id }),
    );
    runInBackground("deleteApplication: فشل تنظيف الدرجات", () =>
      Grades.deleteMany({ application: application._id }),
    );
    unlinkFilesLater([...urlsToDelete]);

    return ok(res, undefined, 200, { message: "تم حذف الطلب وكل الملفات المرتبطة به" });
  } catch (err) {
    return handleError(err, res, next);
  }
};

const deleteResearchEntry = async (req, res, next) => {
  try {
    if (!isValidId(req.params.research_id)) return fail(res, 400, MSG.INVALID_ID);

    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    const privileged = isPrivileged(req.user.role);
    const isOwner = isOwnerOf(application, getRequesterId(req));
    if (!isOwner && !privileged) return fail(res, 403, MSG.FORBIDDEN_DELETE_ENTRY);

    const entry = application.internationalResearchEvaluation.id(req.params.research_id);
    if (!entry) return fail(res, 404, MSG.ENTRY_NOT_FOUND);

    if (!privileged && !isEditableStatus(application.status)) {
      return fail(res, 403, MSG.CANNOT_DELETE_ENTRY_AFTER_REVIEW);
    }

    if (
      application.status !== STATUS.DRAFT &&
      application.internationalResearchEvaluation.length <= 1
    ) {
      return fail(res, 400, MSG.CANNOT_DELETE_LAST_ENTRY);
    }

    const entryId = entry._id;
    const urlsToDelete = Object.values(getAttachmentsObj(entry.attachments));

    application.internationalResearchEvaluation.pull(entryId);
    await application.save();
    await saveSuggestedGrades(application);

    runInBackground("deleteResearchEntry: فشل تنظيف المرفقات", () =>
      Attachment.deleteMany({ applicationId: application._id, journalEntryId: entryId }),
    );
    unlinkFilesLater(urlsToDelete);

    return sendApplication(res, application, {
      message: "تم حذف البحث بنجاح",
      viewer: req.user,
    });
  } catch (err) {
    return handleError(err, res, next);
  }
};

// ───────── 12) عرض الطلبات ─────────

const getApplication = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return fail(res, 400, MSG.INVALID_ID);

    // الطلب والمرفقات بالتوازي
    const [application, attachmentDocs] = await Promise.all([
      Application.findById(id)
        .populate("awardId")
        .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS))
        .populate(judgePopulate(JUDGE_PROFILE_FIELDS))
        .populate(researchAuthorsPopulate()),
      getAttachmentDocs([id]),
    ]);

    if (!application) return fail(res, 404, MSG.APPLICATION_NOT_FOUND);
    if (!canViewApplication(application, req.user)) return fail(res, 403, MSG.FORBIDDEN_VIEW);

    return ok(res, await toApiApplication(application, attachmentDocs, req.user));
  } catch (err) {
    return handleError(err, res, next);
  }
};

const getAllApplications = async (req, res, next) => {
  try {
    const applications = await listApplications(
      { status: { $ne: STATUS.DRAFT } },
      { withJudges: true },
    );
    return ok(res, await toApiApplications(applications, req.user));
  } catch (err) {
    return next(err);
  }
};

const getJudgeApplications = async (req, res, next) => {
  try {
    const applications = await listApplications({
      judgmentIds: getRequesterId(req),
      status: { $ne: STATUS.DRAFT },
    });
    return ok(res, await toApiApplications(applications, req.user));
  } catch (err) {
    return next(err);
  }
};

// صاحب الحساب يشوف كل حاجة، والإدارة من غير المسودات
const getApplicationByUserId = async (req, res, next) => {
  try {
    const requesterId = getRequesterId(req);
    const targetUserId = req.params.userId || requesterId;

    if (!isValidId(targetUserId)) return fail(res, 400, MSG.INVALID_ID);

    const isOwner = targetUserId === requesterId;
    if (!isOwner && !isPrivileged(req.user.role)) {
      return fail(res, 403, MSG.FORBIDDEN_VIEW_USER);
    }

    const filter = { applicantId: targetUserId };
    if (!isOwner) filter.status = { $ne: STATUS.DRAFT };

    const applications = await listApplications(filter);
    return ok(res, await toApiApplications(applications, req.user));
  } catch (err) {
    return next(err);
  }
};

// ───────── 13) المراجعة: المحكّمين وحالة الطلب ─────────

const assignJudgers = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    if (application.status === STATUS.DRAFT) return fail(res, 400, MSG.CANNOT_ASSIGN_ON_DRAFT);

    const { judgeIds } = req.body;
    if (!Array.isArray(judgeIds)) return fail(res, 400, MSG.INVALID_JUDGES_LIST);

    const uniqueJudgeIds = [...new Set(judgeIds.map(String))];
    if (!uniqueJudgeIds.every(isValidId)) return fail(res, 400, MSG.INVALID_ID);
    if (uniqueJudgeIds.includes(String(application.applicantId))) {
      return fail(res, 400, MSG.CANNOT_ASSIGN_APPLICANT);
    }

    // التجاوز عن حد الـ 3 مسموح فقط لو فيه تقييم محكّم اتعمل له "استبدال".
    // فحص الاستبدال وفحص المحكّمين مستقلين، فبيشتغلوا مع بعض.
    const exceedsMax = uniqueJudgeIds.length > MAX_GENERAL_JUDGES;
    const [hasReplacement, judges] = await Promise.all([
      exceedsMax
        ? Evaluation.exists({
            application: application._id,
            statusOfJudgment: REPLACED_JUDGMENT_STATUS,
          })
        : true,
      uniqueJudgeIds.length > 0
        ? User.find({ _id: { $in: uniqueJudgeIds }, role: "judge", isActive: true })
            .select("_id")
            .lean()
        : [],
    ]);

    if (exceedsMax && !hasReplacement) {
      return fail(res, 400, MSG.EXCEED_MAX_JUDGES_WITHOUT_REPLACEMENT);
    }
    if (judges.length !== uniqueJudgeIds.length) return fail(res, 400, MSG.INVALID_JUDGES);

    const previousJudges = new Set(application.judgmentIds.map(String));
    const newlyAssigned = uniqueJudgeIds.filter((id) => !previousJudges.has(id));

    application.judgmentIds = uniqueJudgeIds;
    await application.save();

    if (newlyAssigned.length > 0) {
      const brief = briefOf(application);
      notifyInBackground("assignJudgers", async () => {
        const award = await getAward(brief.awardId);
        await sendNotificationToUsers({
          userIds: newlyAssigned,
          title: "تم تعيينك محكمًا",
          message: `تم تعيينك محكمًا على طلب في جائزة "${award?.title || ""}"`,
          notificationType: "JUDGES_ASSIGNED",
          category: refId(award?.category),
          type: refId(award?.type),
          awardId: brief.awardId,
          link: `admin/applications/${brief._id}?mode=view`,
        });
      });
    }

    return sendApplication(res, application, { viewer: req.user });
  } catch (err) {
    return handleError(err, res, next);
  }
};

const updateApplicationStatus = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    const previousStatus = application.status;
    const newStatus = req.body.status;

    if (!SUPERIORITY_STATUS_VALUES.includes(newStatus)) return fail(res, 400, MSG.INVALID_STATUS);
    if (newStatus === STATUS.DRAFT) return fail(res, 400, MSG.CANNOT_SET_DRAFT);
    if (previousStatus === STATUS.DRAFT) return fail(res, 400, MSG.CANNOT_CHANGE_UNSUBMITTED);
    if (previousStatus === newStatus) {
      return fail(res, 400, `الطلب بالفعل في حالة "${statusLabel(newStatus)}"`);
    }

    application.status = newStatus;
    application.statusReason = hasText(req.body.reason) ? String(req.body.reason).trim() : null;
    application.statusHistory.push({
      from: previousStatus,
      to: newStatus,
      changedBy: getRequesterId(req),
    });
    await application.save();

    const brief = briefOf(application);
    notifyInBackground("updateApplicationStatus", async () => {
      const award = await getAward(brief.awardId);
      await notifyApplicantOfStatusChange(brief, award, newStatus);
    });

    return sendApplication(res, application, { viewer: req.user });
  } catch (err) {
    return handleError(err, res, next);
  }
};

module.exports = {
  createApplication,
  updateApplication,
  deleteResearchEntry,
  deleteApplication,
  getApplication,
  getAllApplications,
  getJudgeApplications,
  getApplicationByUserId,
  assignJudgers,
  updateApplicationStatus,
};