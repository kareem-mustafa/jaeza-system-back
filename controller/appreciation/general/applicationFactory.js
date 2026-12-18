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
} = require("../../../utils/appreciation/general/files");
const {
  normalizeItemFieldPath,
  collectItemFileRefs,
  collectEmbeddedFileUrls,
  mergeItemFiles,
  academicMirrorPath,
  mirrorAcademicActivityFiles,
} = require("../../../utils/appreciation/general/files");
const {
  renameUploadedFiles,
  renameApplicationFiles,
  replaceUrlsInApplication,
  restoreCleanFileNames,
} = require("../../../utils/appreciation/general/files");
const {
  applicantPopulate,
  judgePopulate,
  APPLICANT_PROFILE_FIELDS,
  JUDGE_PROFILE_FIELDS,
} = require("../../../utils/appreciation/general/references");
const {
  STATUS,
  AWARD_OPEN_STATUS,
  isEditableStatus,
  JUDGES_COUNT,
  statusLabel,
  generalStatusRoleOf,
  canTransitionGeneralStatus,
} = require("../../../utils/appreciation/general/status");
const { getEffectiveStatus } = require("../../../utils/appreciation/general/status");
const { withFieldErrors, fromMongooseErrors } = require("../../../utils/fieldErrors");
const { HINTS: FORM_HINTS, GLOBAL_ERRORS } = require("../../../errors/appreciation/general");
const {
  JUDGE_PROGRESS_STATUS,
  JUDGE_PROGRESS_LABELS,
} = require("../../../utils/appreciation/general/status");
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
    roleAwareStatuses = false,
    loggerModule = "appreciation/general/application",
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

const ITEM_FILE_ROOTS = new Set(["scientificActivity", "internationalPublishing"]);
const UNSAFE_PATH_SEGMENTS = new Set(["__proto__", "constructor", "prototype"]);

const INVALID_DATA_MESSAGE = "بيانات غير صالحة";

const hasText = (value) => Boolean(value && String(value).trim());

const refId = (ref) => (ref && typeof ref === "object" && ref._id ? ref._id : ref);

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
  "جائزة الجامعة التقديرية": "A",
});
const SECTOR_PREFIX = normalizeKeys({
  "العلوم (علوم اساسية وهندسية - علوم زراعية وبيطرية - علوم طبية)": "GA",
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
    for (const field of ["scientificActivity", "internationalPublishing"]) {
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

const buildAttachmentsList = (application, attachmentDocs) =>
  attachmentDocs.map((att) => ({
    _id: att._id,
    kind: "item",
    category: att.category,
    url: att.url,
    fileName: att.fileName,
    originalName: att.originalName || att.fileName,
    label: att.label || null,
    displayName: att.label || att.originalName || att.fileName,
    mimeType: att.mimeType,
    isImage: String(att.mimeType || "").startsWith("image/"),
    ...(att.createdAt ? { createdAt: att.createdAt } : {}),
    itemType: att.itemType ?? null,
    itemId: att.itemId ?? null,
  }));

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

  if (
    internationalPublishing &&
    ((Number(internationalPublishing.hIndex) || 0) > 0 ||
      (Number(internationalPublishing.citations) || 0) > 0) &&
    !hasItemFile(internationalPublishing)
  ) {
    add("internationalPublishing", "مستند إثبات النشر العلمي");
  }

  const publishedWorksGroups = [
    ["scientificActivity.academicActivities.publishedWorks", scientificActivity?.academicActivities?.publishedWorks],
    ["scientificActivity.publishedWorks", scientificActivity?.publishedWorks],
  ];
  for (const [groupPath, group] of publishedWorksGroups) {
    const publishedWorks = Array.isArray(group) ? group : [];
    publishedWorks.forEach((work, idx) => {
      if (!work || hasItemFile(work)) return;
      add(`${groupPath}.${idx}`, `مؤلف علمي رقم ${idx + 1}`);
    });
  }

  const entryLists = [
    ["communityActivities", "نشاط مجتمعي"],
    ["administrativePositions", "منصب إداري"],
  ];
  for (const [key, label] of entryLists) {
    const entries = Array.isArray(scientificActivity?.[key]) ? scientificActivity[key] : [];
    entries.forEach((entry, idx) => {
      if (!entry || hasItemFile(entry)) return;
      add(`scientificActivity.${key}.${idx}`, `${label} رقم ${idx + 1}`);
    });
  }

  return { errors, errorsByField };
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

    const setItemFile = (path) => {
      const current = getByPath(body, path);
      if (current && typeof current === "object") {
        current[field] = url;
        return true;
      }
      if (isIndexSegment(path.split(".").pop())) return false;
      setByPath(body, path, { [field]: url });
      return true;
    };

    if (!setItemFile(itemPath)) continue;
    usedUrls.add(url);

    // النسخة المرآة academicActivities <-> العلوية: نفس الملف بنفس الرابط،
    // عشان بيوت الملفات في الداتا بيز تتحفظ وتُسترجع في النسختين معًا.
    const mirrorPath = academicMirrorPath(itemPath);
    if (mirrorPath) setItemFile(mirrorPath);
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

  const seenUploadedUrls = new Set();
  for (const ref of refs) {
    const file = uploadedByUrl.get(ref.url);
    if (!file || seenUploadedUrls.has(ref.url)) continue;
    seenUploadedUrls.add(ref.url);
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
      for (const field of ["internationalPublishing", "scientificActivity"]) {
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
    const { awardId } = req.body;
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
    const itemUsedUrls = applyItemFiles(req.body, uploadedFiles);
    mirrorAcademicActivityFiles(req.body.scientificActivity);

    const { internationalPublishing, scientificActivity } = req.body;

    const award = await awardPromise;
    if (!award) return stop(404, "AWARD_NOT_FOUND");
    if (award.status !== AWARD_OPEN_STATUS) return stop(400, "AWARD_NOT_OPEN");

    const validationChecks = [];
    if (isPending) {
      validationChecks.push(
        validateRequiredActivityFiles(scientificActivity, internationalPublishing),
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
      internationalPublishing,
      scientificActivity,
    });
    await application.save();
    persisted = true;

    await settleAll([
      uploadedFiles.length > 0
        ? syncItemAttachmentDocs(application, uploadedFiles, applicantId, { isNew: true })
        : null,
    ]);

    if (isPending) await issueReferenceCode(application, award);

    discardUnusedUploads(
      uploadedFiles,
      itemUsedUrls,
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
    const { status: requestedStatus } = req.body;
    const requesterId = getRequesterId(req);
    const privileged = isPrivileged(req.user.role);
    const isOwner = isOwnerOf(application, requesterId);
    const isReviewer = req.user.role === "judge" && isAssignedJudge(application, requesterId);
    const previousStatus = application.status;
    const validationRole =
      roleAwareStatuses && req._editorRole !== "owner" ? req.user.role : "applicant";
    const roleKey = generalStatusRoleOf(validationRole);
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
        !canTransitionGeneralStatus(validationRole, previousStatus, requestedStatus)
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
    const itemUsedUrls = applyItemFiles(req.body, uploadedFiles);

    let award = null;
    if (awardPromise) {
      award = await awardPromise;
      if (!award) return stop(404, "AWARD_NOT_FOUND");
      if (award.status !== AWARD_OPEN_STATUS) return stop(400, "AWARD_NOT_OPEN");
    }

    const touchesItems =
      req.body.internationalPublishing !== undefined || req.body.scientificActivity !== undefined;

    const restore = touchesItems ? createRestorer(application) : null;

    for (const field of ["internationalPublishing", "scientificActivity"]) {
      if (req.body[field] === undefined) continue;
      mergeItemFiles(application[field]?.toObject?.() ?? application[field], req.body[field]);
      if (field === "scientificActivity") mirrorAcademicActivityFiles(req.body[field]);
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

    const validationMode = roleAwareStatuses
      ? roleKey === "applicant"
        ? validationModeFor(application.status)
        : "draft"
      : validationModeFor(application.status);
    const checks = [];
    if (validationMode === "submit" && (touchesItems || isSubmission)) {
      checks.push(
        validateRequiredActivityFiles(
          application.scientificActivity,
          application.internationalPublishing,
        ),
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
      const itemSync =
        touchesItems || uploadedFiles.length > 0
          ? syncItemAttachmentDocs(application, uploadedFiles, requesterId)
          : null;
      const [, itemUrls] = await settleAll([itemSync]);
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
    unlinkFilesLater(itemUrlsToUnlink.filter((url) => !keepUrls.has(url)));
    discardUnusedUploads(uploadedFiles, itemUsedUrls);

    try {
      const cleanNameMap = await restoreCleanFileNames({
        files: uploadedFiles,
        applicationCode: application.referenceCode,
        applicationId: application._id,
        freedUrls: itemUrlsToUnlink,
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
    const justSubmitted = wasDraft && application.status === STATUS.PENDING;

    if (isOwner && justSubmitted) {
      const brief = briefOf(application);
      notifyInBackground("updateApplication", async () => {
        const info = award ?? (await getAward(brief.awardId));
        await notifyAdminsOfNewApplication(brief, info);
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
