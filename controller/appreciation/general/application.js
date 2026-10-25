const mongoose = require("mongoose");
const Application = require("../../../models/appreciation/general/application");
const Attachment = require("../../../models/global/Attachment");
const User = require("../../../models/global/User");
const Award = require("../../../models/global/Award");
const Counter = require("../../../models/global/Counter");
const { sendNotificationToUser, sendNotificationToUsers } = require("../../global/notifications");
const {
  getRequestFiles,
  fileToUrl,
  safeUnlinkByUrl,
  deleteMulterFiles,
} = require("../../../utils/files");
const { renameApplicationFiles } = require("../../../utils/applicationFileNaming");
const { applicantPopulate, judgePopulate, APPLICANT_PROFILE_FIELDS, JUDGE_PROFILE_FIELDS } = require("../../../utils/academicRefs");
const { STATUS, SUPERIORITY_STATUS_VALUES, AWARD_OPEN_STATUS, statusLabel, isEditableStatus, JUDGES_COUNT } = require("../../../utils/applicationStatus");
const { getEffectiveStatus } = require("../../../utils/effectiveStatus");
const { withFieldErrors, fromMongooseErrors } = require("../../../utils/fieldErrors");
const {
  APPRECIATION_REQUIRED_TEXT_FIELDS: REQUIRED_TEXT_FIELDS,
  APPRECIATION_REQUIRED_ITEM_FILES: REQUIRED_ITEM_FILES,
  HINTS: FORM_HINTS,
  VALIDATION_MODES,
  ADMINISTRATIVE_POSITIONS,
  ADMINISTRATIVE_POSITION_PARENT,
} = require("../../../config/formRules");
const { JUDGE_PROGRESS_STATUS, JUDGE_PROGRESS_LABELS } = require("../../../utils/superiority/general/judgeProgress");
const { upsertSuggestedGrades } = require("../../../utils/appreciation/general/appreciationSectorGrades");

const PRIVILEGED_ROLES = ["admin", "supervisor"];
const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);
const getRequesterId = (req) => String(req.user._id || req.user.id);
const isPrivileged = (role) => PRIVILEGED_ROLES.includes(role);
const ok = (res, data, statusCode = 200, extra = {}) => res.status(statusCode).json({ success: true, ...extra, data });
const fail = (res, statusCode, message, extra = {}) => res.status(statusCode).json({ success: false, message, ...withFieldErrors(extra) });

const MSG = {
  INVALID_ID: "صيغة الـ ID غير صحيحة",
  INVALID_DATA: "بيانات غير صالحة",
  APPLICATION_NOT_FOUND: "الطلب غير موجود",
  INVALID_STATUS: "حالة الطلب غير صحيحة",
  AWARD_NOT_FOUND: "الجائزة غير موجودة",
  AWARD_NOT_OPEN: "لا يمكن التقديم على هذه الجائزة إلا عندما تكون الحالة متاح للتقديم",
  INCOMPLETE_PENDING: "بيانات الطلب ناقصة للتحويل إلى معلق",
  FORBIDDEN_EDIT: "غير مسموح لك بتعديل هذا الطلب",
  CANNOT_EDIT_AFTER_REVIEW: "لا يمكن تعديل الطلب بعد بدء مراجعته",
  CANNOT_REVERT_DRAFT: "لا يمكن إرجاع الطلب لحالة مسودة بعد أن أصبح معلقًا",
  CANNOT_CHANGE_STATUS_HERE: "لا يمكن تغيير حالة الطلب من هذا المسار",
  CANNOT_ASSIGN_ON_DRAFT: "لا يمكن تعيين محكمين على طلب مسودة",
  JUDGES_COUNT_RANGE: `يجب تعيين محكّم واحد على الأقل وبحد أقصى ${JUDGES_COUNT} محكّمين`,
  REPLACEMENT_REASON_REQUIRED: "سبب استبدال المحكّم مطلوب",
  NOT_ASSIGNED_JUDGE: "غير مسموح لك، لست من المحكمين المعينين على هذا الطلب",
  CANNOT_JUDGE_DRAFT: "لا يمكن تقييم طلب لم يتم تقديمه بعد",
  CANNOT_DELETE_SUBMITTED: "لا يمكن حذف طلب تم تقديمه",
};

const handleError = (err, res, next) => {
  if (err.name === "ValidationError") {
    const errorsByField = {};
    for (const [path, detail] of Object.entries(err.errors || {})) {
      const key = path || "root";
      if (!(key in errorsByField)) errorsByField[key] = detail?.message || MSG.INVALID_DATA;
    }
    return fail(res, 400, errorsByField[Object.keys(errorsByField)[0]] || MSG.INVALID_DATA, {
      errors: fromMongooseErrors(errorsByField),
      errorsByField,
    });
  }
  if (err.name === "CastError") return fail(res, 400, MSG.INVALID_ID, { errors: [MSG.INVALID_ID], errorsByField: {} });
  return next(err);
};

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
  return keys.length === 1 ? errorsByField[keys[0]] : `بيانات غير صالحة (${keys.length} أخطاء)`;
};

const findApplicationOrFail = async (res, id) => {
  if (!isValidId(id)) { fail(res, 400, MSG.INVALID_ID); return null; }
  const app = await Application.findById(id);
  if (!app) { fail(res, 404, MSG.APPLICATION_NOT_FOUND); return null; }
  return app;
};

const isOwnerOf = (app, userId) => String(app.applicantId?._id || app.applicantId) === userId;
const isAssignedJudge = (app, userId) => (app.judgmentIds || []).some((j) => String(j?._id || j) === userId);
const hidePeerJudgesForJudge = (data, user) => {
  if (!data || !user || user.role !== "judge") return data;
  const myId = String(user._id || user.id);
  const isMe = (judge) => String(judge?._id || judge) === myId;
  if (Array.isArray(data.judgmentIds)) data.judgmentIds = data.judgmentIds.filter(isMe);
  if (Array.isArray(data.judgmentsBy)) data.judgmentsBy = data.judgmentsBy.filter(isMe);
  if (Array.isArray(data.judgeProgress)) data.judgeProgress = data.judgeProgress.filter((item) => isMe(item?.judgeId));
  delete data.finalAvgScore;
  return data;
};

const normalizeArabic = (v) => String(v || "").replace(/ى/g, "ي").replace(/\s+/g, " ").trim();
const normalizeKeys = (map) => Object.fromEntries(Object.entries(map).map(([k, v]) => [normalizeArabic(k), v]));
const PRIZE_PREFIX = normalizeKeys({ "جائزة الجامعة التقديرية": "A", "جائزة الجامعة التشجيعية": "E", "جائزة الجامعة للتفوق": "S", "جائزة مساهمة تكليف النشر العلمى": "SP" });
const SECTOR_PREFIX = normalizeKeys({ "العلوم والبحث العلمى التطبيقى": "GA", "العلوم الإنسانية والتربوية والتجارية": "HA" });
const buildReferencePrefix = (prizeTitle, categoryTitle) => `${PRIZE_PREFIX[normalizeArabic(prizeTitle)] || "APP"}${SECTOR_PREFIX[normalizeArabic(categoryTitle)] || ""}`;

const getAward = (awardId) => Award.findById(awardId).select("status title category type").lean().exec();
const referenceArgs = (award) => ({ prizeTitle: award?.type?.title, categoryTitle: award?.category?.title });
const nextReferenceCode = async ({ prizeTitle, categoryTitle }) => {
  const prefix = buildReferencePrefix(prizeTitle, categoryTitle);
  const counterKey = [normalizeArabic(prizeTitle), normalizeArabic(categoryTitle)].filter(Boolean).join(" - ") || prefix;
  const counter = await Counter.findByIdAndUpdate(counterKey, { $inc: { seq: 1 } }, { returnDocument: "after", upsert: true });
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
  } catch (err) { console.error("renameApplicationFiles failed:", err.message); return false; }
};

const issueReferenceCode = async (application, award) => {
  application.referenceCode = await nextReferenceCode(referenceArgs(award));
  await application.save({ validateModifiedOnly: true });
  const renamed = await renameApplicationFilesWithCode(application);
  if (!renamed) return;
  try { await application.save({ validateModifiedOnly: true }); } catch (err) {
    console.error(`issueReferenceCode: فشل حفظ روابط الملفات (${application._id}):`, err.message);
    throw err;
  }
};

const hasText = (v) => Boolean(v && String(v).trim());
const isFilled = (v) => typeof v === "boolean" || typeof v === "number" || hasText(v);
const getAttachmentsObj = (attachments) => attachments && typeof attachments === "object" && !Array.isArray(attachments) ? (attachments instanceof Map ? Object.fromEntries(attachments) : { ...attachments }) : {};
const splitPath = (p) => String(p).split(".");
const getByPath = (root, path) => splitPath(path).reduce((acc, key) => (acc == null ? acc : acc[key]), root);

const buildAttachmentsList = (application, attachmentDocs) => {
  const base = (att) => ({
    _id: att._id,
    kind: att.journalEntryId ? "research" : "item",
    category: att.category,
    url: att.url,
    fileName: att.fileName,
    originalName: att.originalName || att.fileName,
    label: att.label || null,
    displayName: att.label || att.originalName || att.fileName,
    mimeType: att.mimeType,
    isImage: String(att.mimeType || "").startsWith("image/"),
    ...(att.createdAt ? { createdAt: att.createdAt } : {}),
  });
  return attachmentDocs.map((att) => {
    const b = base(att);
    if (att.journalEntryId) {
      return { ...b, journalEntryId: att.journalEntryId, entryIndex: 0, researchTitle: null };
    }
    return { ...b, itemType: att.itemType ?? null, itemId: att.itemId ?? null };
  });
};

const toApiApplication = async (application, attachmentDocs, viewer) => {
  const docs = attachmentDocs || await Attachment.find({ applicationId: application._id }).lean();
  const plain = typeof application.toObject === "function" ? application.toObject({ flattenMaps: true }) : application;
  const shaped = { ...plain, attachments: buildAttachmentsList(plain, docs) };
  if (Array.isArray(shaped.judgeProgress)) {
    shaped.judgeProgress = shaped.judgeProgress.map((item) => ({ ...item, statusLabel: JUDGE_PROGRESS_LABELS[item?.status] || null }));
  }
  shaped.effectiveStatus = getEffectiveStatus(shaped);
  return hidePeerJudgesForJudge(shaped, viewer);
};

const shapeApplication = (data, docs, viewer) => toApiApplication({ ...data }, docs, viewer);

const validateAdministrativePositions = (scientificActivity) => {
  const errors = []; const errorsByField = {};
  const activities = scientificActivity?.communityActivities;
  if (!Array.isArray(activities)) return { errors, errorsByField };
  activities.forEach((activity, idx) => {
    const titles = Array.isArray(activity?.title) ? activity.title : [];
    if (!titles.includes(ADMINISTRATIVE_POSITION_PARENT)) return;
    const position = String(activity?.administrativePosition || "").trim();
    if (position && ADMINISTRATIVE_POSITIONS.includes(position)) return;
    const path = `scientificActivity.communityActivities.${idx}.administrativePosition`;
    const message = "المنصب الإداري غير موجود في القائمة المسموحة";
    errorsByField[path] = message;
    errors.push({ code: "ADMINISTRATIVE_POSITION_INVALID", field: path, message, hint: FORM_HINTS.administrativePosition || "" });
  });
  return { errors, errorsByField };
};

const validateRequiredActivityFiles = (scientificActivity, internationalPublishing) => {
  const errors = []; const errorsByField = {}; const root = { scientificActivity, internationalPublishing };
  const add = (path, label) => {
    const message = `يرجى رفع ملف إثبات لبند «${label}».`;
    if (!errorsByField[path]) errorsByField[path] = message;
    errors.push({ code: "FILE_REQUIRED", field: path, message, hint: "ارفع ملف الإثبات (PDF أو JPG/PNG، بحد أقصى 100 ميجابايت)." });
  };
  for (const [path, label] of REQUIRED_ITEM_FILES) {
    const item = getByPath(root, path);
    if (!item || item.active !== true || (item.pdf || item.image)) continue;
    add(path, label);
  }
  const publishedWorks = Array.isArray(scientificActivity?.publishedWorks) ? scientificActivity.publishedWorks : [];
  publishedWorks.forEach((work, idx) => { if (!work || work.pdf || work.image) return; add(`scientificActivity.publishedWorks.${idx}`, `مؤلف علمي رقم ${idx + 1}`); });
  const publishing = internationalPublishing || {};
  const publishingEntered = Number(publishing.hIndex) > 0 || Number(publishing.citations) > 0;
  if (publishingEntered && !(publishing.pdf || publishing.image)) add("internationalPublishing", "النشر العلمي الدولي");
  return { errors, errorsByField };
};

const validationModeFor = (status) => (status === STATUS.DRAFT ? "draft" : "submit");
const normalizeTitleList = (v) => (Array.isArray(v) ? v : v ? [v] : []).map((t) => String(t || "").trim()).filter(Boolean);

const createApplication = async (req, res, next) => {
  const uploadedFiles = getRequestFiles(req);
  let application = null; let persisted = false;
  const stop = (statusCode, message, extra) => { deleteMulterFiles(uploadedFiles); return fail(res, statusCode, message, extra); };
  try {
    const { awardId, scientificActivity, internationalPublishing } = req.body;
    const status = req.body.status || STATUS.DRAFT;
    const isPending = status === STATUS.PENDING;
    const applicantId = getRequesterId(req);
    if (!isValidId(awardId)) return stop(400, MSG.INVALID_ID);
    if (![STATUS.DRAFT, STATUS.PENDING].includes(status)) return stop(400, MSG.INVALID_STATUS);
    const awardPromise = getAward(awardId);
    await renameApplicationFiles(uploadedFiles);
    const itemUsedUrls = new Set();
    for (const file of uploadedFiles) {
      const match = /^(pdf|image)__(.+)$/.exec(file.fieldname);
      if (!match) continue;
      const [, field, path] = match;
      const url = fileToUrl(file);
      const current = getByPath(req.body, path);
      if (current && typeof current === "object") { current[field] = url; itemUsedUrls.add(url); continue; }
      setByPath(req.body, path, { [field]: url }); itemUsedUrls.add(url);
    }
    const award = await awardPromise;
    if (!award) return stop(404, MSG.AWARD_NOT_FOUND);
    if (award.status !== AWARD_OPEN_STATUS) return stop(400, MSG.AWARD_NOT_OPEN);

    const mode = validationModeFor(status);
    const checks = [validateAdministrativePositions(scientificActivity || {})];
    if (mode === "submit") checks.push(validateRequiredActivityFiles(scientificActivity || {}, internationalPublishing || {}));
    const errors = checks.flatMap((c) => c.errors || []);
    const errorsByField = Object.assign({}, ...checks.map((c) => c.errorsByField || {}));
    if (errors.length > 0) return stop(400, MSG.INCOMPLETE_PENDING, { errors, errorsByField, code: "INCOMPLETE_PENDING" });

    application = new Application({
      referenceCode: null,
      awardId,
      applicantId,
      status,
      statusHistory: isPending ? [{ from: STATUS.DRAFT, to: STATUS.PENDING, changedBy: applicantId }] : [],
      internationalPublishing: internationalPublishing || {},
      scientificActivity: scientificActivity || {},
    });
    await application.save();
    persisted = true;

    await upsertSuggestedGrades(application);
    if (isPending) {
      await issueReferenceCode(application, award);
    }
    const docs = await Attachment.find({ applicationId: application._id }).lean();
    return res.status(201).json({ success: true, data: await toApiApplication(application, docs, req.user) });
  } catch (err) {
    if (persisted) await Application.deleteOne({ _id: application?._id }).catch(() => {});
    deleteMulterFiles(uploadedFiles);
    return handleError(err, res, next);
  }
};

const updateApplication = async (req, res, next) => {
  const uploadedFiles = getRequestFiles(req);
  const application = req._existingApplication;
  const stop = (sc, msg, extra) => { deleteMulterFiles(uploadedFiles); return fail(res, sc, msg, extra); };
  if (!application) return stop(404, MSG.APPLICATION_NOT_FOUND);
  try {
    const { scientificActivity, internationalPublishing, status: requestedStatus } = req.body;
    const requesterId = getRequesterId(req);
    const isOwner = isOwnerOf(application, requesterId);
    const privileged = isPrivileged(req.user.role);
    if (!isOwner && !privileged) return stop(403, MSG.FORBIDDEN_EDIT);
    const previousStatus = application.status;
    if (requestedStatus === STATUS.DRAFT && previousStatus !== STATUS.DRAFT) return stop(400, MSG.CANNOT_REVERT_DRAFT);
    if (requestedStatus && requestedStatus !== previousStatus && !(previousStatus === STATUS.DRAFT && requestedStatus === STATUS.PENDING)) return stop(400, MSG.CANNOT_CHANGE_STATUS_HERE);
    if (previousStatus !== STATUS.DRAFT && !isEditableStatus(previousStatus) && !privileged) return stop(403, MSG.CANNOT_EDIT_AFTER_REVIEW);

    const isSubmission = previousStatus === STATUS.DRAFT && requestedStatus === STATUS.PENDING;
    if (isSubmission) {
      const award = await getAward(application.awardId);
      if (!award) return stop(404, MSG.AWARD_NOT_FOUND);
      if (award.status !== AWARD_OPEN_STATUS) return stop(400, MSG.AWARD_NOT_OPEN);
      const mode = "submit";
      const checks = [validateAdministrativePositions(scientificActivity || application.scientificActivity || {}), validateRequiredActivityFiles(scientificActivity || application.scientificActivity || {}, internationalPublishing || application.internationalPublishing || {})];
      const errors = checks.flatMap((c) => c.errors || []);
      const errorsByField = Object.assign({}, ...checks.map((c) => c.errorsByField || {}));
      if (errors.length > 0) return stop(400, MSG.INCOMPLETE_PENDING, { errors, errorsByField, code: "INCOMPLETE_PENDING" });
    }

    for (const file of uploadedFiles) {
      const match = /^(pdf|image)__(.+)$/.exec(file.fieldname);
      if (!match) continue;
      const [, field, path] = match; const url = fileToUrl(file);
      const current = getByPath(req.body, path);
      if (current && typeof current === "object") { current[field] = url; } else { setByPath(req.body, path, { [field]: url }); }
    }

    if (scientificActivity !== undefined) application.scientificActivity = scientificActivity;
    if (internationalPublishing !== undefined) application.internationalPublishing = internationalPublishing;
    if (requestedStatus) {
      application.status = requestedStatus;
      if (isSubmission) application.statusHistory.push({ from: STATUS.DRAFT, to: STATUS.PENDING, changedBy: requesterId });
    }
    await application.save();
    await upsertSuggestedGrades(application);
    const docs = await Attachment.find({ applicationId: application._id }).lean();
    return res.status(200).json({ success: true, data: await toApiApplication(application, docs, req.user) });
  } catch (err) { deleteMulterFiles(uploadedFiles); return handleError(err, res, next); }
};

const deleteApplication = async (req, res, next) => {
  const application = req._existingApplication;
  const stop = (sc, msg) => fail(res, sc, msg);
  if (!application) return stop(404, MSG.APPLICATION_NOT_FOUND);
  if (application.status === STATUS.PENDING) return stop(403, MSG.CANNOT_DELETE_SUBMITTED);
  await Application.deleteOne({ _id: application._id });
  await Attachment.deleteMany({ applicationId: application._id });
  return res.status(200).json({ success: true, message: "تم حذف الطلب" });
};

const getApplication = async (req, res, next) => {
  const application = req._existingApplication || await findApplicationOrFail(res, req.params.id);
  if (!application) return;
  const canView = isOwnerOf(application, String(req.user?._id || req.user?.id)) || isPrivileged(req.user?.role) || (req.user?.role === "judge" && isAssignedJudge(application, String(req.user?._id || req.user?.id)));
  if (!canView && application.status === STATUS.DRAFT && !isPrivileged(req.user?.role)) return fail(res, 403, "غير مسموح لك بعرض هذا الطلب المسودة");
  const docs = await Attachment.find({ applicationId: application._id }).lean();
  return res.status(200).json({ success: true, data: await toApiApplication(application, docs, req.user) });
};

const getAllApplications = async (req, res, next) => {
  const list = await Application.find({}).sort({ createdAt: -1 }).lean();
  const results = [];
  for (const app of list) {
    const docs = await Attachment.find({ applicationId: app._id }).lean();
    results.push(await toApiApplication(app, docs, req.user));
  }
  return res.status(200).json({ success: true, data: results });
};

const updateApplicationStatus = async (req, res, next) => {
  const application = req._existingApplication || await findApplicationOrFail(res, req.params.id);
  if (!application) return;
  if (!isPrivileged(req.user?.role) && !isOwnerOf(application, String(req.user?._id || req.user?.id))) return fail(res, 403, MSG.FORBIDDEN_EDIT);
  if (req.body.status === STATUS.DRAFT && application.status !== STATUS.DRAFT) return fail(res, 400, MSG.CANNOT_REVERT_DRAFT);
  if (req.body.status && req.body.status !== application.status && !(application.status === STATUS.DRAFT && req.body.status === STATUS.PENDING)) return fail(res, 400, MSG.CANNOT_CHANGE_STATUS_HERE);
  application.status = req.body.status || application.status;
  await application.save();
  return res.status(200).json({ success: true, data: await toApiApplication(application, await Attachment.find({ applicationId: application._id }).lean(), req.user) });
};

const getApplicationByUserId = async (req, res, next) => {
  try {
    const requesterId = getRequesterId(req);
    const targetUserId = req.params.userId || requesterId;
    if (!isValidId(targetUserId)) return fail(res, 400, MSG.INVALID_ID);
    const isOwner = String(targetUserId) === String(requesterId);
    if (!isOwner && !isPrivileged(req.user?.role)) return fail(res, 403, "غير مسموح لك بعرض طلبات هذا المستخدم");
    const filter = { applicantId: targetUserId };
    if (!isOwner) filter.status = { $ne: STATUS.DRAFT };
    const applications = await Application.find(filter).sort({ createdAt: -1 }).lean();
    const results = [];
    for (const app of applications) {
      const docs = await Attachment.find({ applicationId: app._id }).lean();
      results.push(await toApiApplication(app, docs, req.user));
    }
    return res.status(200).json({ success: true, data: results });
  } catch (err) { return next(err); }
};

const getJudgeApplications = async (req, res, next) => {
  try {
    const judgeId = getRequesterId(req);
    const filter = { judgmentIds: judgeId, status: { $ne: STATUS.DRAFT } };
    const applications = await Application.find(filter).sort({ createdAt: -1 }).lean();
    const results = [];
    for (const app of applications) {
      const docs = await Attachment.find({ applicationId: app._id }).lean();
      results.push(await toApiApplication(app, docs, req.user));
    }
    return res.status(200).json({ success: true, data: results });
  } catch (err) { return next(err); }
};

const assignJudgers = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;
    if (application.status === STATUS.DRAFT) return fail(res, 400, "لا يمكن تعيين محكمين على طلب مسودة");
    const { judgeIds, reason } = req.body;
    if (!Array.isArray(judgeIds)) return fail(res, 400, "قائمة المحكّمين مطلوبة");
    const uniqueJudgeIds = [...new Set(judgeIds.map(String))];
    if (uniqueJudgeIds.length < 1 || uniqueJudgeIds.length > JUDGES_COUNT) return fail(res, 400, `يجب تعيين محكّم واحد وبحد أقصى ${JUDGES_COUNT}`);
    if (!uniqueJudgeIds.every(isValidId)) return fail(res, 400, MSG.INVALID_ID);
    const previousJudges = new Set((application.judgmentIds || []).map(String));
    const replacedJudgeIds = [...previousJudges].filter(id => !uniqueJudgeIds.includes(id));
    application.judgmentIds = uniqueJudgeIds;
    application.judgeProgress = uniqueJudgeIds.map(id => ({ judgeId: id, status: "not_started", startedAt: null, finishedAt: null }));
    await application.save();
    return res.status(200).json({ success: true, data: await toApiApplication(application, await Attachment.find({ applicationId: application._id }).lean(), req.user) });
  } catch (err) { return handleError(err, res, next); }
};

const startJudging = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;
    const judgeId = getRequesterId(req);
    if (!(application.judgmentIds || []).map(String).includes(String(judgeId))) return fail(res, 403, "غير مسموح لك، لست من المحكمين");
    if (application.status === STATUS.DRAFT) return fail(res, 400, "لا يمكن تقييم طلب لم يتم تقديمه بعد");
    const progress = (application.judgeProgress || []).find(p => String(p.judgeId) === String(judgeId));
    if (!progress) return fail(res, 500, "تقدم المحكم غير موجود");
    progress.status = "started";
    progress.startedAt = new Date();
    await application.save();
    return res.status(200).json({ success: true, data: await toApiApplication(application, await Attachment.find({ applicationId: application._id }).lean(), req.user) });
  } catch (err) { return handleError(err, res, next); }
};

const finishJudging = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;
    const judgeId = getRequesterId(req);
    if (!(application.judgmentIds || []).map(String).includes(String(judgeId))) return fail(res, 403, "غير مسموح لك، لست من المحكمين");
    const progress = (application.judgeProgress || []).find(p => String(p.judgeId) === String(judgeId));
    if (!progress || progress.status !== "started") return fail(res, 400, "يجب بدء التحكيم أولاً");
    progress.status = "finished";
    progress.finishedAt = new Date();
    await application.save();
    return res.status(200).json({ success: true, data: await toApiApplication(application, await Attachment.find({ applicationId: application._id }).lean(), req.user) });
  } catch (err) { return handleError(err, res, next); }
};

module.exports = {
  createApplication,
  updateApplication,
  deleteApplication,
  getApplication,
  getAllApplications,
  updateApplicationStatus,
  validateAdministrativePositions,
  getApplicationByUserId,
  getJudgeApplications,
  assignJudgers,
  startJudging,
  finishJudging,
};
