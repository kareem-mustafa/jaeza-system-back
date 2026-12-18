const Attachment = require("../../../models/global/Attachment");
const scoreVisibility = require("../../../utils/scoreVisibility");
const { takeSnapshot, auditApplicationUpdate } = require("../../../utils/applicationAudit");
const Award = require("../../../models/global/Award");
const Counter = require("../../../models/global/Counter");
const User = require("../../../models/global/User");
const { sendNotificationToUser, sendNotificationToUsers } = require("../../global/notifications");
const {
  getRequestFiles,
  fileToUrl,
  safeUnlinkByUrl,
  deleteMulterFiles,
} = require("../../../utils/encouraging/human/files");
const {
  groupResearchFilesByIndex,
  researchAttachmentsFromFiles,
  normalizeItemFieldPath,
  sanitizeAttachmentKey,
  collectItemFileRefs,
  collectEmbeddedFileUrls,
  mergeItemFiles,
} = require("../../../utils/encouraging/human/files");
const {
  renameUploadedFiles,
  renameApplicationFiles,
  replaceUrlsInApplication,
  restoreCleanFileNames,
} = require("../../../utils/encouraging/human/files");
const { validateResearchSection } = require("../../../utils/encouraging/human/research");
const {
  applicantPopulate,
  judgePopulate,
  APPLICANT_PROFILE_FIELDS,
  JUDGE_PROFILE_FIELDS,
} = require("../../../utils/encouraging/human/references");
const {
  STATUS,
  AWARD_OPEN_STATUS,
  isEditableStatus,
  JUDGES_COUNT,
  statusLabel,
  humanStatusRoleOf,
  canTransitionHumanStatus,
} = require("../../../utils/encouraging/human/status");
const { getEffectiveStatus } = require("../../../utils/encouraging/human/status");
const { withFieldErrors, fromMongooseErrors } = require("../../../utils/fieldErrors");
const { HINTS: FORM_HINTS, GLOBAL_ERRORS } = require("../../../errors/encouraging/human");
const {
  VALIDATION_MODES,
  ADMINISTRATIVE_POSITIONS,
  ADMINISTRATIVE_POSITION_PARENT,
} = require("../../../config/formRules");
const {
  JUDGE_PROGRESS_STATUS,
  JUDGE_PROGRESS_LABELS,
} = require("../../../utils/encouraging/human/status");
const { createModuleLogger } = require("../../../utils/logger");
const {
  mergeJudgeProgress,
  fourthJudgeId,
  maxJudgesFor,
} = require("../../../services/fourthJudge");
const mongoose = require("mongoose");
const {
  parsePagination,
  applyPagination,
  paginationMeta,
} = require("../../../utils/pagination");

const PRIVILEGED_ROLES = ["admin", "supervisor"];

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

const isPrivileged = (role) => PRIVILEGED_ROLES.includes(role);

const idOf = (ref) => String(ref?._id || ref);

const isOwnerOf = (application, userId) => idOf(application.applicantId) === userId;

const isAssignedJudge = (application, userId) =>
  (application.judgmentIds || []).some((judge) => idOf(judge) === userId);

const createApplicationController = (deps) => {
  const {
    Application,
    Evaluation,
    statusValues,
    requiredItemFiles,
    strictResearchFields = false,
    roleAwareStatuses = false,
    loggerModule = "encouraging/human/application",
  } = deps;

  const REQUIRED_ITEM_FILES = requiredItemFiles;
  const log = createModuleLogger(loggerModule);

const getRequesterId = (req) => String(req.user._id || req.user.id);

const ok = (res, data, statusCode = 200, extra = {}) =>
  res.status(statusCode).json({ success: true, ...extra, data });

const fail = (res, statusCode, code, extra = {}) =>
  res.status(statusCode).json({
    success: false,
    code,
    ...GLOBAL_ERRORS[code],
    ...withFieldErrors(extra),
  });

const runInBackground = (label, fn) => {
  Promise.resolve()
    .then(fn)
    .catch((err) => log.error("background." + label, { message: err?.message }));
};

const settleAll = async (promises) => {
  const results = await Promise.allSettled(promises);
  const rejected = results.find((r) => r.status === "rejected");
  if (rejected) throw rejected.reason;
  return results.map((r) => r.value);
};

const SERVER_MANAGED_ENTRY_FIELDS = [
  "_id",
  "status",
  "rejectionReason",
  "attachments",
  "createdAt",
  "updatedAt",
  "__v",
];

const ITEM_FILE_ROOTS = new Set(["scientificActivity", "internationalPublishing"]);
const UNSAFE_PATH_SEGMENTS = new Set(["__proto__", "constructor", "prototype"]);

const INVALID_DATA_MESSAGE = "بيانات غير صالحة";

const hasText = (value) => Boolean(value && String(value).trim());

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

const canViewApplication = (application, user) => {
  const userId = String(user._id || user.id);
  if (isOwnerOf(application, userId)) return true;
  if (application.status === STATUS.DRAFT) return false;
  if (isPrivileged(user.role)) return true;
  if (user.role === "judge") return isAssignedJudge(application, userId);
  return false;
};

const hidePeerJudgesForJudge = (data, user) => {
  if (!data || !user || user.role !== "judge") return data;
  const myId = String(user._id || user.id);
  // المحكّم صاحب الطلب يُعامل كمتقدّم عادي على طلبه: يحتفظ بالدرجة النهائية
  // المحتسبة (finalAvgScore) كما تظهر للمتقدّم العادي، بدل حذفها عنه بصفة محكّم.
  if (isOwnerOf(data, myId)) return data;
  const isMe = (judge) => String(judge?._id || judge) === myId;

  if (Array.isArray(data.judgmentIds)) data.judgmentIds = data.judgmentIds.filter(isMe);
  if (Array.isArray(data.judgmentsBy)) data.judgmentsBy = data.judgmentsBy.filter(isMe);
  if (Array.isArray(data.judgeProgress)) {
    data.judgeProgress = data.judgeProgress.filter((item) => isMe(item?.judgeId));
  }
  // لا يعرف المحكّم زميلًا ولا عدد محكّمين: نحذف كل ما يشير لغيره.
  delete data.fourthJudge;
  delete data.fourthJudgeEligible;
  delete data.replacedJudges;
  delete data.judges;
  delete data.judgesCount;
  // الدرجة النهائية تظهر للمحكّم فقط بعد انتهاء الطلب، ولا تظهر قبلها أبدًا.
  scoreVisibility.hideFinalScoreUnlessFinished(data, user);
  return data;
};

const getAward = (awardId, { withTitles = false } = {}) => {
  const query = Award.findById(awardId).select("status title category type");
  if (withTitles) query.populate("type", "title").populate("category", "title");
  return query.lean().exec();
};

const referenceArgs = (award) => ({
  prizeTitle: award?.type?.title,
  categoryTitle: award?.category?.title,
});

const normalizeArabic = (value) =>
  String(value || "")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ")
    .trim();

const normalizeKeys = (map) =>
  Object.fromEntries(Object.entries(map).map(([key, value]) => [normalizeArabic(key), value]));

const PRIZE_PREFIX = normalizeKeys({
  "جائزة الجامعة التشجيعية": "E",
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
      "scientificInternationalResearch",
      "scientificActivity",
    ]) {
      application.set(field, updated[field]);
      application.markModified(field);
    }
    return true;
  } catch (err) {

    log.error("application.files.rename", {
      applicationId: application._id,
      message: err?.message,
    });
    return false;
  }
};

const issueReferenceCode = async (application, award) => {
  application.referenceCode = await nextReferenceCode(referenceArgs(award));
  await application.save({ validateModifiedOnly: true });

  const renamed = await renameApplicationFilesWithCode(application);
  if (!renamed) return;

  try {
    await application.save({ validateModifiedOnly: true });
  } catch (err) {

    log.error("application.files.linksSave", {
      applicationId: application._id,
      message: err.message,
    });
    throw err;
  }
};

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

const getAttachmentDocs = (applicationIds) =>
  Attachment.find({ applicationId: { $in: applicationIds } }).lean();

const finalAvgByApplication = async (applicationIds) => {
  const ids = [...new Set(applicationIds.map((id) => String(id)))].filter(isValidId);
  const byApp = new Map(ids.map((id) => [id, null]));
  if (byApp.size === 0) return byApp;

  if (typeof Application.find !== "function") return byApp;

  const docs = await Application.find({ _id: { $in: [...byApp.keys()] } })
    .select("finalAvgScore")
    .lean();
  for (const doc of docs) {
    const key = String(doc._id);
    if (byApp.has(key) && doc.finalAvgScore != null) {
      byApp.set(key, doc.finalAvgScore);
    }
  }
  return byApp;
};

const buildAttachmentsList = (application, attachmentDocs) => {
  const entryIndexById = new Map();
  const entryTitleById = new Map();
  for (const list of [
    application.internationalResearchEvaluation || [],
    application.councilApprovedResearch || [],
    application.scientificInternationalResearch || [],
  ]) {
    list.forEach((entry, idx) => {
      entryIndexById.set(String(entry._id), idx);
      entryTitleById.set(String(entry._id), entry.researchTitle || null);
    });
  }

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

const shapeApplication = (data, attachmentDocs, viewer) => {
  // سبب الحالة لا يظهر في أي استجابة (قوائم، تفاصيل، ملخّصات).
  delete data.statusReason;
  // المتقدّم لا يعرف هوية المحكّمين ولا عددهم إطلاقًا: لا قائمة ولا تقدّم أسماء.
  if (viewer?.role === "applicant") {
    delete data.judgmentIds;
    delete data.judgmentsBy;
    delete data.judgeProgress;
    delete data.fourthJudge;
    delete data.fourthJudgeEligible;
    delete data.replacedJudges;
    delete data.judges;
    delete data.judgesCount;
  }
  for (const entry of data.internationalResearchEvaluation || []) {
    entry.attachments = getAttachmentsObj(entry.attachments);
  }
  for (const entry of data.councilApprovedResearch || []) {
    entry.attachments = getAttachmentsObj(entry.attachments);
  }
  for (const entry of data.scientificInternationalResearch || []) {
    entry.attachments = getAttachmentsObj(entry.attachments);
  }
  withProgressLabels(data);
  data.effectiveStatus = getEffectiveStatus(data);
  data.attachments = buildAttachmentsList(data, attachmentDocs);
  return hidePeerJudgesForJudge(data, viewer);
};

const populateRefs = async (application) => {
  const paths = [];
  if (!application.populated("applicantId")) {
    paths.push(applicantPopulate(APPLICANT_PROFILE_FIELDS));
  }
  if (paths.length === 0) return;

  try {
    await application.populate(paths);
  } catch (err) {
    warnOnce(`populate refs: ${err.message}`, `populateRefs:${application._id}`);
    const required = paths;
    if (required.length > 0) await application.populate(required);
  }
};

const toApiApplication = async (application, attachmentDocs, viewer) => {
  const [docs] = await Promise.all([
    attachmentDocs ?? getAttachmentDocs([application._id]),
    populateRefs(application),
  ]);
  const plain = application.toObject({ flattenMaps: true });
  plain.finalAvgScore = plain.finalAvgScore ?? null;
  return shapeApplication(plain, docs, viewer);
};

const toApiApplications = async (applications, viewer, { withAttachments = true } = {}) => {
  if (applications.length === 0) return [];

  const docsByApplication = new Map();
  // finalAvgScore على المستندات نفسها أصلًا (قائمة lean بلا استبعاده) — قراءته منها
  // بدل إعادة استعلام بنفس المعرّفات في كل مرة.
  const avgByApp = new Map(
    applications.map((app) => [String(app._id), app.finalAvgScore ?? null]),
  );
  if (withAttachments) {
    const docs = await getAttachmentDocs(applications.map((app) => app._id));
    for (const doc of docs) {
      const key = String(doc.applicationId);
      if (!docsByApplication.has(key)) docsByApplication.set(key, []);
      docsByApplication.get(key).push(doc);
    }
  }

  const list = [];
  for (const app of applications) {
    try {
      const plain =
        typeof app.toObject === "function" ? app.toObject({ flattenMaps: true }) : app;
      plain.finalAvgScore = avgByApp.get(String(app._id)) ?? null;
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

const LIST_EXCLUDED_FIELDS =
  "-scientificActivity -statusHistory -replacedJudges -statusReason";

const AWARD_LIST_FIELDS = "title type category status startDate endDate";

const listApplications = (
  filter,
  { withJudges = false, slim = false, pagination = null } = {},
) => {
  const query = Application.find(filter)
    .populate("awardId", AWARD_LIST_FIELDS)
    .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS));
  if (withJudges) query.populate(judgePopulate(JUDGE_PROFILE_FIELDS));
  query.sort({ createdAt: -1 });
  if (slim) query.select(LIST_EXCLUDED_FIELDS);
  if (pagination) applyPagination(query, pagination);
  return query.lean();
};

const listWithMeta = async (req, res, filter, options) => {
  const pagination = parsePagination(req.query);
  const [applications, total] = await Promise.all([
    listApplications(filter, {
      ...options,
      pagination: pagination.active ? pagination : null,
    }),
    pagination.active ? Application.countDocuments(filter) : Promise.resolve(undefined),
  ]);
  const items = await toApiApplications(applications, req.user, {
    withAttachments: false,
  });
  return ok(
    res,
    items,
    200,
    pagination.active ? { pagination: paginationMeta(pagination, total) } : {},
  );
};

const briefOf = (application) => ({
  _id: application._id,
  applicantId: refId(application.applicantId),
  awardId: refId(application.awardId),
});

const notifyInBackground = (label, fn) =>
  runInBackground(`${label}: فشل إرسال الإشعارات`, fn);

const getApplicantName = async (applicantId) => {
  const applicant = await User.findById(applicantId).select("fullName").lean();
  return applicant?.fullName || "مستخدم";
};

const notifyCommittee = async (payload) => {
  const recipients = await User.find({ role: { $in: ["admin", "supervisor"] }, isActive: true })
    .select("_id")
    .lean();
  await sendNotificationToUsers({
    ...payload,
    userIds: recipients.map((recipient) => recipient._id),
  });
};

const adminApplicationNotice = (application, award) => ({
  category: refId(award?.category),
  type: refId(award?.type),
  awardId: application.awardId,
  link: `admin/applications/${application._id}?mode=view&category=${refId(award?.category) ?? ""}`,
});

const notifyAdminsOfNewApplication = async (application, award) => {
  const applicantName = await getApplicantName(application.applicantId);
  await notifyCommittee({
    title: "طلب تقديم جديد",
    message: `قام ${applicantName} بتقديم طلب جديد على جائزة "${award?.title || ""}"`,
    notificationType: "NEW_APPLICATION",
    ...adminApplicationNotice(application, award),
  });
};

const notifyAdminsOfAddedEntries = async (application, award, count) => {
  const applicantName = await getApplicantName(application.applicantId);
  const label = count === 1 ? "بحث جديد" : `${count} أبحاث جديدة`;
  await notifyCommittee({
    title: "بحث جديد على طلب سابق",
    message: `قام ${applicantName} بإضافة ${label} على طلبه المُقدَّم على جائزة "${award?.title || ""}"`,
    notificationType: "APPLICATION_ENTRY_ADDED",
    ...adminApplicationNotice(application, award),
  });
};

const notifyApplicantOfStatusChange = async (application, award, newStatus) => {
  const reasonSuffix = "";
  await sendNotificationToUser({
    userId: application.applicantId,
    title: "تحديث حالة طلبك",
    message: `تم تغيير حالة طلبك على جائزة "${award?.title || ""}" إلى "${statusLabel(newStatus)}"${reasonSuffix}`,
    notificationType: "APPLICATION_STATUS_CHANGED",
    category: refId(award?.category),
    type: refId(award?.type),
    awardId: application.awardId,
    link: `applicant/my-applications?category=${refId(award?.category) ?? ""}`,
  });
};

const validationModeFor = (status) => (status === STATUS.DRAFT ? "draft" : "submit");

const validateAdministrativePositions = (scientificActivity) => {
  const errors = [];
  const errorsByField = {};
  const positions = scientificActivity?.administrativePositions;
  if (!Array.isArray(positions)) return { errors, errorsByField };

  positions.forEach((position, idx) => {
    const titles = normalizeTitleList(position?.title);
    if (titles.length > 0 && titles.every((title) => ADMINISTRATIVE_POSITIONS.includes(title))) {
      return;
    }
    const fieldPath = "scientificActivity.administrativePositions." + idx + ".title";
    const message = "لازم تختار المنصب الإداري من القائمة";
    errorsByField[fieldPath] = message;
    errors.push({
      code: "ADMINISTRATIVE_POSITION_REQUIRED",
      field: fieldPath,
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
const ITEM_FILE_FIELDS = ["file"];
const hasItemFile = (item) => ITEM_FILE_FIELDS.some((field) => hasText(item?.[field]));

const requiredFileMessage = (label) => `يُرجى رفع ملف إثبات لبند «${label}».`;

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

const syncJudgeProgress = (application, judgeIds) =>
  mergeJudgeProgress(application, judgeIds, defaultJudgeProgress);

const applyItemFiles = (body, uploadedFiles) => {
  const usedUrls = new Set();

  for (const file of uploadedFiles) {
    const match = /^(file|image)__(.+)$/.exec(file.fieldname);

    const proofMatch = match ? null : /^(.+)\[proof\]$/.exec(file.fieldname);
    if (!match && !proofMatch) continue;
    const field = "file";
    const rawPath = match ? match[2] : proofMatch[1];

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

const syncItemAttachmentDocs = async (application, uploadedFiles, uploadedBy, { isNew = false } = {}) => {
  const data = application.toObject({ flattenMaps: true });
  const refs = collectItemFileRefs(data.scientificActivity, data.internationalPublishing);

  const embeddedUrls = new Set(collectEmbeddedFileUrls(data));

  const uploadedByUrl = new Map(uploadedFiles.map((file) => [fileToUrl(file), file]));
  const existing = isNew
    ? []
    : await Attachment.find({ applicationId: application._id, journalEntryId: null }).lean();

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
    if (expectedKeys.has(keyOf(att)) || embeddedUrls.has(att.url)) continue;
    urlsToUnlink.push(att.url);
    operations.push({ deleteOne: { filter: { _id: att._id } } });
  }

  if (operations.length > 0) await Attachment.bulkWrite(operations);
  return urlsToUnlink;
};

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
        "councilApprovedResearch",
        "scientificInternationalResearch",
        "scientificActivity",
      ]) {
        application[field] = appSnapshot[field];
        application.markModified(field);
      }
      application.status = appSnapshot.status;
      application.referenceCode = appSnapshot.referenceCode;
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

const prepareEntries = (
  application,
  incomingEntries,
  filesByEntry,
  arrayName = "internationalResearchEvaluation",
) => {
  const oldEntries = application[arrayName];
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

const syncResearchAttachmentsFromEntries = async (
  application,
  uploadedFiles,
  uploadedBy,
  removedEntries = [],
) => {
  const filesByUrl = new Map(uploadedFiles.map((f) => [fileToUrl(f), f]));
  const operations = [];
  const staleFilters = [];

  for (const entry of [
    ...(application.internationalResearchEvaluation || []),
    ...(application.councilApprovedResearch || []),
    ...(application.scientificInternationalResearch || []),
  ]) {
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

    const awardPromise = getAward(awardId, { withTitles: isPending });
    awardPromise.catch(() => {});

    const draftId = new Application()._id;
    await renameUploadedFiles(uploadedFiles, { applicationId: draftId });
    const filesByEntry = groupResearchFilesByIndex(uploadedFiles);
    const councilFilesByEntry = groupResearchFilesByIndex(uploadedFiles, [], "councilApprovedResearch");
    const scientificFilesByEntry = groupResearchFilesByIndex(
      uploadedFiles,
      [],
      "scientificInternationalResearch",
    );
    const itemUsedUrls = applyItemFiles(req.body, uploadedFiles);

    const { scientificActivity } = req.body;

    const entries = (
      Array.isArray(internationalResearchEvaluation) ? internationalResearchEvaluation : []
    ).map((entry, idx) => ({
      ...omit(entry, SERVER_MANAGED_ENTRY_FIELDS),
      attachments: researchAttachmentsFromFiles(filesByEntry.get(idx)),
    }));

    const councilEntries = (
      Array.isArray(req.body.councilApprovedResearch) ? req.body.councilApprovedResearch : []
    ).map((entry, idx) => ({
      ...omit(entry, SERVER_MANAGED_ENTRY_FIELDS),
      attachments: researchAttachmentsFromFiles(councilFilesByEntry.get(idx)),
    }));

    const scientificEntries = (
      Array.isArray(req.body.scientificInternationalResearch)
        ? req.body.scientificInternationalResearch
        : []
    ).map((entry, idx) => ({
      ...omit(entry, SERVER_MANAGED_ENTRY_FIELDS),
      attachments: researchAttachmentsFromFiles(scientificFilesByEntry.get(idx)),
    }));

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
      validatePendingApplicationData(scientificEntries, {
        mode: validationModeFor(status),
        arrayName: "scientificInternationalResearch",
        requireNonEmpty: false,
      }),
    ];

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
        validateRequiredActivityFiles(scientificActivity),
        validateAdministrativePositions(scientificActivity),
      );
    }
    const validation = mergeValidationResults(...validationChecks);
    if (validation.errors.length > 0) {
      return stop(400, "INCOMPLETE_PENDING", validation);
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
      scientificActivity,
      internationalResearchEvaluation: entries,
      councilApprovedResearch: councilEntries,
      scientificInternationalResearch: scientificEntries,
    });
    await application.save();
    persisted = true;

    await settleAll([
      syncResearchAttachmentsFromEntries(application, uploadedFiles, applicantId),
      uploadedFiles.length > 0
        ? syncItemAttachmentDocs(application, uploadedFiles, applicantId, { isNew: true })
        : null,
    ]);

    if (isPending) await issueReferenceCode(application, award);

    discardUnusedUploads(
      uploadedFiles,
      new Set([
        ...itemUsedUrls,
        ...entries.flatMap((e) => Object.values(e.attachments)),
        ...councilEntries.flatMap((e) => Object.values(e.attachments)),
      ]),
    );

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

  if (!application) return stop(404, "APPLICATION_NOT_FOUND");

  const beforeAudit = takeSnapshot(application);

  try {
    const { status: requestedStatus, internationalResearchEvaluation: incomingEntries } = req.body;
    const requesterId = getRequesterId(req);
    const privileged = isPrivileged(req.user.role);
    const isOwner = isOwnerOf(application, requesterId);
    const isReviewer = req.user.role === "judge" && isAssignedJudge(application, requesterId);
    const previousStatus = application.status;
    const validationRole =
      roleAwareStatuses && req._editorRole !== "owner" ? req.user.role : "applicant";
    const roleKey = humanStatusRoleOf(validationRole);
    const privilegedStatusChange = roleAwareStatuses && roleKey !== "applicant";

    const canEditAnyStatus = privileged || isReviewer;
    const isSubmission = previousStatus === STATUS.DRAFT && requestedStatus === STATUS.PENDING;
    const statusChanged = Boolean(requestedStatus && requestedStatus !== previousStatus);

    if (!isOwner && !canEditAnyStatus) return stop(403, "FORBIDDEN_EDIT");

    if (previousStatus === STATUS.DRAFT && !isOwner) return stop(403, "FORBIDDEN_EDIT");

    if (!canEditAnyStatus && !isEditableStatus(previousStatus)) {
      return stop(403, "CANNOT_EDIT_AFTER_REVIEW");
    }

    if (requestedStatus === STATUS.DRAFT && previousStatus !== STATUS.DRAFT) {
      return stop(400, "CANNOT_REVERT_DRAFT");
    }
    if (statusChanged) {

      if (!privilegedStatusChange && !isSubmission) {
        return stop(400, "CANNOT_CHANGE_STATUS_HERE");
      }
      if (
        privilegedStatusChange &&
        !canTransitionHumanStatus(validationRole, previousStatus, requestedStatus)
      ) {
        return stop(400, "INVALID_STATUS");
      }
    }

    let awardPromise = null;
    if (isSubmission) {
      awardPromise = getAward(application.awardId, { withTitles: true });
      awardPromise.catch(() => {});
    }

    await renameUploadedFiles(uploadedFiles, {
      applicationCode: application.referenceCode,
      applicationId: application._id,
    });
    const filesByEntry = groupResearchFilesByIndex(uploadedFiles);
    const scientificFilesByEntry = groupResearchFilesByIndex(
      uploadedFiles,
      [],
      "scientificInternationalResearch",
    );
    const itemUsedUrls = applyItemFiles(req.body, uploadedFiles);

    let award = null;
    if (awardPromise) {
      award = await awardPromise;
      if (!award) return stop(404, "AWARD_NOT_FOUND");
      if (award.status !== AWARD_OPEN_STATUS) return stop(400, "AWARD_NOT_OPEN");
    }

        const hasEntries = Array.isArray(incomingEntries);
    const touchesItems = req.body.scientificActivity !== undefined;

    const councilTouched = Array.isArray(req.body.councilApprovedResearch);
    const scientificTouched = Array.isArray(req.body.scientificInternationalResearch);
    const restore =
      hasEntries || touchesItems || councilTouched || scientificTouched
        ? createRestorer(application)
        : null;
    const plan = hasEntries ? prepareEntries(application, incomingEntries, filesByEntry) : null;
    const scientificPlan = scientificTouched
      ? prepareEntries(
          application,
          req.body.scientificInternationalResearch,
          scientificFilesByEntry,
          "scientificInternationalResearch",
        )
      : null;

    let councilFilesToDelete = [];
    let removedCouncilEntries = [];
    if (councilTouched) {
      const councilFilesByEntry = groupResearchFilesByIndex(
        uploadedFiles,
        [],
        "councilApprovedResearch",
      );
      const incomingCouncil = req.body.councilApprovedResearch;
      const oldCouncil = Array.isArray(application.councilApprovedResearch)
        ? application.councilApprovedResearch
        : [];
      const claimedCouncilIds = new Set();
      application.councilApprovedResearch = incomingCouncil.map((entry, idx) => {
        let oldEntry = null;
        if (entry._id) {
          oldEntry = oldCouncil.find((e) => String(e._id) === String(entry._id)) || null;
          if (oldEntry) claimedCouncilIds.add(String(oldEntry._id));
        }
        if (!oldEntry && !entry._id) {
          const positional = oldCouncil[idx];
          if (positional && !claimedCouncilIds.has(String(positional._id))) {
            oldEntry = positional;
            claimedCouncilIds.add(String(positional._id));
          }
        }
        const oldAttachments = oldEntry ? getAttachmentsObj(oldEntry.attachments) : {};
        const attachments = { ...oldAttachments };
        for (const [rawKey, value] of Object.entries(entry.attachments || {})) {
          if (value !== "remove" && value !== "") continue;
          const key = sanitizeAttachmentKey(rawKey);
          if (key) delete attachments[key];
          delete attachments[String(rawKey).trim()];
        }
        Object.assign(attachments, researchAttachmentsFromFiles(councilFilesByEntry.get(idx)));
        for (const [category, url] of Object.entries(oldAttachments)) {
          if (url && attachments[category] !== url) councilFilesToDelete.push(url);
        }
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
      removedCouncilEntries = oldCouncil.filter(
        (e) => !claimedCouncilIds.has(String(e._id)),
      );
      councilFilesToDelete.push(
        ...removedCouncilEntries.flatMap((e) =>
          Object.values(getAttachmentsObj(e.attachments)),
        ),
      );
    }

    if (plan) application.internationalResearchEvaluation = plan.entries.map(toEntryPayload);
    if (scientificPlan) {
      application.scientificInternationalResearch = scientificPlan.entries.map(toEntryPayload);
    }

    for (const field of ["scientificActivity"]) {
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

    const touchesResearchData =
      hasEntries ||
      Array.isArray(req.body.councilApprovedResearch) ||
      Array.isArray(req.body.scientificInternationalResearch);

    const validationMode = roleAwareStatuses
      ? roleKey === "applicant"
        ? validationModeFor(application.status)
        : touchesResearchData && application.status !== STATUS.DRAFT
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
      validatePendingApplicationData(application.scientificInternationalResearch, {
        mode: validationMode,
        arrayName: "scientificInternationalResearch",
        requireNonEmpty: false,
      }),
    ];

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
        validateRequiredActivityFiles(application.scientificActivity),
        validateAdministrativePositions(application.scientificActivity),
      );
    }
    const validation = mergeValidationResults(...checks);
    if (validation.errors.length > 0) {
      return stop(400, "INCOMPLETE_PENDING", validation);
    }

    await application.save();

    try {
      await auditApplicationUpdate(req, {
        applicationId: application._id,
        before: beforeAudit,
        after: application,
        bodyKeys: Object.keys(req.body || {}),
      });
    } catch (err) {
      log.error("application.audit", {
        applicationId: application._id,
        message: err?.message,
      });
    }

    let itemUrlsToUnlink = [];
    try {
      const researchSync =
        plan || councilTouched || scientificPlan || isSubmission
          ? syncResearchAttachmentsFromEntries(
              application,
              uploadedFiles,
              requesterId,
              [
                ...(plan?.removedEntries || []),
                ...removedCouncilEntries,
                ...(scientificPlan?.removedEntries || []),
              ],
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

    const keepUrls = new Set(uploadedFiles.map((file) => fileToUrl(file)));
    unlinkFilesLater(
      [
        ...(plan?.filesToDelete || []),
        ...(scientificPlan?.filesToDelete || []),
        ...councilFilesToDelete,
        ...itemUrlsToUnlink,
      ].filter((url) => !keepUrls.has(url)),
    );
    discardUnusedUploads(
      uploadedFiles,
      new Set([
        ...itemUsedUrls,
        ...(plan ? plan.entries.flatMap((e) => Object.values(e.finalAttachments)) : []),
        ...(scientificPlan
          ? scientificPlan.entries.flatMap((e) => Object.values(e.finalAttachments))
          : []),
        ...(councilTouched
          ? application.councilApprovedResearch.flatMap((e) =>
              Object.values(getAttachmentsObj(e.attachments)),
            )
          : []),
      ]),
    );

    try {
      const cleanNameMap = await restoreCleanFileNames({
        files: uploadedFiles,
        applicationCode: application.referenceCode,
        applicationId: application._id,
        freedUrls: [
          ...(plan?.filesToDelete || []),
          ...(scientificPlan?.filesToDelete || []),
          ...councilFilesToDelete,
          ...itemUrlsToUnlink,
        ],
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

      log.error("application.files.cleanNames", {
        applicationId: application._id,
        code: err?.code,
        message: err?.message,
        stack: err?.stack,
      });
    }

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
        ...(application.scientificInternationalResearch || []).flatMap((entry) =>
          Object.values(getAttachmentsObj(entry.attachments)),
        ),
        ...collectEmbeddedFileUrls(application.toObject({ flattenMaps: true })),
      ].filter(Boolean),
    );

    await application.deleteOne();

    await settleAll([
      Attachment.deleteMany({ applicationId: application._id }),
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
    const scientificEntry =
      entry || councilEntry
        ? null
        : application.scientificInternationalResearch.id(req.params.research_id);
    if (!entry && !councilEntry && !scientificEntry) return fail(res, 404, "ENTRY_NOT_FOUND");

    if (!privileged && !isEditableStatus(application.status)) {
      log.warn("application.research-delete", {
        code: "CANNOT_DELETE_ENTRY_AFTER_REVIEW",
        applicationId: application._id,
        actorId: getRequesterId(req),
        status: application.status,
      });
      return fail(res, 403, "CANNOT_DELETE_ENTRY_AFTER_REVIEW");
    }

    const remainingEntries =
      application.internationalResearchEvaluation.length +
      application.councilApprovedResearch.length +
      application.scientificInternationalResearch.length;
    if (application.status !== STATUS.DRAFT && remainingEntries <= 1) {
      log.warn("application.research-delete", {
        code: "CANNOT_DELETE_LAST_ENTRY",
        applicationId: application._id,
        actorId: getRequesterId(req),
        status: application.status,
      });
      return fail(res, 400, "CANNOT_DELETE_LAST_ENTRY");
    }

    const entryId = entry?._id || councilEntry?._id || scientificEntry._id;
    const urlsToDelete = Object.values(
      getAttachmentsObj((entry || councilEntry || scientificEntry).attachments),
    );

    if (entry) application.internationalResearchEvaluation.pull(entryId);
    else if (councilEntry) application.councilApprovedResearch.pull(entryId);
    else application.scientificInternationalResearch.pull(entryId);
    await application.save();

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

const getApplication = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return fail(res, 400, "INVALID_ID");

    const [application, attachmentDocs] = await Promise.all([
      Application.findById(id)
        .populate("awardId", AWARD_LIST_FIELDS + " description isActive")
        .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS))
        .populate(judgePopulate(JUDGE_PROFILE_FIELDS))
        .lean(),
      getAttachmentDocs([id]),
    ]);

    if (!application) return fail(res, 404, "APPLICATION_NOT_FOUND");
    if (!canViewApplication(application, req.user)) return fail(res, 403, "FORBIDDEN_VIEW");

    application.finalAvgScore = application.finalAvgScore ?? null;
    return ok(res, shapeApplication(application, attachmentDocs, req.user));
  } catch (err) {
    return handleError(err, res, next);
  }
};

const getAllApplications = async (req, res, next) => {
  try {
    return await listWithMeta(
      req,
      res,
      { status: { $ne: STATUS.DRAFT } },
      { withJudges: true, slim: true },
    );
  } catch (err) {
    return next(err);
  }
};

const getJudgeApplications = async (req, res, next) => {
  try {
    return await listWithMeta(
      req,
      res,
      {
        judgmentIds: getRequesterId(req),
        status: { $ne: STATUS.DRAFT },
      },
      { slim: true },
    );
  } catch (err) {
    return next(err);
  }
};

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

    return await listWithMeta(req, res, filter, { slim: true });
  } catch (err) {
    return next(err);
  }
};

const assignJudgers = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    if (application.status === STATUS.DRAFT) return fail(res, 400, "CANNOT_ASSIGN_ON_DRAFT");

    const { judgeIds } = req.body;
    if (!Array.isArray(judgeIds)) return fail(res, 400, "INVALID_JUDGES_LIST");

    const uniqueJudgeIds = [...new Set(judgeIds.map(String))];
    if (!uniqueJudgeIds.every(isValidId)) return fail(res, 400, "INVALID_ID");
    if (uniqueJudgeIds.includes(String(application.applicantId))) {
      return fail(res, 400, "CANNOT_ASSIGN_APPLICANT");
    }

    const maxJudges = maxJudgesFor(application, uniqueJudgeIds, JUDGES_COUNT);

    if (uniqueJudgeIds.length < 1 || uniqueJudgeIds.length > maxJudges) {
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

    const replacedJudgeIds = [...previousJudges].filter((id) => !uniqueJudgeIds.includes(id));

    application.judgmentIds = uniqueJudgeIds;
    if (replacedJudgeIds.length > 0) {
      const replacedBy = getRequesterId(req);
      const replacedAt = new Date();
      const history = Array.isArray(application.replacedJudges)
        ? application.replacedJudges
        : [];
      const replacedEvaluations = await Evaluation.find({
        application: application._id,
        judgeId: { $in: replacedJudgeIds },
      }).lean();

      replacedJudgeIds.forEach((judgeId) => {
        const oldProgress = findJudgeProgress(application, judgeId);
        const evaluationDoc = replacedEvaluations.find(
          (entry) => String(entry.judgeId) === judgeId,
        );
        history.push({
          judge: judgeId,
          replacedAt,
          replacedBy,
          slot: oldProgress?.slot || "primary",
          evaluation: evaluationDoc?.evaluation ?? null,
          finalScore: evaluationDoc?.evaluation?.finalScore ?? null,
          statusOfJudgment: "مستبدل",
        });
      });
      application.replacedJudges = history;

      await Evaluation.updateMany(
        { application: application._id, judgeId: { $in: replacedJudgeIds } },
        { $set: { statusOfJudgment: "مستبدل" } },
      );
    }
    syncJudgeProgress(application, uniqueJudgeIds);
    await application.save();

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
          link: `admin/applications/${brief._id}?mode=view&category=${refId(award?.category) ?? ""}`,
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
    const briefStart = briefOf(application);
    notifyInBackground("startJudging", async () => {
      const award = await getAward(briefStart.awardId);
      await notifyCommittee({
        title: "بدء التحكيم",
        message: `بدأ المحكّم تحكيم طلب على جائزة "${award?.title || ""}"`,
        notificationType: "JUDGING_STARTED",
        category: refId(award?.category),
        type: refId(award?.type),
        awardId: briefStart.awardId,
        link: `admin/applications/${briefStart._id}?mode=view&category=${refId(award?.category) ?? ""}`,
      });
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
      judgeId: judgeId,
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

    const finishedPrimaries = (application.judgeProgress || []).filter(
      (item) =>
        (item.slot || "primary") !== "fourth" &&
        item.status === JUDGE_PROGRESS_STATUS.FINISHED,
    );
    if (new Set(finishedPrimaries.map((item) => String(item.judgeId))).size >= JUDGES_COUNT) {
      application.fourthJudgeEligible = true;
    }
    await Promise.all([application.save(), evaluation.save()]);

    log.info("application.judging-finish", {
      applicationId: application._id,
      actorId: judgeId,
      evaluationId: evaluation._id,
    });
    const briefFinish = briefOf(application);
    notifyInBackground("finishJudging", async () => {
      const award = await getAward(briefFinish.awardId);
      await notifyCommittee({
        title: "انتهاء التحكيم",
        message: `أنهى المحكّم تحكيم طلب على جائزة "${award?.title || ""}" وأرسل تقييمه`,
        notificationType: "JUDGING_FINISHED",
        category: refId(award?.category),
        type: refId(award?.type),
        awardId: briefFinish.awardId,
        link: `admin/applications/${briefFinish._id}?mode=view&category=${refId(award?.category) ?? ""}`,
      });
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

    if (newStatus === STATUS.EVALUATED && req.user.role === "judge") {
      return rejectedStatusChange(403, "JUDGE_EVALUATED_ADMIN_ONLY");
    }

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
      reason: null,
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