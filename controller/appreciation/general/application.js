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
const { renameApplicationFiles, renameUploadedFiles } = require("../../../utils/applicationFileNaming");
const {
  normalizeItemFieldPath,
  mergeItemFiles,
} = require("../../../utils/generalSectorFiles");
const { applicantPopulate, judgePopulate, APPLICANT_PROFILE_FIELDS, JUDGE_PROFILE_FIELDS } = require("../../../utils/academicRefs");
const { STATUS, SUPERIORITY_STATUS_VALUES, AWARD_OPEN_STATUS, statusLabel, isEditableStatus, JUDGES_COUNT } = require("../../../utils/applicationStatus");
const { getEffectiveStatus } = require("../../../utils/effectiveStatus");
const { withFieldErrors } = require("../../../utils/fieldErrors");
const {
  APPRECIATION_REQUIRED_ITEM_FILES: REQUIRED_ITEM_FILES,
  HINTS: FORM_HINTS,
  VALIDATION_MODES,
  ADMINISTRATIVE_POSITIONS,
  ADMINISTRATIVE_POSITION_PARENT,
  GLOBAL_ERRORS,
} = require("../../../config/formRules");
const { JUDGE_PROGRESS_STATUS, JUDGE_PROGRESS_LABELS } = require("../../../utils/judgeProgress");
const { upsertSuggestedGrades } = require("../../../utils/appreciation/general/appreciationSectorGrades");

const PRIVILEGED_ROLES = ["admin", "supervisor"];
const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);
const getRequesterId = (req) => String(req.user._id || req.user.id);
const isPrivileged = (role) => PRIVILEGED_ROLES.includes(role);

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
const setByPath = (root, path, value) => {
  const parts = splitPath(path);
  let current = root;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    if (current[key] == null || typeof current[key] !== "object") {
      current[key] = /^\d+$/.test(parts[i + 1]) ? [] : {};
    }
    current = current[key];
  }
  current[parts[parts.length - 1]] = value;
};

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
    const message = `يُرجى رفع ملف إثبات لبند «${label}».`;
    if (!errorsByField[path]) errorsByField[path] = message;
    errors.push({ code: "FILE_REQUIRED", field: path, message, hint: "يُرجى رفع ملف الإثبات (PDF أو JPG/PNG، بحد أقصى 100 ميجابايت)." });
  };
  for (const [path, label] of REQUIRED_ITEM_FILES) {
    const item = getByPath(root, path);
    if (!item || item.active !== true || (item.pdf || item.image)) continue;
    add(path, label);
  }
  const publishedWorks = Array.isArray(scientificActivity?.publishedWorks) ? scientificActivity.publishedWorks : [];
  publishedWorks.forEach((work, idx) => { if (!work || work.pdf || work.image) return; add(`scientificActivity.publishedWorks.${idx}`, `مؤلف علمي رقم ${idx + 1}`); });
  return { errors, errorsByField };
};

const validationModeFor = (status) => (status === STATUS.DRAFT ? "draft" : "submit");
const normalizeTitleList = (v) => (Array.isArray(v) ? v : v ? [v] : []).map((t) => String(t || "").trim()).filter(Boolean);

const createApplication = async (req, res, next) => {
  const uploadedFiles = getRequestFiles(req);
  let application = null; let persisted = false;
    try {
    const { awardId, scientificActivity, internationalPublishing } = req.body;
    const status = req.body.status || STATUS.DRAFT;
    const isPending = status === STATUS.PENDING;
    const applicantId = getRequesterId(req);
    if (!isValidId(awardId)) {
      deleteMulterFiles(uploadedFiles);
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    if (![STATUS.DRAFT, STATUS.PENDING].includes(status)) {
      deleteMulterFiles(uploadedFiles);
      return res.status(400).json({ success: false, code: "INVALID_STATUS", ...GLOBAL_ERRORS.INVALID_STATUS });
    }
    const awardPromise = getAward(awardId);
    // معرّف الطلب يتولّد قبل الملفات عشان كل اسم يبقى مرتبط بالطلب من أول رفعة.
    const draftId = new Application()._id;
    await renameUploadedFiles(uploadedFiles, { applicationId: draftId });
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
    if (!award) {
      deleteMulterFiles(uploadedFiles);
      return res.status(404).json({ success: false, code: "AWARD_NOT_FOUND", ...GLOBAL_ERRORS.AWARD_NOT_FOUND });
    }
    if (award.status !== AWARD_OPEN_STATUS) {
      deleteMulterFiles(uploadedFiles);
      return res.status(400).json({ success: false, code: "AWARD_NOT_OPEN", ...GLOBAL_ERRORS.AWARD_NOT_OPEN });
    }

    const mode = validationModeFor(status);
    const checks = [validateAdministrativePositions(scientificActivity || {})];
    if (mode === "submit") checks.push(validateRequiredActivityFiles(scientificActivity || {}, internationalPublishing || {}));
    const errors = checks.flatMap((c) => c.errors || []);
    const errorsByField = Object.assign({}, ...checks.map((c) => c.errorsByField || {}));
    if (errors.length > 0) {
      deleteMulterFiles(uploadedFiles);
      return res.status(400).json({ success: false, code: "INCOMPLETE_PENDING", ...GLOBAL_ERRORS.INCOMPLETE_PENDING, ...withFieldErrors({ errors, errorsByField }) });
    }

    application = new Application({
      _id: draftId,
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
    return next(err);
  }
};

const updateApplication = async (req, res, next) => {
  const uploadedFiles = getRequestFiles(req);
  const application = req._existingApplication;
    if (!application) {
      deleteMulterFiles(uploadedFiles);
      return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
    }
  try {
    const { scientificActivity, internationalPublishing, status: requestedStatus } = req.body;
    const requesterId = getRequesterId(req);
    const isOwner = isOwnerOf(application, requesterId);
    const privileged = isPrivileged(req.user.role);
    if (!isOwner && !privileged) {
      deleteMulterFiles(uploadedFiles);
      return res.status(403).json({ success: false, code: "FORBIDDEN_EDIT", ...GLOBAL_ERRORS.FORBIDDEN_EDIT });
    }
    const previousStatus = application.status;
    if (requestedStatus === STATUS.DRAFT && previousStatus !== STATUS.DRAFT) {
      deleteMulterFiles(uploadedFiles);
      return res.status(400).json({ success: false, code: "CANNOT_REVERT_DRAFT", ...GLOBAL_ERRORS.CANNOT_REVERT_DRAFT });
    }
    if (requestedStatus && requestedStatus !== previousStatus && !(previousStatus === STATUS.DRAFT && requestedStatus === STATUS.PENDING)) {
      deleteMulterFiles(uploadedFiles);
      return res.status(400).json({ success: false, code: "CANNOT_CHANGE_STATUS_HERE", ...GLOBAL_ERRORS.CANNOT_CHANGE_STATUS_HERE });
    }
    if (previousStatus !== STATUS.DRAFT && !isEditableStatus(previousStatus) && !privileged) {
      deleteMulterFiles(uploadedFiles);
      return res.status(403).json({ success: false, code: "CANNOT_EDIT_AFTER_REVIEW", ...GLOBAL_ERRORS.CANNOT_EDIT_AFTER_REVIEW });
    }

    // كل ملف جديد ياخد اسم مرتبط بالطلب فور رفعه (رقم الطلب أو رقمه المؤقت).
    await renameUploadedFiles(uploadedFiles, {
      applicationCode: application.referenceCode,
      applicationId: application._id,
    });

    // ملفات عناصر الأنشطة: نوحّد المسار (أقواس/نقطتين) ونضعها في الـbody قبل الفحص،
    // مع الإبقاء على الملفات المحفوظة سابقًا إن لم يُرسل بديل.
    for (const file of uploadedFiles) {
      const match = /^(pdf|image)__(.+)$/.exec(file.fieldname);
      if (!match) continue;
      const [, field, rawPath] = match;
      const itemPath = normalizeItemFieldPath(rawPath);
      const url = fileToUrl(file);
      const current = getByPath(req.body, itemPath);
      if (current && typeof current === "object") {
        current[field] = url;
      } else {
        setByPath(req.body, itemPath, { [field]: url });
      }
    }
    if (scientificActivity !== undefined) {
      mergeItemFiles(
        application.scientificActivity?.toObject?.() ?? application.scientificActivity,
        scientificActivity,
      );
    }
    if (internationalPublishing !== undefined) {
      mergeItemFiles(
        application.internationalPublishing?.toObject?.() ?? application.internationalPublishing,
        internationalPublishing,
      );
    }

    const isSubmission = previousStatus === STATUS.DRAFT && requestedStatus === STATUS.PENDING;
    let award = null;
    if (isSubmission) {
      award = await getAward(application.awardId);
      if (!award) {
        deleteMulterFiles(uploadedFiles);
        return res.status(404).json({ success: false, code: "AWARD_NOT_FOUND", ...GLOBAL_ERRORS.AWARD_NOT_FOUND });
      }
      if (award.status !== AWARD_OPEN_STATUS) {
        deleteMulterFiles(uploadedFiles);
        return res.status(400).json({ success: false, code: "AWARD_NOT_OPEN", ...GLOBAL_ERRORS.AWARD_NOT_OPEN });
      }
      const mode = "submit";
      const checks = [validateAdministrativePositions(scientificActivity || application.scientificActivity || {}), validateRequiredActivityFiles(scientificActivity || application.scientificActivity || {}, internationalPublishing || application.internationalPublishing || {})];
      const errors = checks.flatMap((c) => c.errors || []);
      const errorsByField = Object.assign({}, ...checks.map((c) => c.errorsByField || {}));
      if (errors.length > 0) {
        deleteMulterFiles(uploadedFiles);
        return res.status(400).json({ success: false, code: "INCOMPLETE_PENDING", ...GLOBAL_ERRORS.INCOMPLETE_PENDING, ...withFieldErrors({ errors, errorsByField }) });
      }
    }

    if (scientificActivity !== undefined) application.scientificActivity = scientificActivity;
    if (internationalPublishing !== undefined) application.internationalPublishing = internationalPublishing;
    if (requestedStatus) {
      application.status = requestedStatus;
      if (isSubmission) application.statusHistory.push({ from: STATUS.DRAFT, to: STATUS.PENDING, changedBy: requesterId });
    }
    await application.save();
    await upsertSuggestedGrades(application);
    if (isSubmission) await issueReferenceCode(application, award);
    const docs = await Attachment.find({ applicationId: application._id }).lean();
    return res.status(200).json({ success: true, data: await toApiApplication(application, docs, req.user) });
  } catch (err) { deleteMulterFiles(uploadedFiles); return next(err); }
};

const deleteApplication = async (req, res, next) => {
  try {
    const application = req._existingApplication || await Application.findById(req.params.id);
    if (!application) return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });

    const requesterId = getRequesterId(req);
    const isOwner = isOwnerOf(application, requesterId);
    if (!isOwner && !isPrivileged(req.user?.role)) return res.status(403).json({ success: false, code: "FORBIDDEN_DELETE", ...GLOBAL_ERRORS.FORBIDDEN_DELETE });
    // المالك يحذف المسودة فقط — الطلب المقدَّم للإدارة عبر قرار منفصل
    if (isOwner && !isPrivileged(req.user?.role) && application.status !== STATUS.DRAFT) {
      return res.status(403).json({ success: false, code: "FORBIDDEN_DELETE_SUBMITTED", ...GLOBAL_ERRORS.FORBIDDEN_DELETE_SUBMITTED });
    }

    const attachments = await Attachment.find({ applicationId: application._id }).lean();
    const urlsToDelete = new Set(attachments.map((att) => att.url).filter(Boolean));

    await application.deleteOne();
    await Attachment.deleteMany({ applicationId: application._id });
    // تنظيف الدرجات والتقييمات المرتبطة (في الخلفية — فشلها مبيأثرش على الرد)
    const Grades = require("../../../models/appreciation/general/grades");
    const Evaluation = require("../../../models/appreciation/general/evaluation");
    Promise.all([
      Grades.deleteMany({ application: application._id }).catch((err) => console.error("deleteApplication: فشل تنظيف الدرجات", err.message)),
      Evaluation.deleteMany({ application: application._id }).catch((err) => console.error("deleteApplication: فشل تنظيف التقييمات", err.message)),
    ]);
    for (const url of urlsToDelete) {
      safeUnlinkByUrl(url).catch(() => {});
    }
    return res.status(200).json({ success: true, message: "تم حذف الطلب وكل الملفات المرتبطة به" });
  } catch (err) { return next(err); }
};

const getApplication = async (req, res, next) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
  }
  const application = req._existingApplication || await Application.findById(req.params.id);
  if (!application) {
    return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
  }
  const canView = isOwnerOf(application, String(req.user?._id || req.user?.id)) || isPrivileged(req.user?.role) || (req.user?.role === "judge" && isAssignedJudge(application, String(req.user?._id || req.user?.id)));
  // نفس قواعد المصنع: صاحبه دايمًا | الإدارة والمحكّم المعيّن لأي طلب مش مسودة
  if (!canView || (application.status === STATUS.DRAFT && !isPrivileged(req.user?.role))) return res.status(403).json({ success: false, code: "FORBIDDEN_VIEW", ...GLOBAL_ERRORS.FORBIDDEN_VIEW });
  const docs = await Attachment.find({ applicationId: application._id }).lean();
  return res.status(200).json({ success: true, data: await toApiApplication(application, docs, req.user) });
};

const getAllApplications = async (req, res, next) => {
  const list = await Application.find({}).sort({ createdAt: -1 }).lean();
  const docs = await Attachment.find({ applicationId: { $in: list.map((app) => app._id) } }).lean();
  const docsByApplication = new Map();
  for (const doc of docs) {
    const key = String(doc.applicationId);
    if (!docsByApplication.has(key)) docsByApplication.set(key, []);
    docsByApplication.get(key).push(doc);
  }
  const results = await Promise.all(
    list.map((app) => toApiApplication(app, docsByApplication.get(String(app._id)) || [], req.user)),
  );
  return res.status(200).json({ success: true, data: results });
};

const updateApplicationStatus = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    const application = req._existingApplication || await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
    }
    // تغيير حالة الطلب للإدارة والمشرف فقط — التقديم بيتم من استمارة
    // صاحب الطلب (PUT /:id مع isSubmission) مش من هنا
    if (!isPrivileged(req.user?.role)) {
      return res.status(403).json({ success: false, code: "CANNOT_CHANGE_STATUS_HERE", ...GLOBAL_ERRORS.CANNOT_CHANGE_STATUS_HERE });
    }
    if (req.body.status === STATUS.EVALUATED && req.user?.role === "judge") {
      return res.status(403).json({ success: false, code: "JUDGE_EVALUATED_ADMIN_ONLY", ...GLOBAL_ERRORS.JUDGE_EVALUATED_ADMIN_ONLY });
    }

    const previousStatus = application.status;
    const newStatus = req.body.status;

    if (!SUPERIORITY_STATUS_VALUES.includes(newStatus)) {
      return res.status(400).json({ success: false, code: "INVALID_STATUS", ...GLOBAL_ERRORS.INVALID_STATUS });
    }
    if (newStatus === STATUS.DRAFT) {
      return res.status(400).json({ success: false, code: "CANNOT_SET_DRAFT", ...GLOBAL_ERRORS.CANNOT_SET_DRAFT });
    }
    // الطلب لسه مسودة: التقديم من استمارة صاحب الطلب، مش من هنا
    if (previousStatus === STATUS.DRAFT) {
      return res.status(400).json({ success: false, code: "CANNOT_CHANGE_UNSUBMITTED", ...GLOBAL_ERRORS.CANNOT_CHANGE_UNSUBMITTED });
    }
    if (previousStatus === newStatus) {
      return res.status(400).json({ success: false, code: "APPLICATION_SAME_STATUS", ...GLOBAL_ERRORS.APPLICATION_SAME_STATUS });
    }

    const reason = String(req.body.reason || "").trim();
    application.status = newStatus;
    application.statusReason = reason ? reason : null;
    application.statusHistory.push({ from: previousStatus, to: newStatus, changedBy: getRequesterId(req) });
    await application.save();

    // إشعار صاحب الطلب في الخلفية (فشله مبيأثرش على الرد)
    const awardPromise = getAward(application.awardId);
    const applicantId = String(application.applicantId?._id || application.applicantId);
    Promise.all([awardPromise])
      .then(([award]) =>
        sendNotificationToUser({
          userId: applicantId,
          title: "تحديث حالة طلبك",
          message: `تم تغيير حالة طلبك على جائزة "${award?.title || ""}" إلى "${statusLabel(newStatus)}"${reason ? ` — السبب: ${reason}` : ""}`,
          notificationType: "APPLICATION_STATUS_CHANGED",
          category: award?.category,
          type: award?.type,
          awardId: application.awardId,
          link: "applicant/my-applications",
        }),
      )
      .catch((err) => console.error("updateApplicationStatus: فشل إرسال الإشعارات", err.message));

    return res.status(200).json({ success: true, data: await toApiApplication(application, await Attachment.find({ applicationId: application._id }).lean(), req.user) });
  } catch (err) {
    return next(err);
  }
};

const getApplicationByUserId = async (req, res, next) => {
  try {
    const requesterId = getRequesterId(req);
    const targetUserId = req.params.userId || requesterId;
    if (!isValidId(targetUserId)) return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    const isOwner = String(targetUserId) === String(requesterId);
    if (!isOwner && !isPrivileged(req.user?.role)) return res.status(403).json({ success: false, code: "FORBIDDEN_VIEW_USER", ...GLOBAL_ERRORS.FORBIDDEN_VIEW_USER });
    const filter = { applicantId: targetUserId };
    if (!isOwner) filter.status = { $ne: STATUS.DRAFT };
    const applications = await Application.find(filter).sort({ createdAt: -1 }).lean();
    const docs = await Attachment.find({ applicationId: { $in: applications.map((app) => app._id) } }).lean();
    const docsByApplication = new Map();
    for (const doc of docs) {
      const key = String(doc.applicationId);
      if (!docsByApplication.has(key)) docsByApplication.set(key, []);
      docsByApplication.get(key).push(doc);
    }
    const results = await Promise.all(
      applications.map((app) => toApiApplication(app, docsByApplication.get(String(app._id)) || [], req.user)),
    );
    return res.status(200).json({ success: true, data: results });
  } catch (err) { return next(err); }
};

const getJudgeApplications = async (req, res, next) => {
  try {
    const judgeId = getRequesterId(req);
    const filter = { judgmentIds: judgeId, status: { $ne: STATUS.DRAFT } };
    const applications = await Application.find(filter).sort({ createdAt: -1 }).lean();
    const docs = await Attachment.find({ applicationId: { $in: applications.map((app) => app._id) } }).lean();
    const docsByApplication = new Map();
    for (const doc of docs) {
      const key = String(doc.applicationId);
      if (!docsByApplication.has(key)) docsByApplication.set(key, []);
      docsByApplication.get(key).push(doc);
    }
    const results = await Promise.all(
      applications.map((app) => toApiApplication(app, docsByApplication.get(String(app._id)) || [], req.user)),
    );
    return res.status(200).json({ success: true, data: results });
  } catch (err) { return next(err); }
};

const assignJudgers = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
    }
    if (application.status === STATUS.DRAFT) return res.status(400).json({ success: false, code: "CANNOT_ASSIGN_ON_DRAFT", ...GLOBAL_ERRORS.CANNOT_ASSIGN_ON_DRAFT });
    const { judgeIds, reason } = req.body;
    if (!Array.isArray(judgeIds)) return res.status(400).json({ success: false, code: "INVALID_JUDGES_LIST", ...GLOBAL_ERRORS.INVALID_JUDGES_LIST });
    const uniqueJudgeIds = [...new Set(judgeIds.map(String))];
    if (!uniqueJudgeIds.every(isValidId)) return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    if (uniqueJudgeIds.includes(String(application.applicantId?._id || application.applicantId))) {
      return res.status(400).json({ success: false, code: "CANNOT_ASSIGN_APPLICANT", ...GLOBAL_ERRORS.CANNOT_ASSIGN_APPLICANT });
    }
    if (uniqueJudgeIds.length < 1 || uniqueJudgeIds.length > JUDGES_COUNT) {
      return res.status(400).json({ success: false, code: "JUDGES_COUNT_INVALID", ...GLOBAL_ERRORS.JUDGES_COUNT_INVALID, errorsByField: { judgeIds: GLOBAL_ERRORS.JUDGES_COUNT_INVALID?.message } });
    }
    // محكّمون فعليون ونشطون فقط (نفس قاعدة المصنع)
    const judgesCount = await User.countDocuments({ _id: { $in: uniqueJudgeIds }, role: "judge", isActive: true });
    if (judgesCount !== uniqueJudgeIds.length) return res.status(400).json({ success: false, code: "INVALID_JUDGES", ...GLOBAL_ERRORS.INVALID_JUDGES });

    const previousJudges = new Set((application.judgmentIds || []).map(String));
    const replacedJudgeIds = [...previousJudges].filter((id) => !uniqueJudgeIds.includes(id));
    if (replacedJudgeIds.length > 0 && !String(reason || "").trim()) {
      return res.status(400).json({ success: false, code: "REPLACEMENT_REASON_REQUIRED", ...GLOBAL_ERRORS.REPLACEMENT_REASON_REQUIRED, errorsByField: { reason: GLOBAL_ERRORS.REPLACEMENT_REASON_REQUIRED?.message } });
    }

    application.judgmentIds = uniqueJudgeIds;
    if (replacedJudgeIds.length > 0) {
      const replacedBy = getRequesterId(req);
      const replacedAt = new Date();
      const history = Array.isArray(application.replacedJudges) ? application.replacedJudges : [];
      replacedJudgeIds.forEach((judgeId) => {
        history.push({ judge: judgeId, replacedAt, replacedBy, reason: reason || null });
      });
      application.replacedJudges = history;

      // تقييم المستبدَل يتحوّل لـ«مستبدل» عشان ميدخلش في المتوسط
      const Evaluation = require("../../../models/appreciation/general/evaluation");
      await Evaluation.updateMany(
        { application: application._id, judgmentId: { $in: replacedJudgeIds } },
        { $set: { statusOfJudgment: "مستبدل" } },
      );
    }
    // الحفاظ على تقدّم المحكّمين الحاليين وإضافة الجدد
    const previousProgress = new Map((application.judgeProgress || []).map((item) => [String(item.judgeId?._id || item.judgeId), item]));
    application.judgeProgress = uniqueJudgeIds.map((judgeId) => previousProgress.get(judgeId) || { judgeId, status: JUDGE_PROGRESS_STATUS.NOT_STARTED, startedAt: null, finishedAt: null });
    await application.save();
    await upsertSuggestedGrades(application).catch((err) => console.error("assignJudgers: فشل حفظ الدرجات", err.message));

    // إشعار المحكّمين الجدد
    const newlyAssigned = uniqueJudgeIds.filter((id) => !previousJudges.has(id));
    if (newlyAssigned.length > 0) {
      const award = await getAward(application.awardId);
      sendNotificationToUsers({
        userIds: newlyAssigned,
        title: "تم تعيينك محكمًا",
        message: `تم تعيينك محكمًا على طلب في جائزة "${award?.title || ""}"`,
        notificationType: "JUDGES_ASSIGNED",
        category: award?.category?._id || award?.category,
        type: award?.type?._id || award?.type,
        awardId: application.awardId,
        link: `admin/applications/${application._id}?mode=view`,
      }).catch((err) => console.error("assignJudgers: فشل الإشعارات", err.message));
    }
    return res.status(200).json({ success: true, data: await toApiApplication(application, await Attachment.find({ applicationId: application._id }).lean(), req.user) });
  } catch (err) { return next(err); }
};

const startJudging = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
    }
    const judgeId = getRequesterId(req);
    if (!(application.judgmentIds || []).map(String).includes(String(judgeId))) return res.status(403).json({ success: false, code: "NOT_ASSIGNED_JUDGE", ...GLOBAL_ERRORS.NOT_ASSIGNED_JUDGE });
    if (application.status === STATUS.DRAFT) return res.status(400).json({ success: false, code: "CANNOT_JUDGE_DRAFT", ...GLOBAL_ERRORS.CANNOT_JUDGE_DRAFT });
    const progress = (application.judgeProgress || []).find(p => String(p.judgeId) === String(judgeId));
    if (!progress) return res.status(500).json({ success: false, code: "JUDGE_PROGRESS_NOT_FOUND", ...GLOBAL_ERRORS.JUDGE_PROGRESS_NOT_FOUND });
    progress.status = "started";
    progress.startedAt = new Date();
    await application.save();
    return res.status(200).json({ success: true, data: await toApiApplication(application, await Attachment.find({ applicationId: application._id }).lean(), req.user) });
  } catch (err) { return next(err); }
};

const finishJudging = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
    }
    const judgeId = getRequesterId(req);
    if (!(application.judgmentIds || []).map(String).includes(String(judgeId))) return res.status(403).json({ success: false, code: "NOT_ASSIGNED_JUDGE", ...GLOBAL_ERRORS.NOT_ASSIGNED_JUDGE });
    const progress = (application.judgeProgress || []).find(p => String(p.judgeId) === String(judgeId));
    if (!progress || progress.status !== "started") return res.status(400).json({ success: false, code: "JUDGING_NOT_STARTED", ...GLOBAL_ERRORS.JUDGING_NOT_STARTED });
    progress.status = "finished";
    progress.finishedAt = new Date();
    await application.save();
    return res.status(200).json({ success: true, data: await toApiApplication(application, await Attachment.find({ applicationId: application._id }).lean(), req.user) });
  } catch (err) { return next(err); }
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
