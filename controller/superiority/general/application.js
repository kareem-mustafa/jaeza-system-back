const mongoose = require("mongoose");
const Application = require("../../../models/superiority/general/application");
const Grades = require("../../../models/superiority/general/grades");
const Attachment = require("../../../models/global/Attachment");
const Award = require("../../../models/global/Award");
const User = require("../../../models/global/User");
const Author = require("../../../models/global/Author");
const { sendNotificationToUser } = require("../../global/notifications");
const {
  getRequestFiles,
  fileToUrl,
  safeUnlinkByUrl,
  deleteMulterFiles,
} = require("../../../utils/files");
const {
  groupResearchFilesByIndex,
  researchAttachmentsFromFiles,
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
  AWARD_OPEN_STATUS,
  AWARD_GRIEVANCE_STATUS,
  statusLabel,
  isEditableStatus,
  isGrievance,
} = require("../../../utils/applicationStatus");
const {
  ENTRY_STATUS,
  ENTRY_STATUS_LABELS,
  getEffectiveStatus,
  getEffectiveRejectionReason,
  hasAnyRejectedEntry,
} = require("../../../utils/effectiveStatus");
const { isInvalidPageRange } = require("../../../validators/superiority/generalApplicationValidators");
const { upsertSuggestedGrades } = require("../../../utils/superiority/general/generalSectorGrades");
const Counter = require("../../../models/global/Counter");

const PRIVILEGED_ROLES = ["admin", "supervisor"];

// حقول البحث اللي السيرفر وحده يتحكم فيها (بتتشال لو جاية من الفرونت)
const SERVER_MANAGED_ENTRY_FIELDS = [
  "_id",
  "status",
  "statusAfterGrievance",
  "rejectionReason",
  "rejectionReasonAfterGrievance",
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

// الجذور المسموح تتحط عليها ملفات (pdf/image) المدمجة، وأسماء مرفوضة (حماية من prototype pollution)
const ITEM_FILE_ROOTS = new Set(["scientificActivity", "internationalPublishing"]);
const UNSAFE_PATH_SEGMENTS = new Set(["__proto__", "constructor", "prototype"]);

const MSG = {
  INVALID_ID: "صيغة الـ ID غير صحيحة",
  INVALID_DATA: "بيانات غير صالحة",
  INVALID_STATUS: "حالة الطلب غير صحيحة",
  INVALID_ENTRY_STATUS: "حالة البحث غير صحيحة",
  INVALID_PAGE_RANGE:
    "رقم الصفحة الابتدائية يجب أن يكون أصغر من أو يساوي رقم الصفحة النهائية",
  INVALID_JUDGES_LIST: "يجب إرسال قائمة المحكّمين (ويمكن أن تكون فارغة)",
  INVALID_JUDGES: "بعض المحكّمين غير موجودين أو غير مفعّلين",

  APPLICATION_NOT_FOUND: "الطلب غير موجود",
  ENTRY_NOT_FOUND: "البحث غير موجود",
  AWARD_NOT_FOUND: "الجائزة غير موجودة",
  AWARD_NOT_OPEN:
    "لا يمكن التقديم على هذه الجائزة إلا عندما تكون الحالة متاح للتقديم",

  FORBIDDEN_VIEW: "غير مسموح لك بعرض هذا الطلب",
  FORBIDDEN_VIEW_USER: "غير مسموح لك بعرض طلبات هذا المستخدم",
  FORBIDDEN_EDIT: "غير مسموح لك بتعديل هذا الطلب",
  FORBIDDEN_DELETE: "غير مسموح لك بحذف هذا الطلب",
  FORBIDDEN_DELETE_SUBMITTED: "لا يمكن حذف طلب تم تقديمه",
  FORBIDDEN_DELETE_ENTRY: "غير مسموح لك بحذف هذا البحث",
  NOT_ASSIGNED_JUDGE: "غير مسموح لك، لست من المحكمين المعينين على هذا الطلب",
  NOT_APPLICATION_OWNER: "هذا الطلب ليس لك",

  INCOMPLETE_PENDING: "بيانات الطلب ناقصة للتحويل إلى معلق",
  AUTHORS_NOT_OWNED:
    "مؤلف أو أكثر غير موجودين في قائمة المؤلفين الخاصة بصاحب الطلب",

  CANNOT_REVERT_DRAFT: "لا يمكن إرجاع الطلب لحالة مسودة بعد أن أصبح معلقًا",
  CANNOT_SET_DRAFT: "لا يمكن إرجاع الطلب إلى حالة مسودة",
  CANNOT_CHANGE_STATUS_HERE: "لا يمكن تغيير حالة الطلب من هذا المسار",
  CANNOT_CHANGE_UNSUBMITTED: "لا يمكن تغيير حالة طلب لم يتم تقديمه بعد",
  CANNOT_CHANGE_ENTRY_ON_DRAFT: "لا يمكن تغيير حالة بحث في طلب مسودة",
  CANNOT_ASSIGN_ON_DRAFT: "لا يمكن تعيين محكمين على طلب مسودة",
  CANNOT_PENDING_AFTER_GRIEVANCE:
    "لا يمكن إرجاع نتيجة بحث إلى معلّق بعد التظلم، اختر مقبول أو مرفوض",
  CANNOT_ASSIGN_APPLICANT: "لا يمكن تعيين المتقدم محكمًا على بحثه الخاص",
  CANNOT_EDIT_AFTER_REVIEW: "لا يمكن تعديل الطلب بعد بدء مراجعته",

  CANNOT_DELETE_DECIDED_ENTRY: "لا يمكن حذف بحث تم البت فيه",
  CANNOT_DELETE_LAST_ENTRY: "لا يمكن حذف آخر بحث في طلب مقدَّم",
  CANNOT_DELETE_ENTRY_AFTER_REVIEW: "لا يمكن حذف بحث بعد بدء مراجعة الطلب",
  CANNOT_DELETE_DURING_GRIEVANCE:
    "لا يمكن حذف أي بحث أثناء وجود تظلم على الطلب — يمكنك تعديل البيانات فقط",
  CANNOT_DELETE_APPLICATION_DURING_GRIEVANCE:
    "لا يمكن حذف طلب أثناء وجود تظلم عليه",

  GRIEVANCE_PERIOD_NOT_OPEN:
    "لا يمكن تقديم تظلم إلا في فترة تظلم الجائزة المفتوحة",
  GRIEVANCE_ALREADY_SUBMITTED: "لقد قمت بتقديم تظلم على هذا الطلب من قبل",
  GRIEVANCE_ON_DRAFT: "لا يمكن تقديم تظلم على طلب لم يتم تقديمه",
  GRIEVANCE_REQUIRES_REJECTED_ENTRY:
    "لا يمكن تقديم تظلم إلا إذا كان هناك بحث مرفوض في الطلب",
  GRIEVANCE_SET_BY_STAFF: "تم تحويل الطلب إلى حالة تظلم بواسطة الإدارة",
};

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);
const getRequesterId = (req) => String(req.user._id || req.user.id);
const isPrivileged = (role) => PRIVILEGED_ROLES.includes(role);
const hasText = (value) => Boolean(value && String(value).trim());
// قيمة موجودة فعلًا: النص غير الفاضي، أو boolean (حتى false)، أو رقم (حتى 0)
const isFilled = (value) =>
  typeof value === "boolean" || typeof value === "number" || hasText(value);
const refId = (ref) => (ref && typeof ref === "object" && ref._id ? ref._id : ref);

const omit = (obj, keys) =>
  Object.fromEntries(
    Object.entries(obj || {}).filter(([key]) => !keys.includes(key)),
  );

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

const ok = (res, data, statusCode = 200, extra = {}) =>
  res.status(statusCode).json({ success: true, ...extra, data });

const fail = (res, statusCode, message, extra = {}) =>
  res.status(statusCode).json({ success: false, message, ...extra });

const entryPath = (idx, ...rest) =>
  ["internationalResearchEvaluation", String(idx), ...rest].join(".");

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
    return fail(res, 400, MSG.INVALID_ID, {
      errors: [MSG.INVALID_ID],
      errorsByField: {},
    });
  }
  return next(err);
};

const isOwnerOf = (application, userId) =>
  String(application.applicantId?._id || application.applicantId) === userId;

const isAssignedJudge = (application, userId) =>
  (application.judgmentIds || []).some(
    (judge) => String(judge?._id || judge) === userId,
  );

const canViewApplication = (application, user) => {
  const userId = String(user._id || user.id);
  if (isOwnerOf(application, userId)) return true;
  if (application.status === STATUS.DRAFT) return false;
  if (isPrivileged(user.role)) return true;
  if (user.role === "judge") return isAssignedJudge(application, userId);
  return false;
};

/*
 * المحكّم مينفعش يعرف باقي المحكمين المعيّنين معاه ولا تقييماتهم،
 * ولا المتوسط النهائي (اللي بيتحسب منهم). فبنشيل بياناتهم من الرد،
 * مع الإبقاء على المحكّم الحالي نفسه بس عشان يعرف إنه معيّن.
 */
const hidePeerJudgesForJudge = (data, user) => {
  if (!data || !user || user.role !== "judge") return data;
  const myId = String(user._id || user.id);
  const isMe = (judge) => String(judge?._id || judge) === myId;

  if (Array.isArray(data.judgmentIds)) {
    data.judgmentIds = data.judgmentIds.filter(isMe);
  }
  if (Array.isArray(data.judgmentsBy)) {
    data.judgmentsBy = data.judgmentsBy.filter(isMe);
  }
  delete data.finalAvgScore;
  return data;
};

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

// بيانات الجائزة للإشعارات
const getAwardInfo = (awardId) =>
  Award.findById(awardId).select("title category type");

// نفس الحاجة + عنوان النوع والفئة (للف رقم المرجعي)
const getAwardWithTitles = (awardId) =>
  Award.findById(awardId)
    .select("status title category type")
    .populate("type", "title")
    .populate("category", "title");

const referenceArgs = (award) => ({
  prizeTitle: award?.type?.title,
  categoryTitle: award?.category?.title,
});

// الرقم المرجعي: بادئة لكل جائزة/فئة + عدّاد ذرّي منفصل لكل فئة.
// مثال: تفوق + علوم تطبيقية = SGA، تفوق + علوم إنسانية = SHA.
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

// عدّاد ذرّي لكل جائزة/فئة؛ بيرجّع كود زي SGA-0001
const nextReferenceCode = async ({ prizeTitle, categoryTitle }) => {
  const prefix = buildReferencePrefix(prizeTitle, categoryTitle);
  const counterKey =
    [prizeTitle, categoryTitle].filter(Boolean).join(" - ") || prefix;
  const counter = await Counter.findByIdAndUpdate(
    counterKey,
    { $inc: { seq: 1 } },
    { returnDocument: "after", upsert: true },
  );
  return `${prefix}-${String(counter.seq).padStart(4, "0")}`;
};

const getAttachmentsObj = (attachments) =>
  attachments && typeof attachments === "object" && !Array.isArray(attachments)
    ? attachments instanceof Map
      ? Object.fromEntries(attachments)
      : { ...attachments }
    : {};

const unlinkFiles = async (urls) => {
  await Promise.allSettled(urls.map((url) => safeUnlinkByUrl(url)));
};

const discardUnusedUploads = async (uploadedFiles, usedUrls) => {
  try {
    const unused = uploadedFiles.filter((f) => !usedUrls.has(fileToUrl(f)));
    if (unused.length > 0) await deleteMulterFiles(unused);
  } catch (err) {
    console.error("فشل حذف الملفات غير المستخدمة:", err.message);
  }
};

const getAttachmentDocs = (applicationIds) =>
  Attachment.find({ applicationId: { $in: applicationIds } }).lean();

/*
 * قائمة مرفقات الطلب الموحّدة: ملفات الأبحاث (kind: research) + ملفات عناصر
 * الأنشطة المدمجة صور/PDF (kind: item). كل ملف فيه isImage لسهولة الفلترة.
 */
const buildAttachmentsList = (application, attachmentDocs) => {
  const entries = application.internationalResearchEvaluation || [];
  const entryIndexById = new Map(
    entries.map((entry, idx) => [String(entry._id), idx]),
  );
  const entryTitleById = new Map(
    entries.map((entry) => [String(entry._id), entry.researchTitle || null]),
  );

  return attachmentDocs.map((att) => {
    const isResearch = Boolean(att.journalEntryId);
    const isImage = String(att.mimeType || "").startsWith("image/");
    const base = {
      _id: att._id,
      kind: isResearch ? "research" : "item",
      category: att.category,
      url: att.url,
      originalName: att.fileName,
      mimeType: att.mimeType,
      isImage,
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

const toApiApplication = async (application, attachmentDocs, viewer) => {
  if (!application.populated("applicantId")) {
    await application.populate(applicantPopulate(APPLICANT_PROFILE_FIELDS));
  }

  if (!application.populated(RESEARCH_AUTHORS_PATH)) {
    try {
      await application.populate(researchAuthorsPopulate());
    } catch (err) {
      warnOnce(
        `populate researchAuthors: ${err.message}`,
        `populateLegacyResearchAuthors:${application._id}`,
      );
    }
  }

  const docs = attachmentDocs ?? (await getAttachmentDocs([application._id]));
  const data = application.toObject({ flattenMaps: true });

  for (const entry of data.internationalResearchEvaluation || []) {
    entry.attachments = getAttachmentsObj(entry.attachments);
    entry.effectiveStatus = getEffectiveStatus(entry);
    entry.effectiveRejectionReason = getEffectiveRejectionReason(entry);
  }
  data.effectiveStatus = getEffectiveStatus(data);
  data.attachments = buildAttachmentsList(application, docs);
  return hidePeerJudgesForJudge(data, viewer);
};

const toApiApplications = async (applications, viewer) => {
  if (applications.length === 0) return [];

  const docs = await getAttachmentDocs(applications.map((app) => app._id));
  const docsByApplication = new Map();
  for (const doc of docs) {
    const key = String(doc.applicationId);
    if (!docsByApplication.has(key)) docsByApplication.set(key, []);
    docsByApplication.get(key).push(doc);
  }

  return Promise.all(
    applications.map((app) =>
      toApiApplication(app, docsByApplication.get(String(app._id)) || [], viewer),
    ),
  );
};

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
    data = hidePeerJudgesForJudge(
      application.toObject({ flattenMaps: true }),
      viewer,
    );
  }
  return ok(res, data, statusCode, message ? { message } : {});
};

const safeNotify = async (label, fn) => {
  try {
    await fn();
  } catch (err) {
    console.error(`${label}: فشل إرسال الإشعارات`, err.message);
  }
};

const getApplicantName = async (applicantId) => {
  const applicant = await User.findById(applicantId).select("fullName");
  return applicant?.fullName || "مستخدم";
};

// حفظ الدرجات المقترحة — فشلها مبيأثرش على الطلب (بيانات مشتقّة)
const saveSuggestedGrades = async (application) => {
  try {
    await upsertSuggestedGrades(application);
  } catch (err) {
    console.error("saveSuggestedGrades failed:", err.message);
  }
};

const notifyAdmins = async (payload) => {
  const admins = await User.find({ role: "admin", isActive: true }).select(
    "_id",
  );
  await Promise.allSettled(
    admins.map((admin) =>
      sendNotificationToUser({ ...payload, userId: admin._id }),
    ),
  );
};

const notifyAdminsOfNewApplication = async (application, award) => {
  const applicantName = await getApplicantName(application.applicantId);
  await notifyAdmins({
    title: "طلب تقديم جديد",
    message: `قام ${applicantName} بتقديم طلب جديد على جائزة "${award?.title || ""}"`,
    notificationType: "NEW_APPLICATION",
    category: refId(award?.category),
    type: refId(award?.type),
    awardId: application.awardId,
    link: `admin/applications/${application._id}?mode=view`,
  });
};

const notifyAdminsOfAddedEntries = async (application, award, count) => {
  const applicantName = await getApplicantName(application.applicantId);
  const label = count === 1 ? "بحث جديد" : `${count} أبحاث جديدة`;
  await notifyAdmins({
    title: "بحث جديد على طلب سابق",
    message: `قام ${applicantName} بإضافة ${label} على طلبه المُقدَّم على جائزة "${award?.title || ""}"`,
    notificationType: "APPLICATION_ENTRY_ADDED",
    category: refId(award?.category),
    type: refId(award?.type),
    awardId: application.awardId,
    link: `admin/applications/${application._id}?mode=view`,
  });
};

const notifyApplicantOfStatusChange = async (application, award, newStatus) => {
  const reasonSuffix = application.statusReason
    ? ` — السبب: ${application.statusReason}`
    : "";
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

const notifyApplicantOfEntryStatus = async ({
  application,
  award,
  entry,
  newStatus,
  isGrievanceResult,
}) => {
  const entryTitle = entry.researchTitle || entry.journalTitle || "أحد الأبحاث";
  const awardTitle = award?.title || "";
  const statusText = ENTRY_STATUS_LABELS[newStatus] || newStatus;

  await sendNotificationToUser({
    userId: application.applicantId,
    title: isGrievanceResult ? "تحديث نتيجة تظلم" : "تحديث حالة بحث",
    message: isGrievanceResult
      ? `تم تحديث نتيجة "${entryTitle}" ضمن تظلمك على طلب الجائزة "${awardTitle}" إلى "${statusText}"`
      : `تم تغيير حالة "${entryTitle}" ضمن طلبك على جائزة "${awardTitle}" إلى "${statusText}"`,
    notificationType: "JOURNAL_ENTRY_STATUS_CHANGED",
    category: refId(award?.category),
    type: refId(award?.type),
    awardId: application.awardId,
    link: `applicant/superiority/general/${application._id}/edit`,
  });
};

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
    if (entry.scopusClassification?.active) {
      requireAt(
        entryPath(idx, "scopusClassification", "scopusQuartile"),
        "تصنيف Scopus",
        hasText(entry.scopusClassification.scopusQuartile),
      );
    }

    if (missing.length > 0) {
      errors.push(
        `البحث رقم ${idx + 1}: الحقول التالية ناقصة — ${missing.join("، ")}`,
      );
    }
  });

  return { errors, errorsByField };
};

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
      await Author.find({
        _id: { $in: [...referencedIds] },
        owner: applicantId,
      })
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

const applyItemFiles = (body, uploadedFiles) => {
  const usedUrls = new Set();

  for (const file of uploadedFiles) {
    const match = /^(pdf|image)__(.+)$/.exec(file.fieldname);
    if (!match) continue;
    const [, field, path] = match;

    // أمان: الجذر لازم يكون من المسموح، ومفيش مقاطع خطرة (__proto__ ...)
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

    const created = {};
    created[field] = url;
    setByPath(body, path, created);
    usedUrls.add(url);
  }

  return usedUrls;
};

const syncItemAttachmentDocs = async (application, uploadedFiles, uploadedBy) => {
  const data = application.toObject({ flattenMaps: true });
  const refs = collectItemFileRefs(
    data.scientificActivity,
    data.internationalPublishing,
  ).filter((ref) => ref.itemId);

  const uploadedByUrl = new Map(
    uploadedFiles.map((file) => [fileToUrl(file), file]),
  );
  const existing = await Attachment.find({
    applicationId: application._id,
    journalEntryId: null,
  }).lean();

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

const createRestorer = async (application) => {
  const appSnapshot = application.toObject();
  const attachmentSnapshot = await Attachment.find({
    applicationId: application._id,
  }).lean();

  return async () => {
    try {
      application.internationalResearchEvaluation =
        appSnapshot.internationalResearchEvaluation;
      application.markModified("internationalResearchEvaluation");
      application.internationalPublishing = appSnapshot.internationalPublishing;
      application.markModified("internationalPublishing");
      application.scientificActivity = appSnapshot.scientificActivity;
      application.markModified("scientificActivity");
      application.status = appSnapshot.status;
      application.referenceCode = appSnapshot.referenceCode;
      application.statusReason = appSnapshot.statusReason;
      application.statusHistory = appSnapshot.statusHistory;
      await application.save();
    } catch (err) {
      console.error("updateApplication: فشل استرجاع الطلب", err.message);
    }
    try {
      await Attachment.deleteMany({ applicationId: application._id });
      if (attachmentSnapshot.length) {
        await Attachment.insertMany(attachmentSnapshot);
      }
    } catch (err) {
      console.error("updateApplication: فشل استرجاع المرفقات", err.message);
    }
  };
};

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

    const oldAttachments = oldEntry
      ? getAttachmentsObj(oldEntry.attachments)
      : {};
    const finalAttachments = { ...oldAttachments };

    for (const [category, value] of Object.entries(entry.attachments || {})) {
      if (value === "remove") delete finalAttachments[category];
    }

    const entryFiles = filesByEntry.get(idx);
    Object.assign(finalAttachments, researchAttachmentsFromFiles(entryFiles));

    const base = oldEntry
      ? omit(oldEntry.toObject(), ["attachments", "status"])
      : {};

    return {
      _id: oldEntry?._id,
      status: oldEntry ? oldEntry.status : ENTRY_STATUS.PENDING,
      doc: { ...base, ...omit(entry, SERVER_MANAGED_ENTRY_FIELDS) },
      finalAttachments,
      oldAttachments,
      entryFiles,
      isNew: !oldEntry,
    };
  });

  const removedEntries = oldEntries.filter(
    (e) => !claimedIds.has(String(e._id)),
  );

  const filesToDelete = [
    ...removedEntries.flatMap((e) =>
      Object.values(getAttachmentsObj(e.attachments)),
    ),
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
  status: entry.status,
  attachments: entry.finalAttachments,
});

const syncAttachmentDocs = async (application, plan, uploadedBy) => {
  const operations = [];

  plan.entries.forEach(({ entryFiles }, idx) => {
    const savedEntry = application.internationalResearchEvaluation[idx];

    if (entryFiles) {
      for (const [category, file] of entryFiles) {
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
    }

    operations.push({
      deleteMany: {
        filter: {
          applicationId: application._id,
          journalEntryId: savedEntry._id,
          category: {
            $nin: Object.keys(getAttachmentsObj(savedEntry.attachments)),
          },
        },
      },
    });
  });

  if (plan.removedEntries.length > 0) {
    operations.push({
      deleteMany: {
        filter: {
          applicationId: application._id,
          journalEntryId: { $in: plan.removedEntries.map((e) => e._id) },
        },
      },
    });
  }

  if (operations.length > 0) await Attachment.bulkWrite(operations);
};

const createApplication = async (req, res, next) => {
  const uploadedFiles = getRequestFiles(req);
  let application = null;
  let persisted = false;

  const stop = async (statusCode, message, extra) => {
    await deleteMulterFiles(uploadedFiles);
    return fail(res, statusCode, message, extra);
  };

  try {
    const { awardId, internationalResearchEvaluation } = req.body;
    const status = req.body.status || STATUS.DRAFT;
    const applicantId = getRequesterId(req);

    if (!isValidId(awardId)) return stop(400, MSG.INVALID_ID);
    if (![STATUS.DRAFT, STATUS.PENDING].includes(status)) {
      return stop(400, MSG.INVALID_STATUS);
    }

    const award = await getAwardWithTitles(awardId);
    if (!award) return stop(404, MSG.AWARD_NOT_FOUND);
    if (award.status !== AWARD_OPEN_STATUS) return stop(400, MSG.AWARD_NOT_OPEN);

    const filesByEntry = groupResearchFilesByIndex(uploadedFiles);
    const itemUsedUrls = applyItemFiles(req.body, uploadedFiles);

    // لازم نقرأهم بعد applyItemFiles: ممكن الدالة تنشئ العنصر لو كان مش موجود في الـ body
    const { internationalPublishing, scientificActivity } = req.body;

    const entries = (
      Array.isArray(internationalResearchEvaluation)
        ? internationalResearchEvaluation
        : []
    ).map((entry, idx) => ({
      ...omit(entry, SERVER_MANAGED_ENTRY_FIELDS),
      attachments: researchAttachmentsFromFiles(filesByEntry.get(idx)),
    }));

    if (status === STATUS.PENDING) {
      const { errors, errorsByField } = validatePendingApplicationData(entries);
      if (errors.length > 0) {
        return stop(400, MSG.INCOMPLETE_PENDING, { errors, errorsByField });
      }
    }

    const authorsCheck = await validateAuthorsBelongTo(entries, applicantId);
    if (authorsCheck.errors.length > 0) {
      return stop(400, MSG.INCOMPLETE_PENDING, authorsCheck);
    }

    application = new Application({
      referenceCode: null,
      awardId,
      applicantId,
      status,
      statusHistory:
        status === STATUS.PENDING
          ? [{ from: STATUS.DRAFT, to: STATUS.PENDING, changedBy: applicantId }]
          : [],
      internationalPublishing,
      scientificActivity,
      internationalResearchEvaluation: entries,
    });
    await application.save();
    persisted = true;

    const attachmentDocs = buildAttachmentDocs(
      application,
      filesByEntry,
      applicantId,
    );

    try {
      if (attachmentDocs.length > 0) {
        await Attachment.insertMany(attachmentDocs);
      }
      await syncItemAttachmentDocs(application, uploadedFiles, applicantId);

      // الرقم المرجعي بيتولّد بس بعد ما كل حاجة تنجح، وبيتحدّث في مكانه جوه المستند
      if (status === STATUS.PENDING) {
        application.referenceCode = await nextReferenceCode(referenceArgs(award));
        await application.save();
      }
    } catch (attErr) {
      await Application.deleteOne({ _id: application._id }).catch(() => {});
      await Attachment.deleteMany({ applicationId: application._id }).catch(
        () => {},
      );
      throw attErr;
    }

    const usedUrls = new Set([
      ...itemUsedUrls,
      ...entries.flatMap((e) => Object.values(e.attachments)),
    ]);
    await discardUnusedUploads(uploadedFiles, usedUrls);
    await saveSuggestedGrades(application);

    if (status === STATUS.PENDING) {
      await safeNotify("createApplication", () =>
        notifyAdminsOfNewApplication(application, award),
      );
    }

    return sendApplication(res, application, {
      statusCode: 201,
      viewer: req.user,
    });
  } catch (err) {
    if (application && persisted) {
      // حصل فشل بعد الحفظ → نمسح أي حاجة اتسيفت
      await Application.deleteOne({ _id: application._id }).catch(() => {});
      await Attachment.deleteMany({ applicationId: application._id }).catch(
        () => {},
      );
    }
    await deleteMulterFiles(uploadedFiles);
    return handleError(err, res, next);
  }
};

const updateApplication = async (req, res, next) => {
  const uploadedFiles = getRequestFiles(req);
  const application = req._existingApplication;

  const stop = async (statusCode, message, extra) => {
    await deleteMulterFiles(uploadedFiles);
    return fail(res, statusCode, message, extra);
  };

  try {
    const {
      status: incomingStatus,
      internationalResearchEvaluation: incomingEntries,
    } = req.body;
    const requesterId = getRequesterId(req);
    const privileged = isPrivileged(req.user.role);
    const isOwner = isOwnerOf(application, requesterId);
    const isReviewer =
      req.user.role === "judge" && isAssignedJudge(application, requesterId);
    const previousStatus = application.status;

    const inGrievance = isGrievance(previousStatus);
    const requestedStatus = inGrievance ? undefined : incomingStatus;
    const canEditAnyStatus = privileged || isReviewer;
    const isSubmission =
      previousStatus === STATUS.DRAFT && requestedStatus === STATUS.PENDING;

    if (!isOwner && !privileged && !isReviewer) {
      return stop(403, MSG.FORBIDDEN_EDIT);
    }

    // المسودة والتقديم لصاحب الطلب فقط (الإدارة والمحكّم مش بيشوفوا المسودات أصلًا)
    if (previousStatus === STATUS.DRAFT && !isOwner) {
      return stop(403, MSG.FORBIDDEN_EDIT);
    }

    if (!canEditAnyStatus && !isEditableStatus(previousStatus)) {
      return stop(403, MSG.CANNOT_EDIT_AFTER_REVIEW);
    }

    if (requestedStatus === STATUS.DRAFT && previousStatus !== STATUS.DRAFT) {
      return stop(400, MSG.CANNOT_REVERT_DRAFT);
    }
    if (
      requestedStatus &&
      requestedStatus !== previousStatus &&
      !isSubmission
    ) {
      return stop(400, MSG.CANNOT_CHANGE_STATUS_HERE);
    }

    let award = null;
    if (isSubmission) {
      award = await getAwardWithTitles(application.awardId);
      if (!award) return stop(404, MSG.AWARD_NOT_FOUND);
      if (award.status !== AWARD_OPEN_STATUS) {
        return stop(400, MSG.AWARD_NOT_OPEN);
      }
    }

    const filesByEntry = groupResearchFilesByIndex(uploadedFiles);
    const itemUsedUrls = applyItemFiles(req.body, uploadedFiles);
    const hasEntries = Array.isArray(incomingEntries);
    const hasItemFiles =
      req.body.internationalPublishing !== undefined ||
      req.body.scientificActivity !== undefined;
    const restore =
      hasEntries || hasItemFiles ? await createRestorer(application) : null;
    const plan = hasEntries
      ? prepareEntries(application, incomingEntries, filesByEntry)
      : null;

    if (inGrievance && plan && plan.removedEntries.length > 0) {
      return stop(403, MSG.CANNOT_DELETE_DURING_GRIEVANCE);
    }

    if (
      plan &&
      !canEditAnyStatus &&
      plan.removedEntries.some(
        (e) => getEffectiveStatus(e) !== ENTRY_STATUS.PENDING,
      )
    ) {
      return stop(400, MSG.CANNOT_DELETE_DECIDED_ENTRY);
    }

    if (plan) {
      application.internationalResearchEvaluation =
        plan.entries.map(toEntryPayload);
    }
    if (req.body.internationalPublishing !== undefined) {
      mergeItemFiles(
        application.internationalPublishing?.toObject?.() ??
          application.internationalPublishing,
        req.body.internationalPublishing,
      );
      application.internationalPublishing = req.body.internationalPublishing;
    }
    if (req.body.scientificActivity !== undefined) {
      mergeItemFiles(
        application.scientificActivity?.toObject?.() ??
          application.scientificActivity,
        req.body.scientificActivity,
      );
      application.scientificActivity = req.body.scientificActivity;
    }
    if (requestedStatus) application.status = requestedStatus;
    if (isSubmission) {
      application.statusHistory.push({
        from: STATUS.DRAFT,
        to: STATUS.PENDING,
        changedBy: requesterId,
      });
    }

    const authorsCheck = await validateAuthorsBelongTo(
      application.internationalResearchEvaluation,
      application.applicantId,
    );
    if (authorsCheck.errors.length > 0) {
      return stop(400, MSG.INCOMPLETE_PENDING, authorsCheck);
    }

    if (application.status === STATUS.PENDING || inGrievance) {
      const { errors, errorsByField } = validatePendingApplicationData(
        application.internationalResearchEvaluation,
      );
      if (errors.length > 0) {
        return stop(400, MSG.INCOMPLETE_PENDING, { errors, errorsByField });
      }
    }

    await application.save();

    let itemUrlsToUnlink = [];
    try {
      if (plan) {
        await syncAttachmentDocs(application, plan, requesterId);
      }
      itemUrlsToUnlink = await syncItemAttachmentDocs(
        application,
        uploadedFiles,
        requesterId,
      );

      // الرقم المرجعي بيتولّد بعد نجاح كل حاجة
      if (application.status === STATUS.PENDING && !application.referenceCode) {
        if (!award) award = await getAwardWithTitles(application.awardId);
        application.referenceCode = await nextReferenceCode(
          referenceArgs(award),
        );
        await application.save();
      }
    } catch (attachErr) {
      if (restore) await restore();
      throw attachErr;
    }

    await unlinkFiles([...(plan?.filesToDelete || []), ...itemUrlsToUnlink]);
    const usedUrls = new Set([
      ...itemUsedUrls,
      ...(plan
        ? plan.entries.flatMap((e) => Object.values(e.finalAttachments))
        : []),
    ]);
    await discardUnusedUploads(uploadedFiles, usedUrls);
    await saveSuggestedGrades(application);

    const wasDraft = previousStatus === STATUS.DRAFT;
    const addedEntries = plan ? plan.entries.filter((e) => e.isNew).length : 0;
    const justSubmitted = wasDraft && application.status === STATUS.PENDING;

    if (isOwner && (justSubmitted || (!wasDraft && addedEntries > 0))) {
      await safeNotify("updateApplication", async () => {
        const info = award ?? (await getAwardInfo(application.awardId));
        if (justSubmitted) {
          await notifyAdminsOfNewApplication(application, info);
        } else {
          await notifyAdminsOfAddedEntries(application, info, addedEntries);
        }
      });
    }

    return sendApplication(res, application, { viewer: req.user });
  } catch (err) {
    await deleteMulterFiles(uploadedFiles);
    return handleError(err, res, next);
  }
};

const deleteApplication = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    if (isGrievance(application.status)) {
      return fail(res, 403, MSG.CANNOT_DELETE_APPLICATION_DURING_GRIEVANCE);
    }

    const isOwner = isOwnerOf(application, getRequesterId(req));
    const privileged = isPrivileged(req.user.role);
    if (!isOwner && !privileged) {
      return fail(res, 403, MSG.FORBIDDEN_DELETE);
    }
    if (isOwner && !privileged && application.status !== STATUS.DRAFT) {
      return fail(res, 403, MSG.FORBIDDEN_DELETE_SUBMITTED);
    }

    const attachments = await Attachment.find({
      applicationId: application._id,
    }).lean();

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
    await Attachment.deleteMany({ applicationId: application._id }).catch(
      (err) => console.error("deleteApplication: فشل تنظيف المرفقات", err.message),
    );
    // الدرجات المقترحة بتتمسح مع الطلب (مكانش فيه تنظيف ليها قبل كده)
    await Grades.deleteMany({ application: application._id }).catch((err) =>
      console.error("deleteApplication: فشل تنظيف الدرجات", err.message),
    );
    await unlinkFiles([...urlsToDelete]);

    return ok(res, undefined, 200, {
      message: "تم حذف الطلب وكل الملفات المرتبطة به",
    });
  } catch (err) {
    return handleError(err, res, next);
  }
};

const deleteResearchEntry = async (req, res, next) => {
  try {
    if (!isValidId(req.params.research_id)) {
      return fail(res, 400, MSG.INVALID_ID);
    }
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    const privileged = isPrivileged(req.user.role);
    const isOwner = isOwnerOf(application, getRequesterId(req));
    if (!isOwner && !privileged) {
      return fail(res, 403, MSG.FORBIDDEN_DELETE_ENTRY);
    }

    if (isGrievance(application.status)) {
      return fail(res, 403, MSG.CANNOT_DELETE_DURING_GRIEVANCE);
    }

    const entry = application.internationalResearchEvaluation.id(
      req.params.research_id,
    );
    if (!entry) return fail(res, 404, MSG.ENTRY_NOT_FOUND);

    if (!privileged) {
      if (!isEditableStatus(application.status)) {
        return fail(res, 403, MSG.CANNOT_DELETE_ENTRY_AFTER_REVIEW);
      }
      if (getEffectiveStatus(entry) !== ENTRY_STATUS.PENDING) {
        return fail(res, 400, MSG.CANNOT_DELETE_DECIDED_ENTRY);
      }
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

    await Attachment.deleteMany({
      applicationId: application._id,
      journalEntryId: entryId,
    }).catch((err) =>
      console.error("deleteResearchEntry: فشل تنظيف المرفقات", err.message),
    );
    await unlinkFiles(urlsToDelete);

    return sendApplication(res, application, {
      message: "تم حذف البحث بنجاح",
      viewer: req.user,
    });
  } catch (err) {
    return handleError(err, res, next);
  }
};

const getApplication = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return fail(res, 400, MSG.INVALID_ID);

    const application = await Application.findById(req.params.id)
      .populate("awardId")
      .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS))
      .populate(judgePopulate(JUDGE_PROFILE_FIELDS));

    if (!application) return fail(res, 404, MSG.APPLICATION_NOT_FOUND);
    if (!canViewApplication(application, req.user)) {
      return fail(res, 403, MSG.FORBIDDEN_VIEW);
    }

    return ok(res, await toApiApplication(application, undefined, req.user));
  } catch (err) {
    return handleError(err, res, next);
  }
};

const getAllApplications = async (req, res, next) => {
  try {
    const applications = await Application.find({
      status: { $ne: STATUS.DRAFT },
    })
      .populate("awardId")
      .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS))
      .populate(judgePopulate(JUDGE_PROFILE_FIELDS))
      .sort({ createdAt: -1 });

    return ok(res, await toApiApplications(applications, req.user));
  } catch (err) {
    return next(err);
  }
};

const getJudgeApplications = async (req, res, next) => {
  try {
    const applications = await Application.find({
      judgmentIds: getRequesterId(req),
      status: { $ne: STATUS.DRAFT },
    })
      .populate("awardId")
      .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS))
      .sort({ createdAt: -1 });

    return ok(res, await toApiApplications(applications, req.user));
  } catch (err) {
    return next(err);
  }
};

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

    const applications = await Application.find(filter)
      .populate("awardId")
      .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS))
      .sort({ createdAt: -1 });

    return ok(res, await toApiApplications(applications, req.user));
  } catch (err) {
    return next(err);
  }
};

const assignJudgers = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    if (application.status === STATUS.DRAFT) {
      return fail(res, 400, MSG.CANNOT_ASSIGN_ON_DRAFT);
    }

    const { judgeIds } = req.body;
    if (!Array.isArray(judgeIds)) {
      return fail(res, 400, MSG.INVALID_JUDGES_LIST);
    }

    const uniqueJudgeIds = [...new Set(judgeIds.map(String))];
    if (!uniqueJudgeIds.every(isValidId)) {
      return fail(res, 400, MSG.INVALID_ID);
    }
    if (uniqueJudgeIds.includes(String(application.applicantId))) {
      return fail(res, 400, MSG.CANNOT_ASSIGN_APPLICANT);
    }

    if (uniqueJudgeIds.length > 0) {
      const judges = await User.find({
        _id: { $in: uniqueJudgeIds },
        role: "judge",
        isActive: true,
      }).select("_id");
      if (judges.length !== uniqueJudgeIds.length) {
        return fail(res, 400, MSG.INVALID_JUDGES);
      }
    }

    const previousJudges = new Set(application.judgmentIds.map(String));
    const newlyAssigned = uniqueJudgeIds.filter(
      (id) => !previousJudges.has(id),
    );

    application.judgmentIds = uniqueJudgeIds;
    await application.save();

    if (newlyAssigned.length > 0) {
      await safeNotify("assignJudgers", async () => {
        const award = await getAwardInfo(application.awardId);
        await Promise.allSettled(
          newlyAssigned.map((judgeId) =>
            sendNotificationToUser({
              userId: judgeId,
              title: "تم تعيينك محكمًا",
              message: `تم تعيينك محكمًا على طلب في جائزة "${award?.title || ""}"`,
              notificationType: "JUDGES_ASSIGNED",
              category: refId(award?.category),
              type: refId(award?.type),
              awardId: application.awardId,
              link: `admin/applications/${application._id}?mode=view`,
            }),
          ),
        );
      });
    }

    return sendApplication(res, application, { viewer: req.user });
  } catch (err) {
    return handleError(err, res, next);
  }
};

const updateResearchEntryStatus = async (req, res, next) => {
  try {
    if (!isValidId(req.params.research_id)) {
      return fail(res, 400, MSG.INVALID_ID);
    }
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    if (application.status === STATUS.DRAFT) {
      return fail(res, 400, MSG.CANNOT_CHANGE_ENTRY_ON_DRAFT);
    }

    if (
      req.user.role === "judge" &&
      !isAssignedJudge(application, getRequesterId(req))
    ) {
      return fail(res, 403, MSG.NOT_ASSIGNED_JUDGE);
    }

    const entry = application.internationalResearchEvaluation.id(
      req.params.research_id,
    );
    if (!entry) return fail(res, 404, MSG.ENTRY_NOT_FOUND);

    const previousStatus = getEffectiveStatus(entry);
    const newStatus = req.body.status;

    if (!Object.values(ENTRY_STATUS).includes(newStatus)) {
      return fail(res, 400, MSG.INVALID_ENTRY_STATUS);
    }

    const rejectionReason =
      newStatus === ENTRY_STATUS.REJECTED ? req.body.reason || null : null;

    const writeToAfterGrievance =
      isGrievance(application.status) || hasText(entry.statusAfterGrievance);

    if (writeToAfterGrievance && newStatus === ENTRY_STATUS.PENDING) {
      return fail(res, 400, MSG.CANNOT_PENDING_AFTER_GRIEVANCE);
    }

    if (writeToAfterGrievance) {
      entry.statusAfterGrievance = newStatus;
      entry.rejectionReasonAfterGrievance = rejectionReason;
    } else {
      entry.status = newStatus;
      entry.rejectionReason = rejectionReason;
    }
    await application.save();

    // البحث المرفوض بيتستبعد من الدرجات المقترحة، فلازم نعيد الحساب بعد أي تغيير حالة
    await saveSuggestedGrades(application);

    if (previousStatus !== newStatus) {
      await safeNotify("updateResearchEntryStatus", async () => {
        const award = await getAwardInfo(application.awardId);
        await notifyApplicantOfEntryStatus({
          application,
          award,
          entry,
          newStatus,
          isGrievanceResult: writeToAfterGrievance,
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

    if (!Object.values(STATUS).includes(newStatus)) {
      return fail(res, 400, MSG.INVALID_STATUS);
    }
    if (newStatus === STATUS.DRAFT) {
      return fail(res, 400, MSG.CANNOT_SET_DRAFT);
    }
    if (previousStatus === STATUS.DRAFT) {
      return fail(res, 400, MSG.CANNOT_CHANGE_UNSUBMITTED);
    }
    if (previousStatus === newStatus) {
      return fail(res, 400, `الطلب بالفعل في حالة "${statusLabel(newStatus)}"`);
    }

    const cleanReason = hasText(req.body.reason)
      ? String(req.body.reason).trim()
      : null;

    application.status = newStatus;
    application.statusReason = cleanReason;
    application.statusHistory.push({
      from: previousStatus,
      to: newStatus,
      changedBy: getRequesterId(req),
    });

    if (newStatus === STATUS.GRIEVANCE) {
      application.statusBeforeGrievance = previousStatus;
      application.grievanceReason = cleanReason || MSG.GRIEVANCE_SET_BY_STAFF;
      application.grievanceAt = new Date();
    } else if (previousStatus === STATUS.GRIEVANCE) {
      application.statusBeforeGrievance = null;
      application.grievanceReason = null;
      application.grievanceAt = null;
    }

    await application.save();

    await safeNotify("updateApplicationStatus", async () => {
      const award = await getAwardInfo(application.awardId);
      await notifyApplicantOfStatusChange(application, award, newStatus);
    });

    return sendApplication(res, application, { viewer: req.user });
  } catch (err) {
    return handleError(err, res, next);
  }
};

const notifyGrievanceRecipients = async (
  application,
  award,
  applicantName,
  reason,
) => {
  const recipients = new Set();
  for (const judgeId of application.judgmentIds || []) {
    recipients.add(String(judgeId));
  }

  const admins = await User.find({
    role: { $in: PRIVILEGED_ROLES },
    isActive: true,
  }).select("_id");
  for (const admin of admins) recipients.add(String(admin._id));

  const referenceSuffix = application.referenceCode
    ? ` (رقم الطلب: ${application.referenceCode})`
    : "";

  await Promise.allSettled(
    [...recipients].map((userId) =>
      sendNotificationToUser({
        userId,
        title: "طلب تظلم جديد",
        message: `قام ${applicantName} بتقديم تظلم على طلبه في جائزة "${award?.title || ""}"${referenceSuffix} — سبب التظلم: ${reason}`,
        notificationType: "APPLICATION_GRIEVANCE_SUBMITTED",
        category: refId(award?.category),
        type: refId(award?.type),
        awardId: application.awardId,
        link: `admin/applications/${application._id}?mode=view`,
      }),
    ),
  );
};

const toFailArgs = (error) => [error.status, error.message];

const grievanceAccessError = (req, application) => {
  if (
    !isOwnerOf(application, getRequesterId(req)) &&
    !isPrivileged(req.user.role)
  ) {
    return { status: 403, message: MSG.NOT_APPLICATION_OWNER };
  }
  if (application.status === STATUS.GRIEVANCE) {
    return { status: 409, message: MSG.GRIEVANCE_ALREADY_SUBMITTED };
  }
  if (application.status === STATUS.DRAFT) {
    return { status: 403, message: MSG.GRIEVANCE_ON_DRAFT };
  }
  return null;
};

const grievanceAwardError = (award) => {
  if (!award) return { status: 404, message: MSG.AWARD_NOT_FOUND };
  if (award.status !== AWARD_GRIEVANCE_STATUS) {
    return { status: 400, message: MSG.GRIEVANCE_PERIOD_NOT_OPEN };
  }
  return null;
};

const enterGrievanceState = (application, reason, requesterId) => {
  const previousStatus = application.status;
  application.status = STATUS.GRIEVANCE;
  application.statusBeforeGrievance = previousStatus;
  application.grievanceReason = reason;
  application.grievanceAt = new Date();
  application.statusHistory.push({
    from: previousStatus,
    to: STATUS.GRIEVANCE,
    changedBy: requesterId,
  });
};

const completeGrievance = async (res, application, award, reason, viewer) => {
  await application.save();

  const applicantName = await getApplicantName(application.applicantId);
  await safeNotify("submitGrievance", () =>
    notifyGrievanceRecipients(application, award, applicantName, reason),
  );

  return sendApplication(res, application, {
    message: "تم إرسال تظلمك بنجاح",
    viewer,
  });
};

const submitGrievance = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return fail(res, 400, MSG.INVALID_ID);

    const application = await Application.findById(req.params.id);
    if (!application) return fail(res, 404, MSG.APPLICATION_NOT_FOUND);

    const accessError = grievanceAccessError(req, application);
    if (accessError) return fail(res, ...toFailArgs(accessError));

    const award = await Award.findById(application.awardId)
      .select("title category type status")
      .populate("type", "title")
      .populate("category", "title");
    const awardError = grievanceAwardError(award);
    if (awardError) return fail(res, ...toFailArgs(awardError));

    if (!hasAnyRejectedEntry(application.internationalResearchEvaluation)) {
      return fail(res, 400, MSG.GRIEVANCE_REQUIRES_REJECTED_ENTRY);
    }

    const reason = String(req.body.reason).trim();
    enterGrievanceState(application, reason, getRequesterId(req));

    return completeGrievance(res, application, award, reason, req.user);
  } catch (err) {
    return handleError(err, res, next);
  }
};

const listGrievanceApplications = async (req, res, next) => {
  try {
    const role = req.user.role;
    const requesterId = getRequesterId(req);

    const filter = { status: STATUS.GRIEVANCE };
    if (role === "applicant") {
      filter.applicantId = requesterId;
    } else if (role === "judge") {
      if (req.query.scope === "mine") {
        filter.applicantId = requesterId;
      } else {
        filter.judgmentIds = requesterId;
      }
    } else if (!isPrivileged(role)) {
      return fail(res, 403, MSG.FORBIDDEN_VIEW);
    }

    const applications = await Application.find(filter)
      .populate("awardId")
      .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS))
      .populate(judgePopulate(JUDGE_PROFILE_FIELDS))
      .sort({ grievanceAt: -1, createdAt: -1 });

    const list = await toApiApplications(applications, req.user);

    if (role === "applicant") {
      for (const item of list) {
        for (const entry of item.statusHistory || []) {
          delete entry.changedBy;
        }
      }
    }

    return ok(res, list);
  } catch (err) {
    return next(err);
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
  updateResearchEntryStatus,
  updateApplicationStatus,
  submitGrievance,
  listGrievanceApplications,
};