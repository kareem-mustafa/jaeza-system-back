// مصنع كنترولر طلبات جوائز العلوم الإنسانية.
// نفس المنطق لكلتا الجائزتين؛ الاختلافات كلها تأتي من deps:
// الموديلات، الفاليديشن، السقوف، الحقول المطلوبة، ودالة حساب الدرجات.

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
} = require("../../../utils/appreciation/human/files");
const {
  groupResearchFilesByIndex,
  researchAttachmentsFromFiles,
  normalizeItemFieldPath,
  sanitizeAttachmentKey,
  collectItemFileRefs,
  collectEmbeddedFileUrls,
  mergeItemFiles,
} = require("../../../utils/appreciation/human/generalSectorFiles");
const {
  renameUploadedFiles,
  renameApplicationFiles,
  replaceUrlsInApplication,
  restoreCleanFileNames,
} = require("../../../utils/appreciation/human/applicationFileNaming");
const { validateResearchSection } = require("../../../utils/appreciation/human/researchSubmitRules");
const {
  applicantPopulate,
  judgePopulate,
  researchAuthorsPopulate,
  RESEARCH_AUTHORS_PATH,
  APPLICANT_PROFILE_FIELDS,
  JUDGE_PROFILE_FIELDS,
  withApplicantFirst,
} = require("../../../utils/appreciation/human/academicRefs");
const {
  STATUS,
  AWARD_OPEN_STATUS,
  isEditableStatus,
  JUDGES_COUNT,
  statusLabel,
  humanStatusRoleOf,
  canTransitionHumanStatus,
} = require("../../../utils/appreciation/human/applicationStatus");
const { getEffectiveStatus } = require("../../../utils/appreciation/human/effectiveStatus");
const { withFieldErrors, fromMongooseErrors } = require("../../../utils/appreciation/human/fieldErrors");
const { HINTS: FORM_HINTS, GLOBAL_ERRORS } = require("../../../errors/appreciation/human");
const {
  VALIDATION_MODES,
  ADMINISTRATIVE_POSITIONS,
  ADMINISTRATIVE_POSITION_PARENT,
} = require("../../../formRules/appreciation/human");
const {
  JUDGE_PROGRESS_STATUS,
  JUDGE_PROGRESS_LABELS,
} = require("../../../utils/appreciation/human/judgeProgress");
const { createModuleLogger } = require("../../../utils/logger");
const {
  isValidId,
  isPrivileged,
  isOwnerOf,
  isAssignedJudge,
} = require("./sharedHelpers");

// مسار مؤلفي أبحاث المجلس (نفس شكل مؤلفي الأبحاث الدولية)
const COUNCIL_AUTHORS_PATH = "councilApprovedResearch.researchAuthors";
const councilAuthorsPopulate = () => ({
  ...researchAuthorsPopulate(),
  path: COUNCIL_AUTHORS_PATH,
});

const createApplicationController = (deps) => {
  const {
    Application,
    Evaluation,
    Grades,
    statusValues,
    requiredItemFiles,
    upsertSuggestedGrades,
    strictResearchFields = false,
    roleAwareStatuses = false,
    loggerModule = "humanAwards/application",
  } = deps;

  const REQUIRED_ITEM_FILES = requiredItemFiles;
  const log = createModuleLogger(loggerModule);

// ───────── 0) دوال عامة ─────────

const getRequesterId = (req) => String(req.user._id || req.user.id);

const ok = (res, data, statusCode = 200, extra = {}) =>
  res.status(statusCode).json({ success: true, ...extra, data });

// code = مفتاح في GLOBAL_ERRORS (config/formRules.js)؛ منه بتيجي الرسالة والـ hint
const fail = (res, statusCode, code, extra = {}) =>
  res.status(statusCode).json({
    success: false,
    code,
    ...GLOBAL_ERRORS[code],
    ...withFieldErrors(extra),
  });

// الرد مبيستناش، والفشل بيتسجل بس
const runInBackground = (label, fn) => {
  Promise.resolve()
    .then(fn)
    .catch((err) => log.error("background." + label, { message: err?.message }));
};

// بيستنى كل الـ promises تخلص وبعدين يرمي أول خطأ (عشان الـ rollback ميتعارضش مع عملية شغالة)
const settleAll = async (promises) => {
  const results = await Promise.allSettled(promises);
  const rejected = results.find((r) => r.status === "rejected");
  if (rejected) throw rejected.reason;
  return results.map((r) => r.value);
};

// ───────── 1) الثوابت ─────────

// حقول البحث اللي السيرفر وحده يتحكم فيها
const SERVER_MANAGED_ENTRY_FIELDS = [
  "_id",
  "status",
  "rejectionReason",
  "attachments",
  "createdAt",
  "updatedAt",
  "__v",
];

// الجذور المسموح تتحط عليها ملفات pdf/image، والمقاطع المرفوضة (حماية من prototype pollution)
const ITEM_FILE_ROOTS = new Set(["scientificActivity", "internationalPublishing"]);
const UNSAFE_PATH_SEGMENTS = new Set(["__proto__", "constructor", "prototype"]);

const INVALID_DATA_MESSAGE = "بيانات غير صالحة";

// ───────── 2) دوال صغيرة عامة ─────────

const hasText = (value) => Boolean(value && String(value).trim());
// موجودة فعلًا: نص غير فاضي، أو boolean (حتى false)، أو رقم (حتى 0)
const isFilled = (value) =>
  typeof value === "boolean" || typeof value === "number" || hasText(value);
const refId = (ref) => (ref && typeof ref === "object" && ref._id ? ref._id : ref);

const omit = (obj, keys) =>
  Object.fromEntries(Object.entries(obj || {}).filter(([key]) => !keys.includes(key)));

const warnedOnce = new Set();
const warnOnce = (message, key = message) => {
  if (warnedOnce.has(key)) return;
  warnedOnce.add(key);
  log.warn("internal.populateRefs", { message });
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

const entryPathAt = (arrayName, idx, ...rest) =>
  [arrayName, String(idx), ...rest].join(".");

const getAttachmentsObj = (attachments) =>
  attachments && typeof attachments === "object" && !Array.isArray(attachments)
    ? attachments instanceof Map
      ? Object.fromEntries(attachments)
      : { ...attachments }
    : {};

const MIME_BY_EXT = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};
const guessMimeType = (url) => {
  const ext = String(url).split("?")[0].split(".").pop()?.toLowerCase();
  return MIME_BY_EXT[ext] || "application/octet-stream";
};

// ───────── معالجة الأخطاء وجلب الطلب ─────────

const mongooseErrorsByField = (err) => {
  const out = {};
  for (const [path, detail] of Object.entries(err.errors || {})) {
    const key = path || "root";
    if (key in out) continue;
    out[key] = detail?.message || INVALID_DATA_MESSAGE;
  }
  return out;
};

const summarizeFieldErrors = (errorsByField) => {
  const keys = Object.keys(errorsByField);
  if (keys.length === 0) return INVALID_DATA_MESSAGE;
  return keys.length === 1
    ? errorsByField[keys[0]]
    : `بيانات غير صالحة (${keys.length} أخطاء)`;
};

// أخطاء البيانات والـ ID بترجع 400 (warn)، والباقي لـ error middleware اللي بيسجّل 500
const handleError = (err, res, next) => {
  if (err.name === "ValidationError") {
    const errorsByField = mongooseErrorsByField(err);
    log.warn("application.validationRefused", {
      code: "INVALID_DATA",
      message: err.message,
    });
    return res.status(400).json({
      success: false,
      code: "INVALID_DATA",
      message: summarizeFieldErrors(errorsByField),
      ...withFieldErrors({
        errors: fromMongooseErrors(errorsByField),
        errorsByField,
      }),
    });
  }
  if (err.name === "CastError") {
    log.warn("application.validationRefused", { code: "INVALID_ID" });
    return fail(res, 400, "INVALID_ID", {
      errors: [GLOBAL_ERRORS.INVALID_ID?.message],
      errorsByField: {},
    });
  }
  return next(err);
};

// لو فيه مشكلة بيرد بنفسه ويرجّع null
const findApplicationOrFail = async (res, id) => {
  if (!isValidId(id)) {
    fail(res, 400, "INVALID_ID");
    return null;
  }
  const application = await Application.findById(id);
  if (!application) {
    fail(res, 404, "APPLICATION_NOT_FOUND");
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

// المحكّم ميشوفش باقي المحكمين ولا تقييماتهم ولا المتوسط النهائي
const hidePeerJudgesForJudge = (data, user) => {
  if (!data || !user || user.role !== "judge") return data;
  const myId = String(user._id || user.id);
  const isMe = (judge) => String(judge?._id || judge) === myId;

  if (Array.isArray(data.judgmentIds)) data.judgmentIds = data.judgmentIds.filter(isMe);
  if (Array.isArray(data.judgmentsBy)) data.judgmentsBy = data.judgmentsBy.filter(isMe);
  if (Array.isArray(data.judgeProgress)) {
    data.judgeProgress = data.judgeProgress.filter((item) => isMe(item?.judgeId));
  }
  delete data.finalAvgScore;
  return data;
};

// ───────── 4) الجائزة والرقم المرجعي ─────────

// withTitles: عناوين النوع والفئة (للرقم المرجعي بس)
// .exec() ضروري: من غيره الـ Query بيتنفّذ مرتين (catch ثم await) ويرمي "Query was already executed"
const getAward = (awardId, { withTitles = false } = {}) => {
  const query = Award.findById(awardId).select("status title category type");
  if (withTitles) query.populate("type", "title").populate("category", "title");
  return query.lean().exec();
};

const referenceArgs = (award) => ({
  prizeTitle: award?.type?.title,
  categoryTitle: award?.category?.title,
});

// توحيد الكتابة (ى/ي، ة/ه، مسافات) عشان اختلاف الإملاء ميضيّعش البادئة
const normalizeArabic = (value) =>
  String(value || "")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ")
    .trim();

const normalizeKeys = (map) =>
  Object.fromEntries(Object.entries(map).map(([key, value]) => [normalizeArabic(key), value]));

// بادئة لكل جائزة/فئة + عدّاد ذرّي منفصل لكل فئة (مثال: تفوق + علوم تطبيقية = SGA)
const PRIZE_PREFIX = normalizeKeys({
  "جائزة الجامعة التقديرية": "A",
});
const SECTOR_PREFIX = normalizeKeys({
  "العلوم الإنسانية والتربوية والتجارية": "HA",
});
const buildReferencePrefix = (prizeTitle, categoryTitle) =>
  `${PRIZE_PREFIX[normalizeArabic(prizeTitle)] || "APP"}${
    SECTOR_PREFIX[normalizeArabic(categoryTitle)] || ""
  }`;

const nextReferenceCode = async ({ prizeTitle, categoryTitle }) => {
  const prefix = buildReferencePrefix(prizeTitle, categoryTitle);
  const counterKey =
    [normalizeArabic(prizeTitle), normalizeArabic(categoryTitle)].filter(Boolean).join(" - ") ||
    prefix;
  const counter = await Counter.findByIdAndUpdate(
    counterKey,
    { $inc: { seq: 1 } },
    { returnDocument: "after", upsert: true },
  );
  return `${prefix}-${String(counter.seq).padStart(4, "0")}`;
};

// بيعيد تسمية ملفات الطلب بالرقم المرجعي ويحدّث الروابط في المستند (من غير save)
const renameApplicationFilesWithCode = async (application) => {
  try {
    const { application: updated, renamed } = await renameApplicationFiles({
      application: application.toObject({ flattenMaps: true }),
      applicationCode: application.referenceCode,
      Attachment,
      applicationId: application._id,
    });
    if (!renamed) return false;
    for (const field of [
      "internationalResearchEvaluation",
      "councilApprovedResearch",
      "scientificActivity",
      "internationalPublishing",
    ]) {
      application.set(field, updated[field]);
      application.markModified(field);
    }
    return true;
  } catch (err) {
    // فشل إعادة التسمية مش بيوقف حفظ الطلب
    log.error("application.files.rename", {
      applicationId: application._id,
      message: err?.message,
    });
    return false;
  }
};

// رقم مرجعي (save أولًا عشان الرقم ميضيعش) ثم إعادة تسمية الملفات + save تانية
const issueReferenceCode = async (application, award) => {
  application.referenceCode = await nextReferenceCode(referenceArgs(award));
  await application.save({ validateModifiedOnly: true });

  const renamed = await renameApplicationFilesWithCode(application);
  if (!renamed) return;

  try {
    await application.save({ validateModifiedOnly: true });
  } catch (err) {
    // الملفات اتغير اسمها على الـ disk لكن الروابط الجديدة متحفظتش
    log.error("application.files.linksSave", {
      applicationId: application._id,
      message: err.message,
    });
    throw err;
  }
};

// ───────── 5) الملفات (على الـ disk، في الخلفية) ─────────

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

// قائمة المرفقات الموحّدة: ملفات الأبحاث (research) + ملفات العناصر (item)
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
      fileName: att.fileName,
      originalName: att.originalName || att.fileName,
      label: att.label || null,
      displayName: att.label || att.originalName || att.fileName,
      mimeType: att.mimeType,
      isImage: String(att.mimeType || "").startsWith("image/"),
      ...(att.createdAt ? { createdAt: att.createdAt } : {}),
    };

    if (isResearch) {
      const entryId = String(att.journalEntryId);
      return {
        ...base,
        journalEntryId: att.journalEntryId,
        entryIndex: entryIndexById.get(entryId) ?? 0,
        researchTitle: entryTitleById.get(entryId) ?? null,
      };
    }
    return { ...base, itemType: att.itemType ?? null, itemId: att.itemId ?? null };
  });
};

const withProgressLabels = (data) => {
  if (Array.isArray(data.judgeProgress)) {
    data.judgeProgress = data.judgeProgress.map((item) => ({
      ...item,
      statusLabel: JUDGE_PROGRESS_LABELS[item?.status] || null,
    }));
  }
  return data;
};

// بيضيف الحالة الفعلية والمرفقات على object عادي
const shapeApplication = (data, attachmentDocs, viewer) => {
  for (const entry of data.internationalResearchEvaluation || []) {
    entry.attachments = getAttachmentsObj(entry.attachments);
    // مقدّم الطلب يظهر أول المؤلفين دائمًا، وأي نسخة مرسلة منه تُستبعد.
    withApplicantFirst(entry, data.applicantId);
  }
  for (const entry of data.councilApprovedResearch || []) {
    entry.attachments = getAttachmentsObj(entry.attachments);
    withApplicantFirst(entry, data.applicantId);
  }
  withProgressLabels(data);
  data.effectiveStatus = getEffectiveStatus(data);
  data.attachments = buildAttachmentsList(data, attachmentDocs);
  return hidePeerJudgesForJudge(data, viewer);
};

// فشل المؤلفين القدام متسامح، المتقدم لأ
const populateRefs = async (application) => {
  const paths = [];
  if (!application.populated("applicantId")) {
    paths.push(applicantPopulate(APPLICANT_PROFILE_FIELDS));
  }
  if (!application.populated(RESEARCH_AUTHORS_PATH)) {
    paths.push(researchAuthorsPopulate());
  }
  if (!application.populated(COUNCIL_AUTHORS_PATH)) {
    paths.push(councilAuthorsPopulate());
  }
  if (paths.length === 0) return;

  try {
    await application.populate(paths);
  } catch (err) {
    warnOnce(`populate refs: ${err.message}`, `populateRefs:${application._id}`);
    const required = paths.filter(
      (p) =>
        p.path !== RESEARCH_AUTHORS_PATH && p.path !== COUNCIL_AUTHORS_PATH,
    );
    if (required.length > 0) await application.populate(required);
  }
};

// الـ populate والمرفقات بيشتغلوا مع بعض
const toApiApplication = async (application, attachmentDocs, viewer) => {
  const [docs] = await Promise.all([
    attachmentDocs ?? getAttachmentDocs([application._id]),
    populateRefs(application),
  ]);
  return shapeApplication(application.toObject({ flattenMaps: true }), docs, viewer);
};

// query واحدة للمرفقات لكل القائمة — withAttachments=false للقوائم اللي
// لا تعرض الملفات (يُبقى مفتاح attachments موجودًا وفارغًا حفاظًا على شكل الرد)
const toApiApplications = async (applications, viewer, { withAttachments = true } = {}) => {
  if (applications.length === 0) return [];

  const docsByApplication = new Map();
  if (withAttachments) {
    const docs = await getAttachmentDocs(applications.map((app) => app._id));
    for (const doc of docs) {
      const key = String(doc.applicationId);
      if (!docsByApplication.has(key)) docsByApplication.set(key, []);
      docsByApplication.get(key).push(doc);
    }
  }

  // GET متسامح: السجل اللي مينفعش يتبني بيتخطى بدل ما يرجّع 500
  const list = [];
  for (const app of applications) {
    try {
      const plain =
        typeof app.toObject === "function" ? app.toObject({ flattenMaps: true }) : app;
      list.push(shapeApplication(plain, docsByApplication.get(String(app._id)) || [], viewer));
    } catch (err) {
      log.error("application.shapeForList", {
        applicationId: String(app._id),
        message: err?.message,
      });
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
    log.error("application.shapeForResponse", {
      applicationId: application._id,
      message: err.message,
    });
    data = withProgressLabels(
      hidePeerJudgesForJudge(application.toObject({ flattenMaps: true }), viewer),
    );
  }
  return ok(res, data, statusCode, message ? { message } : {});
};

// حقول ثقيلة لا تعرضها صفحات القوائم (قوائم القراءة فقط؛ تفاصيل الطلب GET /:id تُرجع المستند كاملًا)
const LIST_EXCLUDED_FIELDS =
  "-scientificActivity -statusHistory -replacedJudges -statusReason";
// ما تحتاجه الواجهة من الجائزة المعبّأة في القوائم (النوع والقطاع والحالة للعرض والفلترة)
const AWARD_LIST_FIELDS = "title type category status startDate endDate";

const listApplications = (
  filter,
  { withJudges = false, pagination = null, slim = false } = {},
) => {
  const query = Application.find(filter)
    .populate("awardId", AWARD_LIST_FIELDS)
    .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS));
  if (withJudges) query.populate(judgePopulate(JUDGE_PROFILE_FIELDS));
  query
    .populate(researchAuthorsPopulate())
    .populate(councilAuthorsPopulate())
    .sort({ createdAt: -1 });
  if (slim) query.select(LIST_EXCLUDED_FIELDS);
  if (pagination) query.skip(pagination.skip).limit(pagination.limit);
  return query.lean();
};

// ترقيم صفحات اختياري (?page&limit) — بدون أي وسيطة تُرجَع كل النتائج كالسابق،
// وعند إرسال أحدهما يُطبَّق الافتراضي (صفحة 1، حد 20) مع تقييد الحد بـ100
// (نفس أسلوب clamp في controller/global/notifications.js).
const MAX_PAGE_LIMIT = 100;
const DEFAULT_PAGE_LIMIT = 20;
const paginationOf = (req) => {
  const hasPage = req?.query?.page !== undefined;
  const hasLimit = req?.query?.limit !== undefined;
  if (!hasPage && !hasLimit) return null;
  const page = Math.max(1, Number.parseInt(req?.query?.page, 10) || 1);
  const safeLimit = Math.min(
    MAX_PAGE_LIMIT,
    Math.max(1, Number.parseInt(req?.query?.limit, 10) || DEFAULT_PAGE_LIMIT),
  );
  return { page, limit: safeLimit, skip: (page - 1) * safeLimit };
};

const paginationExtra = (pagination, total) =>
  pagination
    ? { pagination: { page: pagination.page, limit: pagination.limit, total } }
    : {};

// القائمة + العدد الكلي (عند الترقيم فقط، وبالتوازي)
const listApplicationsWithTotal = async (filter, options) => {
  if (!options.pagination) {
    return { applications: await listApplications(filter, options), total: null };
  }
  const [applications, total] = await Promise.all([
    listApplications(filter, options),
    Application.countDocuments(filter),
  ]);
  return { applications, total };
};

// ───────── 7) الإشعارات (في الخلفية على نسخة خفيفة من الطلب) ─────────

// بنسجّل الحقول قبل أي populate عشان الإشعار ميتأثرش بتوقيته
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
    log.error("grades.upsert", {
      applicationId: application._id,
      message: err?.message,
    });
  }
};

// ───────── 8) فحص البيانات ─────────

// draft: صيغة بس | submit: كل القواعد (VALIDATION_MODES في config/formRules.js)
const validationModeFor = (status) => (status === STATUS.DRAFT ? "draft" : "submit");

// نوع النشاط «مناصب إدارية» لازم يكون معاه منصب من القائمة المسموحة
const validateAdministrativePositions = (scientificActivity) => {
  const errors = [];
  const errorsByField = {};
  const activities = scientificActivity?.communityActivities;
  if (!Array.isArray(activities)) return { errors, errorsByField };

  activities.forEach((activity, idx) => {
    const titles = Array.isArray(activity?.title) ? activity.title : [];
    if (!titles.includes(ADMINISTRATIVE_POSITION_PARENT)) return;

    const position = String(activity?.administrativePosition || "").trim();
    if (position && ADMINISTRATIVE_POSITIONS.includes(position)) return;

    const path = `scientificActivity.communityActivities.${idx}.administrativePosition`;
    const message = "لازم تختار المنصب الإداري من القائمة";
    errorsByField[path] = message;
    errors.push({
      code: "ADMINISTRATIVE_POSITION_REQUIRED",
      field: path,
      message,
      hint: FORM_HINTS.administrativePosition,
    });
  });

  return { errors, errorsByField };
};

const validatePendingApplicationData = (
  rawEntries,
  {
    mode = "submit",
    arrayName = "internationalResearchEvaluation",
    requireNonEmpty = true,
  } = {},
) =>
  validateResearchSection({
    entries: rawEntries,
    arrayName,
    mode,
    requireNonEmpty,
    strictResearchFields,
  });
const ITEM_FILE_FIELDS = ["pdf", "image"];
const hasItemFile = (item) => ITEM_FILE_FIELDS.some((field) => hasText(item?.[field]));

const requiredFileMessage = (label) => `يُرجى رفع ملف إثبات لبند «${label}».`;

/*
 * عند التقديم كل بند مفعّل وليه ملف إثبات لازم يكون معاه ملف (القائمة في config/formRules.js).
 * المؤلفات العلمية: مفعّلة بوجود العنصر. النشر الدولي: مفعّل لو h-index أو الاقتباسات > 0.
 * الأنشطة المجتمعية والأبحاث العلمية مالهمش إلزام.
 */
const validateRequiredActivityFiles = (scientificActivity, internationalPublishing) => {
  const errors = [];
  const errorsByField = {};
  const root = { scientificActivity, internationalPublishing };

  const add = (path, label) => {
    const message = requiredFileMessage(label);
    if (!errorsByField[path]) errorsByField[path] = message;
    errors.push({
      code: "FILE_REQUIRED",
      field: path,
      message,
      hint: "يُرجى رفع ملف الإثبات (PDF أو JPG/PNG، بحد أقصى 100 ميجابايت).",
    });
  };

  for (const [path, label] of REQUIRED_ITEM_FILES) {
    const item = getByPath(root, path);
    if (!item || item.active !== true || hasItemFile(item)) continue;
    add(path, label);
  }

  const publishedWorks = Array.isArray(scientificActivity?.publishedWorks)
    ? scientificActivity.publishedWorks
    : [];
  publishedWorks.forEach((work, idx) => {
    if (!work || hasItemFile(work)) return;
    add(`scientificActivity.publishedWorks.${idx}`, `مؤلف علمي رقم ${idx + 1}`);
  });

  return { errors, errorsByField };
};

const normalizeTitleList = (value) =>
  (Array.isArray(value) ? value : value ? [value] : [])
    .map((title) => String(title || "").trim())
    .filter(Boolean);

const communityEntriesFromLegacyPositions = (positions) =>
  (Array.isArray(positions) ? positions : [])
    .map((position) => {
      const entry = {};
      const titles = normalizeTitleList(position?.title);
      if (titles.length > 0) entry.title = titles;
      if (hasText(position?.pdf)) entry.pdf = String(position.pdf).trim();
      return entry;
    })
    .filter((entry) => entry.title || entry.pdf);

const appendCommunityEntries = (scientificActivity, entries) => {
  if (entries.length === 0) return;
  scientificActivity.communityActivities = [
    ...(Array.isArray(scientificActivity.communityActivities)
      ? scientificActivity.communityActivities
      : []),
    ...entries,
  ];
};

// توافق مع الفرونت القديم: المناصب الإدارية بتتحوّل لأنشطة مجتمعية
const absorbLegacyAdministrativePositions = (scientificActivity) => {
  if (!scientificActivity || typeof scientificActivity !== "object") return;
  appendCommunityEntries(
    scientificActivity,
    communityEntriesFromLegacyPositions(scientificActivity.administrativePositions),
  );
  delete scientificActivity.administrativePositions;
};

// نفس التحويل للمناصب المخزّنة في طلب قديم قبل الحفظ
const absorbStoredAdministrativePositions = (application, scientificActivity) => {
  if (!scientificActivity) return;
  appendCommunityEntries(
    scientificActivity,
    communityEntriesFromLegacyPositions(application.scientificActivity?.administrativePositions),
  );
};

const mergeValidationResults = (...results) => ({
  errors: results.flatMap((result) => result.errors || []),
  errorsByField: Object.assign({}, ...results.map((result) => result.errorsByField || {})),
});

const defaultJudgeProgress = (judgeId) => ({
  judgeId,
  status: JUDGE_PROGRESS_STATUS.NOT_STARTED,
  startedAt: null,
  finishedAt: null,
});

// بيحافظ على تقدّم المحكّمين الحاليين، ويضيف الجديد، ويشيل اللي اتشالوا
const syncJudgeProgress = (application, judgeIds) => {
  const previous = new Map(
    (application.judgeProgress || []).map((item) => [
      String(item.judgeId?._id || item.judgeId),
      item,
    ]),
  );
  application.judgeProgress = judgeIds.map(
    (judgeId) => previous.get(String(judgeId)) || defaultJudgeProgress(judgeId),
  );
};

// كل المؤلفين لازم يكونوا من قائمة مؤلفين صاحب الطلب
const validateAuthorsBelongTo = async (entries, applicantId, applicantUser) => {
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

  const ownedDocs = await Author.find({
    _id: { $in: [...referencedIds] },
    owner: applicantId,
  })
    .select("_id email")
    .lean();
  const owned = new Set(ownedDocs.map((doc) => String(doc._id)));

  // مقدّم الطلب لا يُخزَّن ضمن المؤلفين؛ يُعاد أولًا وقت القراءة.
  const applicantEmail = String(applicantUser?.email || "").toLowerCase();
  if (applicantEmail) {
    const applicantAuthorIds = new Set(
      ownedDocs
        .filter((doc) => String(doc.email || "").toLowerCase() === applicantEmail)
        .map((doc) => String(doc._id)),
    );
    if (applicantAuthorIds.size > 0) {
      for (const entry of entries) {
        if (Array.isArray(entry.researchAuthors)) {
          entry.researchAuthors = entry.researchAuthors.filter(
            (id) => !applicantAuthorIds.has(String(id)),
          );
        }
      }
    }
  }

  const missing = new Set([...referencedIds].filter((id) => !owned.has(id)));
  if (missing.size === 0) return { errors, errorsByField };

  entries.forEach((entry, idx) => {
    const hasMissing = (entry.researchAuthors || []).some((authorId) =>
      missing.has(String(authorId || "").trim()),
    );
    if (!hasMissing) return;

    const field = entryPath(idx, "researchAuthors");
    errorsByField[field] = GLOBAL_ERRORS.AUTHOR_NOT_OWNED.message;
    errors.push({
      code: "AUTHOR_NOT_OWNED",
      field,
      message: GLOBAL_ERRORS.AUTHOR_NOT_OWNED.message,
      hint: "يُرجى إضافة المؤلف إلى قائمتك أولًا ثم اختياره من القائمة.",
    });
  });

  return { errors, errorsByField };
};

// ───────── 9) ملفات عناصر الأنشطة (pdf__ / image__) ─────────

// بيحط روابط الملفات المرفوعة جوه الـ body ويرجّع الروابط المستخدمة
const applyItemFiles = (body, uploadedFiles) => {
  const usedUrls = new Set();

  for (const file of uploadedFiles) {
    const match = /^(pdf|image)__(.+)$/.exec(file.fieldname);
    // الواجهة الأمامية ترسل ملف الإثبات باسم <مسار العنصر>[proof] — نعامله كـ pdf
    const proofMatch = match ? null : /^(.+)\[proof\]$/.exec(file.fieldname);
    if (!match && !proofMatch) continue;
    const field = match ? match[1] : "pdf";
    const rawPath = match ? match[2] : proofMatch[1];
    // الواجهة ترسل المسار بأقواس مربعة؛ القديم كان بنقطتين — نوحّدهما.
    const itemPath = normalizeItemFieldPath(rawPath);

    const segments = splitPath(itemPath);
    if (!ITEM_FILE_ROOTS.has(segments[0])) continue;
    if (segments.some((segment) => UNSAFE_PATH_SEGMENTS.has(segment))) continue;

    const url = fileToUrl(file);
    const current = getByPath(body, itemPath);

    if (current && typeof current === "object") {
      current[field] = url;
      usedUrls.add(url);
      continue;
    }

    if (isIndexSegment(segments[segments.length - 1])) continue;

    setByPath(body, itemPath, { [field]: url });
    usedUrls.add(url);
  }

  return usedUrls;
};

// بيظبّط مستندات Attachment لعناصر الأنشطة، ويرجّع الروابط اللي لازم تتمسح من الـ disk
const syncItemAttachmentDocs = async (application, uploadedFiles, uploadedBy, { isNew = false } = {}) => {
  const data = application.toObject({ flattenMaps: true });
  const refs = collectItemFileRefs(data.scientificActivity, data.internationalPublishing);

  const uploadedByUrl = new Map(uploadedFiles.map((file) => [fileToUrl(file), file]));
  const existing = isNew
    ? []
    : await Attachment.find({ applicationId: application._id, journalEntryId: null }).lean();

  // لو العنصر لسه من غير _id بنستخدم الرابط كهوية بديلة
  const keyOf = (ref) =>
    `${ref.itemType}|${ref.itemId ? String(ref.itemId) : `url:${ref.url}`}|${ref.category}`;
  const existingByKey = new Map(existing.map((att) => [keyOf(att), att]));
  const expectedKeys = new Set(refs.map(keyOf));
  const urlsToUnlink = [];
  const operations = [];

  for (const ref of refs) {
    const file = uploadedByUrl.get(ref.url);
    if (!file) continue;
    const previous = existingByKey.get(keyOf(ref));
    if (previous && previous.url !== ref.url) urlsToUnlink.push(previous.url);

    operations.push({
      updateOne: {
        filter: {
          applicationId: application._id,
          journalEntryId: null,
          itemType: ref.itemType,
          category: ref.category,
          ...(ref.itemId ? { itemId: ref.itemId } : { url: ref.url }),
        },
        update: {
          $set: {
            url: ref.url,
            fileName: file.filename,
            originalName: file.originalname,
            label: file.attachmentLabel || null,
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

// نسخة احتياطية من الطلب والمرفقات قبل التعديل + دالة استرجاع
const createRestorer = (application) => {
  const appSnapshot = application.toObject();
  const attachmentSnapshot = Attachment.find({ applicationId: application._id })
    .lean()
    .exec()
    .catch((err) => {
      log.error("application.update.snapshot", {
        applicationId: application._id,
        message: err.message,
      });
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
      log.error("application.update.restore", {
        applicationId: application._id,
        message: err.message,
      });
    }

    const attachments = await attachmentSnapshot;
    if (!attachments) return;
    try {
      await Attachment.deleteMany({ applicationId: application._id });
      if (attachments.length) await Attachment.insertMany(attachments);
    } catch (err) {
      log.error("application.update.restoreAttachments", {
        applicationId: application._id,
        message: err.message,
      });
    }
  };
};

/*
 * بيقارن الأبحاث الجديدة بالقديمة ويطلّع خطة:
 *  - معاه _id موجود: يتربط بنظيره | من غير _id: يتربط بالقديم في نفس الترتيب
 *  - ملوش نظير: جديد (isNew) | قديم ملوش نظير: محذوف (removedEntries)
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

    // مفتاح "remove" بيتقبل منسّف (بدون نقطة) أو بالاسم الخام
    const removedKeys = new Set();
    for (const [rawKey, value] of Object.entries(entry.attachments || {})) {
      if (value !== "remove") continue;
      const key = sanitizeAttachmentKey(rawKey);
      if (key) removedKeys.add(key);
      removedKeys.add(String(rawKey).trim());
    }
    for (const key of removedKeys) delete finalAttachments[key];

    Object.assign(finalAttachments, researchAttachmentsFromFiles(filesByEntry.get(idx)));

    const base = oldEntry ? omit(oldEntry.toObject(), ["attachments"]) : {};

    return {
      _id: oldEntry?._id,
      doc: { ...base, ...omit(entry, SERVER_MANAGED_ENTRY_FIELDS) },
      finalAttachments,
      oldAttachments,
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

/*
 * بيزامن Attachment collection مع entry.attachments (المصدر الأساسي):
 *  - كل ملف ليه document (upsert)
 *  - document فئته مبقتش موجودة بيتمسح، ومرفقات الأبحاث المحذوفة كمان
 */
const syncResearchAttachmentsFromEntries = async (
  application,
  uploadedFiles,
  uploadedBy,
  removedEntries = [],
) => {
  const filesByUrl = new Map(uploadedFiles.map((f) => [fileToUrl(f), f]));
  const operations = [];
  const staleFilters = [];

  for (const entry of application.internationalResearchEvaluation) {
    const attachments = getAttachmentsObj(entry.attachments);

    for (const [category, url] of Object.entries(attachments)) {
      if (!url || url === "remove") continue;
      const file = filesByUrl.get(url);

      const update = {
        $set: {
          url,
          uploadedBy,
          applicationId: application._id,
          journalEntryId: entry._id,
          category,
          ...(file
            ? {
                fileName: file.filename,
                originalName: file.originalname,
                label: file.attachmentLabel || null,
                mimeType: file.mimetype,
              }
            : {}),
        },
      };
      // ملف قديم مش مرفوع في الطلب ده: اسم ونوع افتراضيين عند الإنشاء بس
      if (!file) {
        const storedName = String(url).split("/").pop();
        update.$setOnInsert = {
          fileName: storedName,
          originalName: storedName,
          label: null,
          mimeType: guessMimeType(url),
        };
      }

      operations.push({
        updateOne: {
          filter: { applicationId: application._id, journalEntryId: entry._id, category },
          update,
          upsert: true,
        },
      });
    }

    staleFilters.push({
      journalEntryId: entry._id,
      category: { $nin: Object.keys(attachments) },
    });
  }

  if (removedEntries.length > 0) {
    staleFilters.push({ journalEntryId: { $in: removedEntries.map((e) => e._id) } });
  }
  if (staleFilters.length > 0) {
    operations.push({
      deleteMany: { filter: { applicationId: application._id, $or: staleFilters } },
    });
  }

  if (operations.length > 0) await Attachment.bulkWrite(operations);
};

// ───────── 11) إنشاء وتعديل وحذف الطلب ─────────

// لو الـ rollback نفسه فشل بنسجّل ده عشان يتنضّف يدويًا
const rollbackApplication = async (applicationId) => {
  const results = await Promise.allSettled([
    Application.deleteOne({ _id: applicationId }),
    Attachment.deleteMany({ applicationId }),
  ]);
  results.forEach((result) => {
    if (result.status === "rejected") {
      log.error("application.create.rollback", {
        applicationId,
        message: result.reason?.message,
      });
    }
  });
};

const createApplication = async (req, res, next) => {
  const uploadedFiles = getRequestFiles(req);
  let application = null;
  let persisted = false;

  // أي رفض في الإنشاء/التعديل بيتسجّل warn بسطر واحد (كود الرفض + سياق آمن)
  const stop = (statusCode, code, extra) => {
    log.warn("application.create", {
      code,
      statusCode,
      actorId: getRequesterId(req),
      files: uploadedFiles.length,
    });
    discardUploadsLater(uploadedFiles);
    return fail(res, statusCode, code, extra);
  };

  try {
    const { awardId, internationalResearchEvaluation } = req.body;
    const status = req.body.status || STATUS.DRAFT;
    const isPending = status === STATUS.PENDING;
    const applicantId = getRequesterId(req);

    if (!isValidId(awardId)) return stop(400, "INVALID_ID");
    if (![STATUS.DRAFT, STATUS.PENDING].includes(status)) {
      return stop(400, "INVALID_STATUS");
    }

    // الجائزة بتتجلب بالتوازي مع تجهيز الملفات (عناوين النوع والفئة للتقديم بس)
    const awardPromise = getAward(awardId, { withTitles: isPending });
    awardPromise.catch(() => {});

    // معرّف الطلب يتولّد قبل الملفات عشان كل اسم يبقى مرتبط بالطلب من أول رفعة.
    const draftId = new Application()._id;
    await renameUploadedFiles(uploadedFiles, { applicationId: draftId });
    const filesByEntry = groupResearchFilesByIndex(uploadedFiles);
    const itemUsedUrls = applyItemFiles(req.body, uploadedFiles);

    // لازم بعد applyItemFiles: ممكن تنشئ العنصر لو مش موجود في الـ body
    const { internationalPublishing, scientificActivity } = req.body;
    absorbLegacyAdministrativePositions(scientificActivity);

    const entries = (
      Array.isArray(internationalResearchEvaluation) ? internationalResearchEvaluation : []
    ).map((entry, idx) => ({
      ...omit(entry, SERVER_MANAGED_ENTRY_FIELDS),
      attachments: researchAttachmentsFromFiles(filesByEntry.get(idx)),
    }));

    // بحث المجلس: يُحفظ بنفس أسلوب البحث الدولي (بدون sync مرفقات منفصل)
    const councilEntries = (
      Array.isArray(req.body.councilApprovedResearch) ? req.body.councilApprovedResearch : []
    ).map((entry) => ({
      ...omit(entry, SERVER_MANAGED_ENTRY_FIELDS),
      attachments: getAttachmentsObj(entry.attachments),
    }));

    // فحص المؤلفين بالتوازي (وخطؤه بيطلع عند الـ await تحت)
    const authorsPromise = Promise.all([
      validateAuthorsBelongTo(entries, applicantId, req.user),
      validateAuthorsBelongTo(councilEntries, applicantId, req.user),
    ]).then(mergeValidationResults);
    authorsPromise.catch(() => {});

    const award = await awardPromise;
    if (!award) return stop(404, "AWARD_NOT_FOUND");
    if (award.status !== AWARD_OPEN_STATUS) return stop(400, "AWARD_NOT_OPEN");

    const validationChecks = [
      validatePendingApplicationData(entries, {
        mode: validationModeFor(status),
        requireNonEmpty: false,
      }),
      validatePendingApplicationData(councilEntries, {
        mode: validationModeFor(status),
        arrayName: "councilApprovedResearch",
        requireNonEmpty: false,
      }),
    ];
    // لازم بحث واحد على الأقل في أي من القائمتين عند التقديم
    if (
      VALIDATION_MODES[validationModeFor(status)].requireRequiredFields &&
      entries.length + councilEntries.length === 0
    ) {
      validationChecks.push({
        errors: [
          {
            code: "AT_LEAST_ONE_ENTRY",
            field: "internationalResearchEvaluation",
            message: "يجب إضافة بحث واحد على الأقل",
            hint: "يُرجى إضافة بحث واحد على الأقل قبل تقديم الطلب.",
          },
        ],
        errorsByField: {
          internationalResearchEvaluation: "يجب إضافة بحث واحد على الأقل",
        },
      });
    }
    if (isPending) {
      validationChecks.push(
        validateRequiredActivityFiles(scientificActivity, internationalPublishing),
        validateAdministrativePositions(scientificActivity),
      );
    }
    const validation = mergeValidationResults(...validationChecks);
    if (validation.errors.length > 0) {
      return stop(400, "INCOMPLETE_PENDING", validation);
    }

    const authorsCheck = await authorsPromise;
    if (authorsCheck.errors.length > 0) {
      return stop(400, "INCOMPLETE_PENDING", authorsCheck);
    }

    application = new Application({
      _id: draftId,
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
      councilApprovedResearch: councilEntries,
    });
    await application.save();
    persisted = true;

    await settleAll([
      syncResearchAttachmentsFromEntries(application, uploadedFiles, applicantId),
      uploadedFiles.length > 0
        ? syncItemAttachmentDocs(application, uploadedFiles, applicantId, { isNew: true })
        : null,
    ]);

    // الرقم المرجعي بعد ما كل حاجة تنجح (عشان مفيش أرقام ضايعة)
    if (isPending) await issueReferenceCode(application, award);

    discardUnusedUploads(
      uploadedFiles,
      new Set([...itemUsedUrls, ...entries.flatMap((e) => Object.values(e.attachments))]),
    );
    await saveSuggestedGrades(application);

    if (isPending) {
      const brief = briefOf(application);
      notifyInBackground("createApplication", () => notifyAdminsOfNewApplication(brief, award));
    }

    log.info(isPending ? "application.submit" : "application.draft-save", {
      applicationId: application._id,
      actorId: applicantId,
      awardId,
      status,
      researches: entries.length + councilEntries.length,
      files: uploadedFiles.length,
    });
    return sendApplication(res, application, { statusCode: 201, viewer: req.user });
  } catch (err) {
    // أي فشل بعد الحفظ: نمسح الطلب ومرفقاته
    if (persisted) await rollbackApplication(application._id);
    discardUploadsLater(uploadedFiles);
    return handleError(err, res, next);
  }
};

const updateApplication = async (req, res, next) => {
  const uploadedFiles = getRequestFiles(req);
  const application = req._existingApplication;

  const stop = (statusCode, code, extra) => {
    log.warn("application.update", {
      code,
      statusCode,
      applicationId: application?._id,
      actorId: getRequesterId(req),
      files: uploadedFiles.length,
    });
    discardUploadsLater(uploadedFiles);
    return fail(res, statusCode, code, extra);
  };

  // الـ middleware اللي قبلنا لازم يكون حمّل الطلب
  if (!application) return stop(404, "APPLICATION_NOT_FOUND");

  try {
    const { status: requestedStatus, internationalResearchEvaluation: incomingEntries } = req.body;
    const requesterId = getRequesterId(req);
    const privileged = isPrivileged(req.user.role);
    const isOwner = isOwnerOf(application, requesterId);
    const isReviewer = req.user.role === "judge" && isAssignedJudge(application, requesterId);
    const previousStatus = application.status;
    const roleKey = roleAwareStatuses ? humanStatusRoleOf(req.user.role) : "applicant";
    const privilegedStatusChange = roleAwareStatuses && roleKey !== "applicant";

    const canEditAnyStatus = privileged || isReviewer;
    const isSubmission = previousStatus === STATUS.DRAFT && requestedStatus === STATUS.PENDING;
    const statusChanged = Boolean(requestedStatus && requestedStatus !== previousStatus);

    // --- الصلاحيات ---
    if (!isOwner && !canEditAnyStatus) return stop(403, "FORBIDDEN_EDIT");

    // المسودة والتقديم لصاحب الطلب فقط
    if (previousStatus === STATUS.DRAFT && !isOwner) return stop(403, "FORBIDDEN_EDIT");

    if (!canEditAnyStatus && !isEditableStatus(previousStatus)) {
      return stop(403, "CANNOT_EDIT_AFTER_REVIEW");
    }

    // --- الحالة ---
    if (requestedStatus === STATUS.DRAFT && previousStatus !== STATUS.DRAFT) {
      return stop(400, "CANNOT_REVERT_DRAFT");
    }
    if (statusChanged) {
      // المتقدّم لا يملك سوى مسودة → معلّق؛ أي محاولة لتجاوز ذلك امتياز غير مسموح.
      if (!privilegedStatusChange && !isSubmission) {
        return stop(400, "CANNOT_CHANGE_STATUS_HERE");
      }
      if (
        privilegedStatusChange &&
        !canTransitionHumanStatus(req.user.role, previousStatus, requestedStatus)
      ) {
        return stop(400, "INVALID_STATUS");
      }
    }

    // الجائزة بتتجلب بالتوازي مع تجهيز الملفات (للتقديم بس)
    let awardPromise = null;
    if (isSubmission) {
      awardPromise = getAward(application.awardId, { withTitles: true });
      awardPromise.catch(() => {});
    }

    // --- خطة التعديل ---
    await renameUploadedFiles(uploadedFiles, {
      applicationCode: application.referenceCode,
      applicationId: application._id,
    });
    const filesByEntry = groupResearchFilesByIndex(uploadedFiles);
    const itemUsedUrls = applyItemFiles(req.body, uploadedFiles);

    let award = null;
    if (awardPromise) {
      award = await awardPromise;
      if (!award) return stop(404, "AWARD_NOT_FOUND");
      if (award.status !== AWARD_OPEN_STATUS) return stop(400, "AWARD_NOT_OPEN");
    }

    const incomingAdministrativePositions = Array.isArray(
      req.body.scientificActivity?.administrativePositions,
    )
      ? req.body.scientificActivity.administrativePositions
      : [];
    absorbLegacyAdministrativePositions(req.body.scientificActivity);
    if (req.body.scientificActivity && incomingAdministrativePositions.length === 0) {
      absorbStoredAdministrativePositions(application, req.body.scientificActivity);
    }
    const hasEntries = Array.isArray(incomingEntries);
    const touchesItems =
      req.body.internationalPublishing !== undefined || req.body.scientificActivity !== undefined;

    const restore = hasEntries || touchesItems ? createRestorer(application) : null;
    const plan = hasEntries ? prepareEntries(application, incomingEntries, filesByEntry) : null;

    // بحث المجلس: تحديث (بدون sync مرفقات منفصل)
    if (Array.isArray(req.body.councilApprovedResearch)) {
      const incomingCouncil = req.body.councilApprovedResearch;
      const oldCouncil = Array.isArray(application.councilApprovedResearch)
        ? application.councilApprovedResearch
        : [];
      application.councilApprovedResearch = incomingCouncil.map((entry, idx) => {
        const oldEntry = entry._id
          ? oldCouncil.find((e) => String(e._id) === String(entry._id))
          : oldCouncil[idx];
        const attachments = oldEntry ? getAttachmentsObj(oldEntry.attachments) : {};
        return {
          ...(oldEntry && typeof oldEntry.toObject === "function"
            ? omit(oldEntry.toObject(), ["attachments"])
            : oldEntry
            ? omit(oldEntry, ["attachments"])
            : {}),
          ...omit(entry, SERVER_MANAGED_ENTRY_FIELDS),
          attachments,
        };
      });
    }

    // --- تطبيق التعديلات في الذاكرة ---
    if (plan) application.internationalResearchEvaluation = plan.entries.map(toEntryPayload);

    for (const field of ["internationalPublishing", "scientificActivity"]) {
      if (req.body[field] === undefined) continue;
      mergeItemFiles(application[field]?.toObject?.() ?? application[field], req.body[field]);
      application[field] = req.body[field];
    }

    if (requestedStatus) application.status = requestedStatus;
    if (isSubmission || (privilegedStatusChange && statusChanged)) {
      application.statusHistory ??= [];
      application.statusHistory.push({
        from: previousStatus,
        to: requestedStatus,
        changedBy: requesterId,
      });
    }

    // --- فحوصات البيانات ---
    if (hasEntries || isSubmission) {
      const authorsCheck = mergeValidationResults(
        ...(await Promise.all([
          validateAuthorsBelongTo(
            application.internationalResearchEvaluation,
            application.applicantId,
            req.user,
          ),
          validateAuthorsBelongTo(
            application.councilApprovedResearch,
            application.applicantId,
            req.user,
          ),
        ])),
      );
      if (authorsCheck.errors.length > 0) {
        return stop(400, "INCOMPLETE_PENDING", authorsCheck);
      }
    }

    // المتقدّم يُفحص عند التقديم/تعديل معلّق، والحكّم/الإدارة لا يُفحصون
    // على تعديلاتهم المعتادة؛ تعديل بيانات الأبحاث وحده يُخضعهم للفحص الكامل.
    const touchesResearchData =
      hasEntries || Array.isArray(req.body.councilApprovedResearch);
    const validationMode = roleAwareStatuses
      ? roleKey === "applicant" || (touchesResearchData && application.status !== STATUS.DRAFT)
        ? "submit"
        : "draft"
      : validationModeFor(application.status);
    const checks = [
      validatePendingApplicationData(application.internationalResearchEvaluation, {
        mode: validationMode,
        arrayName: "internationalResearchEvaluation",
        requireNonEmpty: false,
      }),
      validatePendingApplicationData(application.councilApprovedResearch, {
        mode: validationMode,
        arrayName: "councilApprovedResearch",
        requireNonEmpty: false,
      }),
    ];
    // نفس شرط الإنشاء: بحث واحد على الأقل في أي من القائمتين
    if (
      VALIDATION_MODES[validationMode].requireRequiredFields &&
      (application.internationalResearchEvaluation?.length || 0) +
        (application.councilApprovedResearch?.length || 0) ===
        0
    ) {
      checks.push({
        errors: [
          {
            code: "AT_LEAST_ONE_ENTRY",
            field: "internationalResearchEvaluation",
            message: "يجب إضافة بحث واحد على الأقل",
            hint: "يُرجى إضافة بحث واحد على الأقل قبل تقديم الطلب.",
          },
        ],
        errorsByField: {
          internationalResearchEvaluation: "يجب إضافة بحث واحد على الأقل",
        },
      });
    }
    if (validationMode === "submit" && (touchesItems || isSubmission)) {
      checks.push(
        validateRequiredActivityFiles(
          application.scientificActivity,
          application.internationalPublishing,
        ),
        validateAdministrativePositions(application.scientificActivity),
      );
    }
    const validation = mergeValidationResults(...checks);
    if (validation.errors.length > 0) {
      return stop(400, "INCOMPLETE_PENDING", validation);
    }

    await application.save();

    // --- المرفقات والرقم المرجعي (ولو فشلت نرجّع النسخة الاحتياطية) ---
    let itemUrlsToUnlink = [];
    try {
      const researchSync =
        plan || isSubmission
          ? syncResearchAttachmentsFromEntries(
              application,
              uploadedFiles,
              requesterId,
              plan?.removedEntries || [],
            )
          : null;
      const itemSync =
        touchesItems || uploadedFiles.length > 0
          ? syncItemAttachmentDocs(application, uploadedFiles, requesterId)
          : null;
      const [, itemUrls] = await settleAll([researchSync, itemSync]);
      itemUrlsToUnlink = itemUrls || [];

      if (application.status === STATUS.PENDING && !application.referenceCode) {
        award ??= await getAward(application.awardId, { withTitles: true });
        await issueReferenceCode(application, award);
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

    // ── الاسم النظيف بعد الاستبدال ──
    // رفعة جديدة على خانة عليها ملف قديم بياخد لاحقة (-2/-3) وقت إعادة التسمية
    // لأن القديم كان لسه موجودًا. بعد حذف القديم نرجّع الملف الجديد لاسمه النظيف
    // ونحدّث الروابط في المستند وسجلات المرفقات — الخانة بتفضل بملف واحد باسم ثابت.
    try {
      const cleanNameMap = await restoreCleanFileNames({
        files: uploadedFiles,
        applicationCode: application.referenceCode,
        applicationId: application._id,
        freedUrls: [...(plan?.filesToDelete || []), ...itemUrlsToUnlink],
      });
      if (cleanNameMap.size > 0) {
        const urlMap = new Map(
          [...cleanNameMap.entries()].map(([oldUrl, changed]) => [oldUrl, changed.newUrl]),
        );
        replaceUrlsInApplication(application, urlMap);
        await application.save();
        await Attachment.bulkWrite(
          [...cleanNameMap.entries()].map(([oldUrl, changed]) => ({
            updateOne: {
              filter: { applicationId: application._id, url: oldUrl },
              update: { $set: { url: changed.newUrl, fileName: changed.fileName } },
            },
          })),
          { ordered: false },
        );
        log.info("application.files.cleanNames", {
          applicationId: application._id,
          renamed: cleanNameMap.size,
        });
      }
    } catch (err) {
      // فشل إرجاع الاسم النظيف مش بيوقف التعديل — الملف شغال باسمه الحالي
      log.error("application.files.cleanNames", {
        applicationId: application._id,
        message: err?.message,
      });
    }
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

    log.info(
      justSubmitted
        ? "application.submit"
        : wasDraft
          ? "application.draft-save"
          : "application.edit",
      {
        applicationId: application._id,
        actorId: requesterId,
        status: application.status,
        previousStatus,
        addedResearches: addedEntries,
        files: uploadedFiles.length,
      },
    );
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
    if (!isOwner && !privileged) {
      log.warn("application.delete", {
        code: "FORBIDDEN_DELETE",
        applicationId: application._id,
        actorId: getRequesterId(req),
      });
      return fail(res, 403, "FORBIDDEN_DELETE");
    }
    if (isOwner && !privileged && application.status !== STATUS.DRAFT) {
      log.warn("application.delete", {
        code: "FORBIDDEN_DELETE_SUBMITTED",
        applicationId: application._id,
        actorId: getRequesterId(req),
        status: application.status,
      });
      return fail(res, 403, "FORBIDDEN_DELETE_SUBMITTED");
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

    // يجب أن يكتمل تنظيف قاعدة البيانات قبل إرسال الرد، حتى لا تترك سجلات يتيمة
    // عند إيقاف الخادم أو فشل عملية لاحقة. حذف ملفات القرص يتم في الخلفية.
    await settleAll([
      Attachment.deleteMany({ applicationId: application._id }),
      Grades.deleteMany({ application: application._id }),
      Evaluation.deleteMany({ application: application._id }),
    ]);
    unlinkFilesLater([...urlsToDelete]);

    log.info("application.delete", {
      applicationId: application._id,
      actorId: getRequesterId(req),
      status: application.status,
      attachments: attachments.length,
    });
    return ok(res, undefined, 200, { message: "تم حذف الطلب وكل الملفات المرتبطة به" });
  } catch (err) {
    return handleError(err, res, next);
  }
};

const deleteResearchEntry = async (req, res, next) => {
  try {
    if (!isValidId(req.params.research_id)) return fail(res, 400, "INVALID_ID");

    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    const privileged = isPrivileged(req.user.role);
    const isOwner = isOwnerOf(application, getRequesterId(req));
    if (!isOwner && !privileged) {
      log.warn("application.research-delete", {
        code: "FORBIDDEN_DELETE_ENTRY",
        applicationId: application._id,
        actorId: getRequesterId(req),
      });
      return fail(res, 403, "FORBIDDEN_DELETE_ENTRY");
    }

    const entry = application.internationalResearchEvaluation.id(req.params.research_id);
    const councilEntry = entry
      ? null
      : application.councilApprovedResearch.id(req.params.research_id);
    if (!entry && !councilEntry) return fail(res, 404, "ENTRY_NOT_FOUND");

    if (!privileged && !isEditableStatus(application.status)) {
      log.warn("application.research-delete", {
        code: "CANNOT_DELETE_ENTRY_AFTER_REVIEW",
        applicationId: application._id,
        actorId: getRequesterId(req),
        status: application.status,
      });
      return fail(res, 403, "CANNOT_DELETE_ENTRY_AFTER_REVIEW");
    }

    // يُمنع حذف آخر بحث متبقٍ في الطلب المُقدَّم، سواء كان بحثًا دوليًا
    // أو بحثًا معتمدًا من المجلس (كان الاستثناء السابق يسمح بحذف الأخير).
    const remainingEntries =
      application.internationalResearchEvaluation.length +
      application.councilApprovedResearch.length;
    if (application.status !== STATUS.DRAFT && remainingEntries <= 1) {
      log.warn("application.research-delete", {
        code: "CANNOT_DELETE_LAST_ENTRY",
        applicationId: application._id,
        actorId: getRequesterId(req),
        status: application.status,
      });
      return fail(res, 400, "CANNOT_DELETE_LAST_ENTRY");
    }

    const entryId = entry?._id || councilEntry._id;
    const urlsToDelete = Object.values(
      getAttachmentsObj((entry || councilEntry).attachments),
    );

    if (entry) application.internationalResearchEvaluation.pull(entryId);
    else application.councilApprovedResearch.pull(entryId);
    await application.save();
    await saveSuggestedGrades(application);

    runInBackground("deleteResearchEntry: فشل تنظيف المرفقات", () =>
      Attachment.deleteMany({ applicationId: application._id, journalEntryId: entryId }),
    );
    unlinkFilesLater(urlsToDelete);

    log.info("application.research-delete", {
      applicationId: application._id,
      actorId: getRequesterId(req),
      researchId: entryId,
      files: urlsToDelete.length,
    });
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
    if (!isValidId(id)) return fail(res, 400, "INVALID_ID");

    // lean + الطلب والمرفقات بالتوازي (من غير بناء mongoose document)
    const [application, attachmentDocs] = await Promise.all([
      Application.findById(id)
        .populate("awardId")
        .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS))
        .populate(judgePopulate(JUDGE_PROFILE_FIELDS))
        .populate(researchAuthorsPopulate())
        .populate(councilAuthorsPopulate())
        .lean(),
      getAttachmentDocs([id]),
    ]);

    if (!application) return fail(res, 404, "APPLICATION_NOT_FOUND");
    if (!canViewApplication(application, req.user)) return fail(res, 403, "FORBIDDEN_VIEW");

    return ok(res, shapeApplication(application, attachmentDocs, req.user));
  } catch (err) {
    return handleError(err, res, next);
  }
};

const getAllApplications = async (req, res, next) => {
  try {
    const pagination = paginationOf(req);
    const { applications, total } = await listApplicationsWithTotal(
      { status: { $ne: STATUS.DRAFT } },
      { withJudges: true, pagination, slim: true },
    );
    return ok(
      res,
      await toApiApplications(applications, req.user, { withAttachments: false }),
      200,
      paginationExtra(pagination, total),
    );
  } catch (err) {
    return next(err);
  }
};

const getJudgeApplications = async (req, res, next) => {
  try {
    const pagination = paginationOf(req);
    const { applications, total } = await listApplicationsWithTotal(
      {
        judgmentIds: getRequesterId(req),
        status: { $ne: STATUS.DRAFT },
      },
      { pagination, slim: true },
    );
    return ok(
      res,
      await toApiApplications(applications, req.user, { withAttachments: false }),
      200,
      paginationExtra(pagination, total),
    );
  } catch (err) {
    return next(err);
  }
};

// صاحب الحساب يشوف كل حاجة، والإدارة من غير المسودات
const getApplicationByUserId = async (req, res, next) => {
  try {
    const requesterId = getRequesterId(req);
    const targetUserId = req.params.userId || requesterId;

    if (!isValidId(targetUserId)) return fail(res, 400, "INVALID_ID");

    const isOwner = targetUserId === requesterId;
    if (!isOwner && !isPrivileged(req.user.role)) {
      return fail(res, 403, "FORBIDDEN_VIEW_USER");
    }

    const filter = { applicantId: targetUserId };
    if (!isOwner) filter.status = { $ne: STATUS.DRAFT };

    const pagination = paginationOf(req);
    const { applications, total } = await listApplicationsWithTotal(filter, {
      pagination,
      slim: true,
    });
    return ok(
      res,
      await toApiApplications(applications, req.user, { withAttachments: false }),
      200,
      paginationExtra(pagination, total),
    );
  } catch (err) {
    return next(err);
  }
};

// ───────── 13) المراجعة: المحكّمين وحالة الطلب ─────────

const assignJudgers = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    if (application.status === STATUS.DRAFT) return fail(res, 400, "CANNOT_ASSIGN_ON_DRAFT");

    const { judgeIds, reason } = req.body;
    if (!Array.isArray(judgeIds)) return fail(res, 400, "INVALID_JUDGES_LIST");

    const uniqueJudgeIds = [...new Set(judgeIds.map(String))];
    if (!uniqueJudgeIds.every(isValidId)) return fail(res, 400, "INVALID_ID");
    if (uniqueJudgeIds.includes(String(application.applicantId))) {
      return fail(res, 400, "CANNOT_ASSIGN_APPLICANT");
    }

    // من محكّم واحد إلى JUDGES_COUNT محكّمين نشطين
    if (uniqueJudgeIds.length < 1 || uniqueJudgeIds.length > JUDGES_COUNT) {
      const message = GLOBAL_ERRORS.JUDGES_COUNT_INVALID?.message;
      return fail(res, 400, "JUDGES_COUNT_INVALID", {
        errors: [
          {
            code: "JUDGES_COUNT_INVALID",
            field: "judgeIds",
            message,
            hint: FORM_HINTS.judgeIds,
          },
        ],
        errorsByField: { judgeIds: message },
      });
    }

    const judgesCount = await User.countDocuments({
      _id: { $in: uniqueJudgeIds },
      role: "judge",
      isActive: true,
    });
    if (judgesCount !== uniqueJudgeIds.length) return fail(res, 400, "INVALID_JUDGES");

    const previousJudges = new Set(application.judgmentIds.map(String));
    const newlyAssigned = uniqueJudgeIds.filter((id) => !previousJudges.has(id));
    // أي محكّم كان معيّن ومبقاش في القائمة الجديدة (استبدال أو إزالة)
    const replacedJudgeIds = [...previousJudges].filter((id) => !uniqueJudgeIds.includes(id));

    if (replacedJudgeIds.length > 0 && !hasText(reason)) {
      const message = GLOBAL_ERRORS.REPLACEMENT_REASON_REQUIRED?.message;
      log.warn("application.judgers-assign", {
        code: "REPLACEMENT_REASON_REQUIRED",
        applicationId: application._id,
        actorId: getRequesterId(req),
        replacedJudges: replacedJudgeIds.length,
      });
      return fail(res, 400, "REPLACEMENT_REASON_REQUIRED", {
        errors: [
          {
            code: "REPLACEMENT_REASON_REQUIRED",
            field: "reason",
            message,
            hint: FORM_HINTS.replacementReason,
          },
        ],
        errorsByField: { reason: message },
      });
    }

    application.judgmentIds = uniqueJudgeIds;
    if (replacedJudgeIds.length > 0) {
      const replacedBy = getRequesterId(req);
      const replacedAt = new Date();
      const history = Array.isArray(application.replacedJudges)
        ? application.replacedJudges
        : [];
      replacedJudgeIds.forEach((judgeId) => {
        history.push({ judge: judgeId, replacedAt, replacedBy, reason: reason || null });
      });
      application.replacedJudges = history;

      // تقييم المستبدَل يتحوّل لـ«مستبدل» عشان ميدخلش في المتوسط
      await Evaluation.updateMany(
        { application: application._id, judgmentId: { $in: replacedJudgeIds } },
        { $set: { statusOfJudgment: "مستبدل" } },
      );
    }
    syncJudgeProgress(application, uniqueJudgeIds);
    await application.save();

    // تغيير المحكّمين ممكن يغيّر الدرجات المقترحة
    await saveSuggestedGrades(application);

    log.info("application.judgers-assign", {
      applicationId: application._id,
      actorId: getRequesterId(req),
      judges: uniqueJudgeIds.length,
      newlyAssigned: newlyAssigned.length,
      replacedJudges: replacedJudgeIds.length,
    });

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

const findJudgeProgress = (application, judgeId) =>
  (application.judgeProgress || []).find(
    (item) => String(item.judgeId?._id || item.judgeId) === judgeId,
  );

const ensureJudgeProgress = (application, judgeId) => {
  const existing = findJudgeProgress(application, judgeId);
  if (existing) return existing;

  application.judgeProgress.push(defaultJudgeProgress(judgeId));
  return application.judgeProgress[application.judgeProgress.length - 1];
};

const startJudging = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    const judgeId = getRequesterId(req);
    if (!isAssignedJudge(application, judgeId)) return fail(res, 403, "NOT_ASSIGNED_JUDGE");
    if (application.status === STATUS.DRAFT) return fail(res, 400, "CANNOT_JUDGE_DRAFT");

    const progress = ensureJudgeProgress(application, judgeId);
    if (progress.status === JUDGE_PROGRESS_STATUS.FINISHED) {
      log.warn("application.judging-start", {
        code: "JUDGING_ALREADY_FINISHED",
        applicationId: application._id,
        actorId: judgeId,
      });
      return fail(res, 400, "JUDGING_ALREADY_FINISHED");
    }
    if (progress.status === JUDGE_PROGRESS_STATUS.STARTED) {
      log.warn("application.judging-start", {
        code: "JUDGING_ALREADY_STARTED",
        applicationId: application._id,
        actorId: judgeId,
      });
      return fail(res, 400, "JUDGING_ALREADY_STARTED");
    }

    progress.status = JUDGE_PROGRESS_STATUS.STARTED;
    progress.startedAt = new Date();
    await application.save();

    log.info("application.judging-start", {
      applicationId: application._id,
      actorId: judgeId,
    });
    return sendApplication(res, application, { viewer: req.user });
  } catch (err) {
    return handleError(err, res, next);
  }
};

const finishJudging = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    const judgeId = getRequesterId(req);
    if (!isAssignedJudge(application, judgeId)) return fail(res, 403, "NOT_ASSIGNED_JUDGE");
    if (application.status === STATUS.DRAFT) return fail(res, 400, "CANNOT_JUDGE_DRAFT");

    const progress = findJudgeProgress(application, judgeId);
    if (!progress || progress.status === JUDGE_PROGRESS_STATUS.NOT_STARTED) {
      log.warn("application.judging-finish", {
        code: "JUDGING_NOT_STARTED",
        applicationId: application._id,
        actorId: judgeId,
      });
      return fail(res, 400, "JUDGING_NOT_STARTED");
    }
    if (progress.status === JUDGE_PROGRESS_STATUS.FINISHED) {
      log.warn("application.judging-finish", {
        code: "JUDGING_ALREADY_FINISHED",
        applicationId: application._id,
        actorId: judgeId,
      });
      return fail(res, 400, "JUDGING_ALREADY_FINISHED");
    }

    const evaluation = await Evaluation.findOne({
      application: application._id,
      judgmentId: judgeId,
    });
    if (!evaluation) {
      log.warn("application.judging-finish", {
        code: "JUDGING_EVALUATION_REQUIRED",
        applicationId: application._id,
        actorId: judgeId,
      });
      return fail(res, 400, "JUDGING_EVALUATION_REQUIRED");
    }

    const now = new Date();
    progress.status = JUDGE_PROGRESS_STATUS.FINISHED;
    progress.finishedAt = now;
    evaluation.lockedByJudgeAt = now;
    await Promise.all([application.save(), evaluation.save()]);

    log.info("application.judging-finish", {
      applicationId: application._id,
      actorId: judgeId,
      evaluationId: evaluation._id,
    });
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

    // كل محاولة تغيير حالة مرفوضة تُسجَّل warn (الحالة من → إلى + كود الرفض)
    const rejectedStatusChange = (statusCode, code) => {
      log.warn("application.status-change", {
        code,
        applicationId: application._id,
        actorId: getRequesterId(req),
        from: previousStatus,
        to: newStatus,
      });
      return fail(res, statusCode, code);
    };

    if (
      req.user.role === "judge" &&
      !isAssignedJudge(application, getRequesterId(req))
    ) {
      return rejectedStatusChange(403, "NOT_ASSIGNED_JUDGE");
    }

    // المحكّم لا يغيّر حالة الطلب إلى «تم التقييم» (للأدمن فقط)
    if (newStatus === STATUS.EVALUATED && req.user.role === "judge") {
      return rejectedStatusChange(403, "JUDGE_EVALUATED_ADMIN_ONLY");
    }
    // ولا يرجّع طلب «تم التقييم» لورا
    if (previousStatus === STATUS.EVALUATED && req.user.role === "judge") {
      return rejectedStatusChange(403, "EVALUATION_LOCKED");
    }

    if (!statusValues.includes(newStatus)) return rejectedStatusChange(400, "INVALID_STATUS");
    if (newStatus === STATUS.DRAFT) return rejectedStatusChange(400, "CANNOT_SET_DRAFT");
    if (previousStatus === STATUS.DRAFT) {
      return rejectedStatusChange(400, "CANNOT_CHANGE_UNSUBMITTED");
    }
    if (previousStatus === newStatus) {
      return rejectedStatusChange(400, "APPLICATION_SAME_STATUS");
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

    log.info("application.status-change", {
      applicationId: application._id,
      actorId: getRequesterId(req),
      from: previousStatus,
      to: newStatus,
      reason: application.statusReason ? "provided" : null,
    });
    return sendApplication(res, application, { viewer: req.user });
  } catch (err) {
    return handleError(err, res, next);
  }
};

  return {
    createApplication,
    updateApplication,
    deleteResearchEntry,
    deleteApplication,
    getApplication,
    getAllApplications,
    getJudgeApplications,
    getApplicationByUserId,
    assignJudgers,
    startJudging,
    finishJudging,
    updateApplicationStatus,
  };
};

module.exports = { createApplicationController };