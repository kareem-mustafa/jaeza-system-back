const mongoose = require("mongoose");
const { takeSnapshot, auditApplicationUpdate } = require("../../utils/applicationAudit");
const Application = require("../../models/scientificPublishing/Application");
const Attachment = require("../../models/global/Attachment");
const Award = require("../../models/global/Award");
const Counter = require("../../models/global/Counter");
const User = require("../../models/global/User");
const { sendNotificationToUser, sendNotificationToUsers } = require("../global/notifications");
const {
  getRequestFiles,
  groupFilesByEntryIndex,
  fileToUrl,
  safeUnlinkByUrl,
  deleteMulterFiles,
} = require("../../utils/files");
const {
  labelForField,
  renameUploadedFile,
  renameApplicationFiles,
  RESEARCH_CATEGORY_LABELS,
} = require("../../utils/applicationFileNaming");
const {
  applicantPopulate,
  judgePopulate,
  APPLICANT_PROFILE_FIELDS,
  JUDGE_PROFILE_FIELDS,
} = require("../../utils/academicRefs");
const {
  STATUS,
  AWARD_OPEN_STATUS,
  AWARD_GRIEVANCE_STATUS,
  statusLabel,
  isEditableStatus,
  MAX_JUDGES,
} = require("../../utils/applicationStatus");
const {
  ENTRY_STATUS,
  ENTRY_STATUS_LABELS,
  getEffectiveStatus,
  getEffectiveRejectionReason,
  hasAnyRejectedEntry,
} = require("../../utils/effectiveStatus");
const { isInvalidPageRange } = require(
  "../../validators/scientificPublishing/applicationValidators",
);
const { withFieldErrors } = require("../../utils/fieldErrors");
const {
  parsePagination,
  applyPagination,
  paginationMeta,
} = require("../../utils/pagination");
const {
  SCIENTIFIC_REQUIRED_TEXT_FIELDS,
  HINTS: FORM_HINTS,
  VALIDATION_MODES,
  judgesCountMessage,
  fieldRule,
  fieldLabel,
  fieldHint,
  GLOBAL_ERRORS,
} = require("../../config/formRules");

const PRIVILEGED_ROLES = ["admin", "supervisor"];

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

const REQUIRED_TEXT_FIELDS = SCIENTIFIC_REQUIRED_TEXT_FIELDS.map(([field]) => field);

const ATTACHMENT_RESPONSE_FIELDS = "applicationId journalEntryId category url fileName mimeType";

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);
const getRequesterId = (req) => String(req.user._id || req.user.id);
const isPrivileged = (role) => PRIVILEGED_ROLES.includes(role);

const isOwnerOf = (application, userId) =>
  String(application.applicantId?._id || application.applicantId) === userId;

const isAssignedJudge = (application, userId) =>
  (application.judgmentIds || []).some((judge) => String(judge?._id || judge) === userId);

const canViewApplication = (application, user) => {
  const userId = String(user._id || user.id);
  if (isOwnerOf(application, userId)) return true;
  if (application.status === STATUS.DRAFT) return false;
  if (isPrivileged(user.role)) return true;
  if (user.role === "judge") return isAssignedJudge(application, userId);
  return false;
};

const entryPath = (idx, ...rest) =>
  ["internationalResearchEvaluation", String(idx), ...rest].join(".");
const hasText = (value) => Boolean(value && String(value).trim());

const omit = (obj, keys) =>
  Object.fromEntries(Object.entries(obj || {}).filter(([key]) => !keys.includes(key)));

const logError = (scope, err) => console.error(`[application] ${scope}:`, err?.message);

const warnedOnce = new Set();
const warnOnce = (message, key = message) => {
  if (warnedOnce.has(key)) return;
  warnedOnce.add(key);
  console.warn(`[application] ${message}`);
};

const runInBackground = (label, fn) => {
  Promise.resolve()
    .then(fn)
    .catch((err) => logError(label, err));
};

const notifyInBackground = (label, fn) => runInBackground(`${label} (فشل إرسال الإشعارات)`, fn);

const getAwardInfo = (awardId) =>
  Award.findById(awardId).select("status title category type").lean();

const getNextReferenceCode = async () => {
  const counter = await Counter.findByIdAndUpdate(
    "scientificPublishingApplication",
    { $inc: { seq: 1 } },
    { returnDocument: "after", upsert: true },
  );
  return `SPA-${String(counter.seq).padStart(4, "0")}`;
};

const renameApplicationFilesWithCode = async (application) => {
  if (!application?.referenceCode) return false;
  try {
    const { application: updated, renamed } = await renameApplicationFiles({
      application: application.toObject({ flattenMaps: true }),
      applicationCode: application.referenceCode,
      Attachment,
      applicationId: application._id,
    });
    if (!renamed) return false;

    application.set(
      "internationalResearchEvaluation",
      updated.internationalResearchEvaluation,
    );
    application.markModified("internationalResearchEvaluation");
    return true;
  } catch (err) {

    logError("renameApplicationFiles", err);
    return false;
  }
};

const getAttachmentsObj = (attachments) => {
  if (!attachments) return {};
  if (attachments instanceof Map) return Object.fromEntries(attachments);
  if (typeof attachments === "object") return { ...attachments };
  return {};
};

const attachmentsFromFiles = (entryFiles) => {
  const attachments = {};
  for (const [category, file] of entryFiles || []) {
    attachments[category] = fileToUrl(file);
  }
  return attachments;
};

const sanitizeEntry = (entry) => omit(entry, SERVER_MANAGED_ENTRY_FIELDS);

const PAYMENT_CHECKS = [
  ["valueNumber", (p) => p.valueNumber != null && Number(p.valueNumber) >= 0],
  ["valueWords", (p) => hasText(p.valueWords)],
  ["currency", (p) => Boolean(p.currency)],
  ["method", (p) => Boolean(p.method)],
  ["date", (p) => Boolean(p.date)],
  ["name", (p) => hasText(p.name)],
  ["receiptNumber", (p) => hasText(p.receiptNumber)],
];

const checkBasicFields = (entry, ctx) => {
  const { idx, requireAt, errors, errorsByField } = ctx;

  for (const field of REQUIRED_TEXT_FIELDS) {
    requireAt(entryPath(idx, field), hasText(entry[field]));
  }

  if (isInvalidPageRange(entry.pageCountFrom, entry.pageCountTo)) {
    const path = entryPath(idx, "pageCountTo");
    const message = fieldRule(path)?.messages?.pageRange || GLOBAL_ERRORS.INVALID_PAGE_RANGE.message;
    errorsByField[path] = message;
    errors.push({
      code: "INVALID_PAGE_RANGE",
      field: path,
      message,
      hint: "يُرجى التأكد من أن رقم الصفحة الابتدائية لا يتجاوز رقم الصفحة النهائية.",
    });
  }

  requireAt(entryPath(idx, "impactFactor"), entry.impactFactor != null);
};

const checkClassifications = (entry, ctx) => {
  const { idx, requireAt } = ctx;

  if (!entry.isDrafted) return;

  if (entry.wosClassification?.active) {
    requireAt(
      entryPath(idx, "wosClassification", "wosQuartile"),
      hasText(entry.wosClassification.wosQuartile),
    );
  }
  if (entry.scopusClassification?.active) {
    requireAt(
      entryPath(idx, "scopusClassification", "scopusQuartile"),
      hasText(entry.scopusClassification.scopusQuartile),
    );
  }
};

const checkPayment = (financial, ctx) => {
  const { idx, requireAt } = ctx;
  const payment = financial.payment || {};

  for (const [field, isValid] of PAYMENT_CHECKS) {
    requireAt(entryPath(idx, "financialDetails", "payment", field), isValid(payment));
  }
};

const checkFinancial = (entry, ctx) => {
  const { idx, requireAt } = ctx;
  const financial = entry.financialDetails || {};
  const attachments = getAttachmentsObj(entry.attachments);
  const attachmentPath = (name) => entryPath(idx, "attachments", name);

  if (typeof financial.isPaidByApplicant !== "boolean") {
    requireAt(entryPath(idx, "financialDetails", "isPaidByApplicant"), false, {
      label: "بيان الجهة المتحملة لرسوم النشر",
      message: "بيان الجهة المتحملة لرسوم النشر مطلوب",
      hint: "يُرجى تحديد ما إذا كان المتقدم قد تحمّل رسوم النشر أم جهة أخرى.",
    });
    return;
  }

  if (financial.isPaidByApplicant) {
    requireAt(attachmentPath("invoiceFile"), Boolean(attachments.invoiceFile));
    requireAt(attachmentPath("confirmationFile"), Boolean(attachments.confirmationFile));
    checkPayment(financial, ctx);
  } else {
    requireAt(attachmentPath("declarationFile"), Boolean(attachments.declarationFile));
  }
};

const validatePendingApplicationData = (entries, { mode = "submit" } = {}) => {
  const { requireRequiredFields } = VALIDATION_MODES[mode] || VALIDATION_MODES.submit;
  const list = entries || [];
  const errors = [];
  const errorsByField = {};

  if (requireRequiredFields && list.length === 0) {
    const field = "internationalResearchEvaluation";
    errorsByField[field] = GLOBAL_ERRORS.AT_LEAST_ONE_ENTRY.message;
    errors.push({
      code: "AT_LEAST_ONE_ENTRY",
      field,
      message: GLOBAL_ERRORS.AT_LEAST_ONE_ENTRY.message,
      hint: "يُرجى إضافة بحث واحد على الأقل قبل تقديم الطلب.",
    });
    return { errors, errorsByField };
  }

  list.forEach((entry, idx) => {
    const missing = [];

    const requireAt = (path, valid, { kind = "required", label, message, hint } = {}) => {
      if (valid || !requireRequiredFields) return;

      const fieldName = label ?? fieldLabel(path);
      missing.push(fieldName);
      if (errorsByField[path]) return;

      const text =
        message ?? fieldRule(path)?.messages?.[kind] ?? `${fieldName} مطلوب`;
      errorsByField[path] = text;
      errors.push({
        code: "FIELD_REQUIRED",
        field: path,
        message: text,
        hint: hint ?? (fieldHint(path) || `يُرجى إدخال ${fieldName} ثم إعادة المحاولة.`),
      });
    };

    const ctx = { idx, requireAt, errors, errorsByField };
    checkBasicFields(entry, ctx);
    checkClassifications(entry, ctx);
    checkFinancial(entry, ctx);

    if (missing.length > 0) {
      errors.push({
        code: "ENTRY_INCOMPLETE",
        field: entryPath(idx),
        message: `البحث رقم ${idx + 1}: الحقول التالية ناقصة — ${missing.join("، ")}`,
        hint: "يُرجى مراجعة الحقول المعلّمة بالأحمر في هذا البحث.",
      });
    }
  });

  return { errors, errorsByField };
};

const getAttachmentDocs = (applicationIds) =>
  Attachment.find({ applicationId: { $in: applicationIds } })
    .select(ATTACHMENT_RESPONSE_FIELDS)
    .lean();

const buildAttachmentsList = (application, attachmentDocs) => {
  const entryIndexById = new Map(
    (application.internationalResearchEvaluation || []).map((entry, idx) => [
      String(entry._id),
      idx,
    ]),
  );

  return attachmentDocs.map((att) => ({
    _id: att._id,
    category: att.category,
    url: att.url,
    originalName: att.fileName,
    mimeType: att.mimeType,
    entryIndex: entryIndexById.get(String(att.journalEntryId)) ?? 0,
  }));
};

const shapeApplication = (data, attachmentDocs) => {
  for (const entry of data.internationalResearchEvaluation || []) {
    entry.attachments = getAttachmentsObj(entry.attachments);
    entry.effectiveStatus = getEffectiveStatus(entry);
    entry.effectiveRejectionReason = getEffectiveRejectionReason(entry);
  }
  data.effectiveStatus = getEffectiveStatus(data);
  data.attachments = buildAttachmentsList(data, attachmentDocs);
  return data;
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

const toApiApplication = async (application, attachmentDocs) => {
  const [docs] = await Promise.all([
    attachmentDocs ?? getAttachmentDocs([application._id]),
    populateRefs(application),
  ]);
  return shapeApplication(application.toObject({ flattenMaps: true }), docs);
};

const toApiApplications = async (applications) => {
  if (applications.length === 0) return [];

  const docs = await getAttachmentDocs(applications.map((app) => app._id));
  const docsByApplication = new Map();
  for (const doc of docs) {
    const key = String(doc.applicationId);
    if (!docsByApplication.has(key)) docsByApplication.set(key, []);
    docsByApplication.get(key).push(doc);
  }

  const list = [];
  for (const app of applications) {
    try {
      const plain =
        typeof app.toObject === "function" ? app.toObject({ flattenMaps: true }) : app;
      list.push(shapeApplication(plain, docsByApplication.get(String(app._id)) || []));
    } catch (err) {
      logError(`toApiApplications ${String(app._id)}`, err);
    }
  }
  return list;
};

const AWARD_LIST_FIELDS = "title name type category status startDate endDate";

// حقول ثقيلة لا تحتاجها قوائم الطلبات (statusReason باقية: تُعرض في كروت «طلباتي»)
const LIST_EXCLUDED_FIELDS = "-statusHistory -replacedJudges";

const listApplications = (
  filter,
  { withJudges = false, sort, slim = false, pagination = null } = {},
) => {
  const query = Application.find(filter)
    .populate("awardId", AWARD_LIST_FIELDS)
    .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS));
  if (withJudges) query.populate(judgePopulate(JUDGE_PROFILE_FIELDS));
  query.sort(sort || { createdAt: -1 });
  if (slim) query.select(LIST_EXCLUDED_FIELDS);
  if (pagination) applyPagination(query, pagination);
  return query.lean();
};

// نفس نمط listWithMeta في مصانع الجوائز: pagination اختياري (عند إرسال
// page/limit) مع عدّ إجمالي بالتوازي — والرد يبقى {success,data} كما هو.
const listWithMeta = async (req, res, filter, options) => {
  const pagination = parsePagination(req.query);
  const [applications, total] = await Promise.all([
    listApplications(filter, {
      ...options,
      pagination: pagination.active ? pagination : null,
    }),
    pagination.active ? Application.countDocuments(filter) : Promise.resolve(undefined),
  ]);
  const list = await toApiApplications(applications);
  return res.status(200).json({
    success: true,
    data: list,
    ...(pagination.active ? { pagination: paginationMeta(pagination, total) } : {}),
  });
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

const discardUnusedUploads = (uploadedFiles, attachmentMaps) => {
  const used = new Set(attachmentMaps.flatMap((attachments) => Object.values(attachments)));
  discardUploadsLater(uploadedFiles.filter((file) => !used.has(fileToUrl(file))));
};

const renameUploads = async (files, options = {}) => {
  // متسلسلة قصدًا: renameUploadedFile يستخدم overwrite على اسم هدف مشتق من
  // (label + applicationId) قد يتشاركه أكثر من ملف — التوازي هنا race على نفس المسار.
  for (const file of files) {
    await renameUploadedFile(file, { label: labelForField(file?.fieldname), ...options });
  }
};

const buildAttachmentDocs = (application, filesByEntry, uploadedBy) =>
  application.internationalResearchEvaluation.flatMap((savedEntry, idx) =>
    Array.from(filesByEntry.get(idx) || [], ([category, file]) => ({
      url: fileToUrl(file),
      fileName: file.filename || file.originalname,
      originalName: file.originalname,
      label: file.attachmentLabel || RESEARCH_CATEGORY_LABELS[category] || category,
      mimeType: file.mimetype,
      category,
      uploadedBy,
      applicationId: application._id,
      journalEntryId: savedEntry._id,
    })),
  );

const awardMeta = (application, award) => ({
  category: award?.category,
  type: award?.type,
  awardId: application.awardId,
});

const getApplicantName = async (applicantId) => {
  const applicant = await User.findById(applicantId).select("fullName").lean();
  return applicant?.fullName || "مستخدم";
};

const notifyAdmins = async (payload) => {
  const admins = await User.find({ role: "admin", isActive: true }).select("_id").lean();
  await sendNotificationToUsers({ ...payload, userIds: admins.map((admin) => admin._id) });
};

const notifyAdminsOfNewApplication = async (application, award) => {
  const applicantName = await getApplicantName(application.applicantId);
  await notifyAdmins({
    title: "طلب تقديم جديد",
    message: `قام ${applicantName} بتقديم طلب جديد على جائزة "${award?.title || ""}"`,
    notificationType: "NEW_APPLICATION",
    ...awardMeta(application, award),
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
    ...awardMeta(application, award),
    link: `admin/applications/${application._id}?mode=view`,
  });
};

const notifyApplicantOfStatusChange = async (application, award, newStatus) => {
  const reasonSuffix = application.statusReason ? ` — السبب: ${application.statusReason}` : "";
  const awardTitle = award?.title || "";
  const isGrievanceEditing = newStatus === STATUS.GRIEVANCE_EDITING;

  await sendNotificationToUser({
    userId: application.applicantId,
    title: isGrievanceEditing ? "يمكنك تعديل طلبك الآن" : "تحديث حالة طلبك",
    message: isGrievanceEditing
      ? `تم فتح طلبك على جائزة "${awardTitle}" للتعديل بعد التظلم. يمكنك تعديل بيانات الطلب وإرساله مرة أخرى${reasonSuffix}`
      : `تم تغيير حالة طلبك على جائزة "${awardTitle}" إلى "${statusLabel(newStatus)}"${reasonSuffix}`,
    notificationType: "APPLICATION_STATUS_CHANGED",
    ...awardMeta(application, award),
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
    ...awardMeta(application, award),
    link: `applicant/scientific-publishing/${application._id}/edit`,
  });
};

const createRestorer = (application) => {
  const appSnapshot = application.toObject();
  const attachmentSnapshot = Attachment.find({ applicationId: application._id })
    .lean()
    .exec()
    .catch((err) => {
      logError("updateApplication: فشل أخذ نسخة المرفقات", err);
      return null;
    });

  return async () => {
    try {
      application.internationalResearchEvaluation = appSnapshot.internationalResearchEvaluation;
      application.markModified("internationalResearchEvaluation");
      application.status = appSnapshot.status;
      application.referenceCode = appSnapshot.referenceCode;
      application.statusReason = appSnapshot.statusReason;
      application.statusHistory = appSnapshot.statusHistory;
      await application.save();
    } catch (err) {
      logError("updateApplication: فشل استرجاع الطلب", err);
    }

    const attachments = await attachmentSnapshot;
    if (!attachments) return;
    try {
      await Attachment.deleteMany({ applicationId: application._id });
      if (attachments.length) await Attachment.insertMany(attachments);
    } catch (err) {
      logError("updateApplication: فشل استرجاع المرفقات", err);
    }
  };
};

const prepareEntries = (application, incomingEntries, filesByEntry) => {
  const oldEntries = application.internationalResearchEvaluation;
  const oldById = new Map(oldEntries.map((entry) => [String(entry._id), entry]));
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

    for (const [category, value] of Object.entries(entry.attachments || {})) {
      if (value === "remove") delete finalAttachments[category];
    }

    const entryFiles = filesByEntry.get(idx);
    Object.assign(finalAttachments, attachmentsFromFiles(entryFiles));

    const base = oldEntry ? omit(oldEntry.toObject(), ["attachments", "status"]) : {};

    return {
      _id: oldEntry?._id,
      status: oldEntry ? oldEntry.status : ENTRY_STATUS.PENDING,
      doc: { ...base, ...sanitizeEntry(entry) },
      finalAttachments,
      oldAttachments,
      entryFiles,
      isNew: !oldEntry,
    };
  });

  const removedEntries = oldEntries.filter((entry) => !claimedIds.has(String(entry._id)));

  const filesToDelete = [
    ...removedEntries.flatMap((entry) => Object.values(getAttachmentsObj(entry.attachments))),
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
  const { entries, removedEntries } = plan;
  const ops = [];
  const staleFilters = [];

  entries.forEach(({ entryFiles }, idx) => {
    const savedEntry = application.internationalResearchEvaluation[idx];

    for (const [category, file] of entryFiles || []) {
      ops.push({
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

    staleFilters.push({
      journalEntryId: savedEntry._id,
      category: { $nin: Object.keys(getAttachmentsObj(savedEntry.attachments)) },
    });
  });

  if (removedEntries.length > 0) {
    staleFilters.push({ journalEntryId: { $in: removedEntries.map((entry) => entry._id) } });
  }

  if (staleFilters.length > 0) {
    ops.push({
      deleteMany: { filter: { applicationId: application._id, $or: staleFilters } },
    });
  }
  if (ops.length > 0) await Attachment.bulkWrite(ops);
};

const rollbackCreation = (applicationId) =>
  Promise.all([
    Application.deleteOne({ _id: applicationId }),
    Attachment.deleteMany({ applicationId }),
  ]).catch((err) => logError("createApplication: فشل التراجع", err));

const createApplication = async (req, res, next) => {
  const uploadedFiles = getRequestFiles(req);

  try {
    const { awardId, internationalResearchEvaluation } = req.body;
    const status = req.body.status || STATUS.DRAFT;
    const applicantId = getRequesterId(req);
    const isPending = status === STATUS.PENDING;

    if (!isValidId(awardId)) {
      discardUploadsLater(uploadedFiles);
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    if (![STATUS.DRAFT, STATUS.PENDING].includes(status)) {
      discardUploadsLater(uploadedFiles);
      return res.status(400).json({ success: false, code: "INVALID_STATUS", ...GLOBAL_ERRORS.INVALID_STATUS });
    }

    const draftId = new Application()._id;
    await renameUploads(uploadedFiles, { applicationId: draftId });

    const filesByEntry = groupFilesByEntryIndex(uploadedFiles);
    const entries = (
      Array.isArray(internationalResearchEvaluation) ? internationalResearchEvaluation : []
    ).map((entry, idx) => ({
      ...sanitizeEntry(entry),
      attachments: attachmentsFromFiles(filesByEntry.get(idx)),
    }));

    const dataCheck = validatePendingApplicationData(entries, {
      mode: isPending ? "submit" : "draft",
    });
    if (dataCheck.errors.length > 0) {
      discardUploadsLater(uploadedFiles);
      return res.status(400).json({ success: false, code: "INCOMPLETE_PENDING", ...GLOBAL_ERRORS.INCOMPLETE_PENDING, ...withFieldErrors({ errors: dataCheck.errors, errorsByField: dataCheck.errorsByField }) });
    }

    const award = await getAwardInfo(awardId);
    if (!award) {
      discardUploadsLater(uploadedFiles);
      return res.status(404).json({ success: false, code: "AWARD_NOT_FOUND", ...GLOBAL_ERRORS.AWARD_NOT_FOUND });
    }
    if (award.status !== AWARD_OPEN_STATUS) {
      discardUploadsLater(uploadedFiles);
      return res.status(400).json({ success: false, code: "AWARD_NOT_OPEN", ...GLOBAL_ERRORS.AWARD_NOT_OPEN });
    }
    const application = new Application({
      _id: draftId,
      referenceCode: null,
      awardId,
      applicantId,
      status,
      statusHistory: isPending
        ? [{ from: STATUS.DRAFT, to: STATUS.PENDING, changedBy: applicantId }]
        : [],
      internationalResearchEvaluation: entries,
    });

    const attachmentDocs = buildAttachmentDocs(application, filesByEntry, applicantId);
    const [saveResult, insertResult] = await Promise.allSettled([
      application.save(),
      attachmentDocs.length > 0 ? Attachment.insertMany(attachmentDocs) : [],
    ]);

    const writeFailure = [saveResult, insertResult].find(({ status: s }) => s === "rejected");
    if (writeFailure) {
      await rollbackCreation(application._id);
      throw writeFailure.reason;
    }
    let savedAttachments = insertResult.value;

    if (isPending) {
      try {
        application.referenceCode = await getNextReferenceCode();
        const renamed = await renameApplicationFilesWithCode(application);
        await application.save();

        if (renamed) savedAttachments = undefined;
      } catch (refErr) {
        await rollbackCreation(application._id);
        throw refErr;
      }
    }

    discardUnusedUploads(uploadedFiles, entries.map((entry) => entry.attachments));

    if (isPending) {
      notifyInBackground("createApplication", () =>
        notifyAdminsOfNewApplication(application, award),
      );
    }

    return res.status(201).json({ success: true, data: await toApiApplication(application, savedAttachments) });
  } catch (error) {
    discardUploadsLater(uploadedFiles);
    logError("createApplication", error);
    return next(error);
  }
};

const updateApplication = async (req, res, next) => {
  const uploadedFiles = getRequestFiles(req);
  const application = req._existingApplication;

  try {
    const beforeAudit = takeSnapshot(application);
    const { status: incomingStatus, internationalResearchEvaluation: incomingEntries } = req.body;
    const requesterId = getRequesterId(req);
    const privileged = isPrivileged(req.user.role);
    const isOwner = isOwnerOf(application, requesterId);
    const isReviewer = req.user.role === "judge" && isAssignedJudge(application, requesterId);
    const canEditAnyStatus = privileged || isReviewer;
    const previousStatus = application.status;

    const inGrievance = Boolean(application.grievanceAt);
    const requestedStatus = inGrievance ? undefined : incomingStatus;

    const finishingGrievanceEditing =
      previousStatus === STATUS.GRIEVANCE_EDITING &&
      isOwner &&
      incomingStatus === STATUS.GRIEVANCE;
    const isSubmission = previousStatus === STATUS.DRAFT && requestedStatus === STATUS.PENDING;

    if (!isOwner && !canEditAnyStatus) {
      discardUploadsLater(uploadedFiles);
      return res.status(403).json({ success: false, code: "FORBIDDEN_EDIT", ...GLOBAL_ERRORS.FORBIDDEN_EDIT });
    }

    const reviewerOnly = isReviewer && !isOwner && !privileged;
    if (reviewerOnly && (previousStatus === STATUS.DRAFT || isSubmission)) {
      discardUploadsLater(uploadedFiles);
      return res.status(403).json({ success: false, code: "FORBIDDEN_EDIT", ...GLOBAL_ERRORS.FORBIDDEN_EDIT });
    }
    if (!canEditAnyStatus && !isEditableStatus(previousStatus) && !inGrievance) {
      discardUploadsLater(uploadedFiles);
      return res.status(403).json({ success: false, code: "CANNOT_EDIT_AFTER_REVIEW", ...GLOBAL_ERRORS.CANNOT_EDIT_AFTER_REVIEW });
    }

    if (requestedStatus === STATUS.DRAFT && previousStatus !== STATUS.DRAFT) {
      discardUploadsLater(uploadedFiles);
      return res.status(400).json({ success: false, code: "CANNOT_REVERT_DRAFT", ...GLOBAL_ERRORS.CANNOT_REVERT_DRAFT });
    }
    if (
      requestedStatus &&
      requestedStatus !== previousStatus &&
      !isSubmission &&
      !finishingGrievanceEditing
    ) {
      discardUploadsLater(uploadedFiles);
      return res.status(400).json({ success: false, code: "CANNOT_CHANGE_STATUS_HERE", ...GLOBAL_ERRORS.CANNOT_CHANGE_STATUS_HERE });
    }

    await renameUploads(uploadedFiles, {
      applicationCode: application.referenceCode,
      applicationId: application._id,
    });

    const filesByEntry = groupFilesByEntryIndex(uploadedFiles);
    const plan = Array.isArray(incomingEntries)
      ? prepareEntries(application, incomingEntries, filesByEntry)
      : null;

    if (plan) {
      if (inGrievance && plan.removedEntries.length > 0) {
        discardUploadsLater(uploadedFiles);
        return res.status(403).json({ success: false, code: "GRIEVANCE_NO_DELETE", ...GLOBAL_ERRORS.GRIEVANCE_NO_DELETE });
      }

      const removedDecided = plan.removedEntries.some(
        (entry) => getEffectiveStatus(entry) !== ENTRY_STATUS.PENDING,
      );
      if (!canEditAnyStatus && removedDecided) {
        discardUploadsLater(uploadedFiles);
        return res.status(400).json({ success: false, code: "ENTRY_DECIDED", ...GLOBAL_ERRORS.ENTRY_DECIDED });
      }
    }

    const restore = plan ? createRestorer(application) : null;

    const award = isSubmission ? await getAwardInfo(application.awardId) : null;

    if (isSubmission) {
      if (!award) {
        discardUploadsLater(uploadedFiles);
        return res.status(404).json({ success: false, code: "AWARD_NOT_FOUND", ...GLOBAL_ERRORS.AWARD_NOT_FOUND });
      }
      if (award.status !== AWARD_OPEN_STATUS) {
        discardUploadsLater(uploadedFiles);
        return res.status(400).json({ success: false, code: "AWARD_NOT_OPEN", ...GLOBAL_ERRORS.AWARD_NOT_OPEN });
      }
    }

    if (plan) {
      application.internationalResearchEvaluation = plan.entries.map(toEntryPayload);
    }
    if (requestedStatus && !finishingGrievanceEditing) {
      application.status = requestedStatus;
    }
    if (isSubmission) {
      application.statusHistory.push({
        from: STATUS.DRAFT,
        to: STATUS.PENDING,
        changedAt: new Date(),
        changedBy: requesterId,
      });
    }

    const needsStrictCheck =
      application.status === STATUS.PENDING ||
      inGrievance ||
      application.status === STATUS.GRIEVANCE_EDITING;

    if (needsStrictCheck) {
      const dataCheck = validatePendingApplicationData(
        application.internationalResearchEvaluation,
        { mode: "submit" },
      );
      if (dataCheck.errors.length > 0) {
        discardUploadsLater(uploadedFiles);
        return res.status(400).json({ success: false, code: "INCOMPLETE_PENDING", ...GLOBAL_ERRORS.INCOMPLETE_PENDING, ...withFieldErrors({ errors: dataCheck.errors, errorsByField: dataCheck.errorsByField }) });
      }

      if (application.status === STATUS.PENDING && !application.referenceCode) {
        application.referenceCode = await getNextReferenceCode();
        await renameApplicationFilesWithCode(application);
      }
    }

    if (finishingGrievanceEditing) {
      application.status = STATUS.GRIEVANCE;
      application.statusHistory.push({
        from: STATUS.GRIEVANCE_EDITING,
        to: STATUS.GRIEVANCE,
        changedAt: new Date(),
        changedBy: requesterId,
      });
    }

    const [saveResult, attachResult] = await Promise.allSettled([
      application.save(),
      plan ? syncAttachmentDocs(application, plan, requesterId) : Promise.resolve(),
    ]);
    if (saveResult.status === "rejected" || attachResult.status === "rejected") {
      if (restore) await restore();
      throw (saveResult.status === "rejected" ? saveResult.reason : attachResult.reason);
    }

    try {
      await auditApplicationUpdate(req, {
        applicationId: application._id,
        before: beforeAudit,
        after: application,
        bodyKeys: Object.keys(req.body || {}),
      });
    } catch (err) {
      logError("application.audit", err);
    }

    unlinkFilesLater(plan?.filesToDelete || []);
    discardUnusedUploads(
      uploadedFiles,
      plan ? plan.entries.map((entry) => entry.finalAttachments) : [],
    );

    const wasDraft = previousStatus === STATUS.DRAFT;
    const addedEntries = plan ? plan.entries.filter((entry) => entry.isNew).length : 0;
    const justSubmitted = wasDraft && application.status === STATUS.PENDING;

    if (isOwner && (justSubmitted || (!wasDraft && addedEntries > 0))) {
      notifyInBackground("updateApplication", async () => {
        const info = award ?? (await getAwardInfo(application.awardId));
        if (justSubmitted) {
          await notifyAdminsOfNewApplication(application, info);
        } else {
          await notifyAdminsOfAddedEntries(application, info, addedEntries);
        }
      });
    }

    return res.status(200).json({ success: true, data: await toApiApplication(application) });
  } catch (error) {
    discardUploadsLater(uploadedFiles);
    logError("updateApplication", error);
    return next(error);
  }
};

const deleteApplication = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
    }

    if (application.grievanceAt) {
      return res.status(403).json({ success: false, code: "GRIEVANCE_NO_DELETE", ...GLOBAL_ERRORS.GRIEVANCE_NO_DELETE });
    }

    const isOwner = isOwnerOf(application, getRequesterId(req));
    const canDelete =
      isPrivileged(req.user.role) || (isOwner && application.status === STATUS.DRAFT);

    if (!canDelete) {
      if (isOwner) {
        return res.status(403).json({ success: false, code: "FORBIDDEN_DELETE_SUBMITTED", ...GLOBAL_ERRORS.FORBIDDEN_DELETE_SUBMITTED });
      }
      return res.status(403).json({ success: false, code: "FORBIDDEN_DELETE", ...GLOBAL_ERRORS.FORBIDDEN_DELETE });
    }

    const [attachments] = await Promise.all([
      Attachment.find({ applicationId: application._id }).select("url").lean(),
      application.deleteOne(),
    ]);

    const urlsToDelete = new Set(
      [
        ...attachments.map((att) => att.url),
        ...application.internationalResearchEvaluation.flatMap((entry) =>
          Object.values(getAttachmentsObj(entry.attachments)),
        ),
      ].filter(Boolean),
    );

    runInBackground("deleteApplication: تنظيف المرفقات", () =>
      Attachment.deleteMany({ applicationId: application._id }),
    );
    unlinkFilesLater([...urlsToDelete]);

    return res.json({ success: true, message: "تم حذف الطلب وكل الملفات المرتبطة به" });
  } catch (error) {
    logError("deleteApplication", error);
    return next(error);
  }
};

const deleteJournalEntry = async (req, res, next) => {
  try {
    if (!isValidId(req.params.journal_id)) return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });

    if (!isValidId(req.params.id)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
    }

    const privileged = isPrivileged(req.user.role);
    const isOwner = isOwnerOf(application, getRequesterId(req));
    if (!isOwner && !privileged) return res.status(403).json({ success: false, code: "FORBIDDEN_DELETE_ENTRY", ...GLOBAL_ERRORS.FORBIDDEN_DELETE_ENTRY });

    if (application.grievanceAt) return res.status(403).json({ success: false, code: "GRIEVANCE_NO_DELETE", ...GLOBAL_ERRORS.GRIEVANCE_NO_DELETE });

    const entry = application.internationalResearchEvaluation.id(req.params.journal_id);
    if (!entry) return res.status(404).json({ success: false, code: "ENTRY_NOT_FOUND", ...GLOBAL_ERRORS.ENTRY_NOT_FOUND });

    if (!privileged) {
      if (!isEditableStatus(application.status)) {
        return res.status(403).json({ success: false, code: "CANNOT_DELETE_ENTRY_AFTER_REVIEW", ...GLOBAL_ERRORS.CANNOT_DELETE_ENTRY_AFTER_REVIEW });
      }
      if (getEffectiveStatus(entry) !== ENTRY_STATUS.PENDING) {
        return res.status(400).json({ success: false, code: "ENTRY_DECIDED", ...GLOBAL_ERRORS.ENTRY_DECIDED });
      }
    }

    if (
      application.status !== STATUS.DRAFT &&
      application.internationalResearchEvaluation.length <= 1
    ) {
      return res.status(400).json({ success: false, code: "CANNOT_DELETE_LAST_ENTRY", ...GLOBAL_ERRORS.CANNOT_DELETE_LAST_ENTRY });
    }

    const entryId = entry._id;
    const urlsToDelete = Object.values(getAttachmentsObj(entry.attachments));

    application.internationalResearchEvaluation.pull(entryId);
    await application.save();

    runInBackground("deleteJournalEntry: تنظيف المرفقات", () =>
      Attachment.deleteMany({ applicationId: application._id, journalEntryId: entryId }),
    );
    unlinkFilesLater(urlsToDelete);

    return res.status(200).json({ success: true, message: "تم حذف البحث بنجاح", data: await toApiApplication(application) });
  } catch (error) {
    logError("deleteJournalEntry", error);
    return next(error);
  }
};

const getApplication = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });

    const [application, attachmentDocs] = await Promise.all([
      Application.findById(id)
        .populate("awardId", AWARD_LIST_FIELDS)
        .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS))
        .populate(judgePopulate(JUDGE_PROFILE_FIELDS)),
      getAttachmentDocs([id]),
    ]);

    if (!application) return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
    if (!canViewApplication(application, req.user)) {
      return res.status(403).json({ success: false, code: "FORBIDDEN_VIEW", ...GLOBAL_ERRORS.FORBIDDEN_VIEW });
    }

    return res.status(200).json({ success: true, data: await toApiApplication(application, attachmentDocs) });
  } catch (error) {
    logError("getApplication", error);
    return next(error);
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
  } catch (error) {
    logError("getAllApplications", error);
    return next(error);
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
  } catch (error) {
    logError("getJudgeApplications", error);
    return next(error);
  }
};

const getApplicationByUserId = async (req, res, next) => {
  try {
    const requesterId = getRequesterId(req);
    const targetUserId = req.params.userId || requesterId;

    if (!isValidId(targetUserId)) return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });

    const isOwner = targetUserId === requesterId;
    if (!isOwner && !isPrivileged(req.user.role)) {
      return res.status(403).json({ success: false, code: "FORBIDDEN_VIEW_USER", ...GLOBAL_ERRORS.FORBIDDEN_VIEW_USER });
    }

    const filter = { applicantId: targetUserId };
    if (!isOwner) filter.status = { $ne: STATUS.DRAFT };

    return await listWithMeta(req, res, filter, { slim: true });
  } catch (error) {
    logError("getApplicationByUserId", error);
    return next(error);
  }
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

    if (application.status === STATUS.DRAFT) {
      return res.status(400).json({ success: false, code: "CANNOT_ASSIGN_ON_DRAFT", ...GLOBAL_ERRORS.CANNOT_ASSIGN_ON_DRAFT });
    }

    const { judgeIds } = req.body;
    if (!Array.isArray(judgeIds)) return res.status(400).json({ success: false, code: "INVALID_JUDGES_LIST", ...GLOBAL_ERRORS.INVALID_JUDGES_LIST });

    const uniqueJudgeIds = [...new Set(judgeIds.map(String))];
    if (!uniqueJudgeIds.every(isValidId)) return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    if (uniqueJudgeIds.includes(String(application.applicantId))) {
      return res.status(400).json({ success: false, code: "CANNOT_ASSIGN_APPLICANT", ...GLOBAL_ERRORS.CANNOT_ASSIGN_APPLICANT });
    }

    if (uniqueJudgeIds.length !== MAX_JUDGES) {
      const message = judgesCountMessage(MAX_JUDGES);
      return res.status(400).json({
        success: false,
        code: "JUDGES_COUNT_INVALID",
        ...GLOBAL_ERRORS.JUDGES_COUNT_INVALID,
        ...withFieldErrors({
          errors: [
            {
              code: "JUDGES_COUNT_INVALID",
              field: "judgeIds",
              message,
              hint: FORM_HINTS.scientificPublishingJudgeIds,
            },
          ],
          errorsByField: { judgeIds: message },
        }),
      });
    }

    const activeJudgesCount = await User.countDocuments({
      _id: { $in: uniqueJudgeIds },
      role: "judge",
      isActive: true,
    });
    if (activeJudgesCount !== uniqueJudgeIds.length) {
      return res.status(400).json({ success: false, code: "INVALID_JUDGES", ...GLOBAL_ERRORS.INVALID_JUDGES });
    }

    const previousJudges = new Set(application.judgmentIds.map(String));
    const newlyAssigned = uniqueJudgeIds.filter((id) => !previousJudges.has(id));

    application.judgmentIds = uniqueJudgeIds;
    await application.save();

    if (newlyAssigned.length > 0) {
      notifyInBackground("assignJudgers", async () => {
        const award = await getAwardInfo(application.awardId);
        await sendNotificationToUsers({
          userIds: newlyAssigned,
          title: "تم تعيينك محكمًا على بحث جديد",
          message: `تم تعيينك محكمًا لتقييم بحث مقدَّم على جائزة "${award?.title || ""}"`,
          notificationType: "JUDGES_ASSIGNED",
          ...awardMeta(application, award),
          link: "judge/assigned-applications",
        });
      });
    }

    return res.status(200).json({ success: true, data: await toApiApplication(application) });
  } catch (error) {
    logError("assignJudgers", error);
    return next(error);
  }
};

const updateJournalEntryStatus = async (req, res, next) => {
  try {
    if (!isValidId(req.params.journal_id)) return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });

    if (!isValidId(req.params.id)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
    }

    if (req.user.role === "judge" && !isAssignedJudge(application, getRequesterId(req))) {
      return res.status(403).json({ success: false, code: "NOT_ASSIGNED_JUDGE", ...GLOBAL_ERRORS.NOT_ASSIGNED_JUDGE });
    }
    if (application.status === STATUS.DRAFT) {
      return res.status(400).json({ success: false, code: "ENTRY_STATUS_DRAFT_BLOCKED", ...GLOBAL_ERRORS.ENTRY_STATUS_DRAFT_BLOCKED });
    }

    const entry = application.internationalResearchEvaluation.id(req.params.journal_id);
    if (!entry) return res.status(404).json({ success: false, code: "ENTRY_NOT_FOUND", ...GLOBAL_ERRORS.ENTRY_NOT_FOUND });

    const previousStatus = getEffectiveStatus(entry);
    const newStatus = req.body.status;

    if (!Object.values(ENTRY_STATUS).includes(newStatus)) {
      return res.status(400).json({ success: false, code: "INVALID_ENTRY_STATUS", ...GLOBAL_ERRORS.INVALID_ENTRY_STATUS });
    }

    const rejectionReason =
      newStatus === ENTRY_STATUS.REJECTED ? req.body.reason || null : null;

    const writeToAfterGrievance =
      Boolean(application.grievanceAt) || hasText(entry.statusAfterGrievance);

    if (writeToAfterGrievance && newStatus === ENTRY_STATUS.PENDING) {
      return res.status(400).json({ success: false, code: "ENTRY_REVERT_AFTER_GRIEVANCE", ...GLOBAL_ERRORS.ENTRY_REVERT_AFTER_GRIEVANCE });
    }

    if (writeToAfterGrievance) {
      entry.statusAfterGrievance = newStatus;
      entry.rejectionReasonAfterGrievance = rejectionReason;
    } else {
      entry.status = newStatus;
      entry.rejectionReason = rejectionReason;
    }
    await application.save();

    if (previousStatus !== newStatus) {
      notifyInBackground("updateJournalEntryStatus", async () => {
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

    return res.status(200).json({ success: true, data: await toApiApplication(application) });
  } catch (error) {
    logError("updateJournalEntryStatus", error);
    return next(error);
  }
};

const updateApplicationStatus = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
    }

    if (req.user.role === "judge" && !isAssignedJudge(application, getRequesterId(req))) {
      return res.status(403).json({ success: false, code: "NOT_ASSIGNED_JUDGE", ...GLOBAL_ERRORS.NOT_ASSIGNED_JUDGE });
    }

    const { status: newStatus, reason } = req.body;
    const previousStatus = application.status;

    if (newStatus === STATUS.EVALUATED && req.user.role === "judge") {
      return res.status(403).json({ success: false, code: "JUDGE_EVALUATED_ADMIN_ONLY", ...GLOBAL_ERRORS.JUDGE_EVALUATED_ADMIN_ONLY });
    }

    if (newStatus === STATUS.FINISHED && req.user.role === "judge") {
      return res.status(403).json({ success: false, code: "JUDGE_FINISHED_ADMIN_ONLY", ...GLOBAL_ERRORS.JUDGE_FINISHED_ADMIN_ONLY });
    }

    if (previousStatus === STATUS.EVALUATED && req.user.role === "judge") {
      return res.status(403).json({ success: false, code: "EVALUATION_LOCKED", ...GLOBAL_ERRORS.EVALUATION_LOCKED });
    }

    if (!Object.values(STATUS).includes(newStatus)) return res.status(400).json({ success: false, code: "INVALID_STATUS", ...GLOBAL_ERRORS.INVALID_STATUS });
    if (newStatus === STATUS.DRAFT) {
      return res.status(400).json({ success: false, code: "CANNOT_SET_DRAFT", ...GLOBAL_ERRORS.CANNOT_SET_DRAFT });
    }
    if (previousStatus === STATUS.DRAFT) {
      return res.status(400).json({ success: false, code: "CANNOT_CHANGE_UNSUBMITTED", ...GLOBAL_ERRORS.CANNOT_CHANGE_UNSUBMITTED });
    }
    if (previousStatus === newStatus) {
      return res.status(400).json({ success: false, code: "APPLICATION_SAME_STATUS", ...GLOBAL_ERRORS.APPLICATION_SAME_STATUS });
    }

    let award = null;
    if (newStatus === STATUS.GRIEVANCE_EDITING) {
      if (!application.grievanceAt) {
        return res.status(400).json({ success: false, code: "GRIEVANCE_EDITING_NO_GRIEVANCE", ...GLOBAL_ERRORS.GRIEVANCE_EDITING_NO_GRIEVANCE });
      }
      award = await getAwardInfo(application.awardId);
      if (award && award.status !== AWARD_GRIEVANCE_STATUS) {
        return res.status(400).json({ success: false, code: "GRIEVANCE_EDITING_AWARD_CLOSED", ...GLOBAL_ERRORS.GRIEVANCE_EDITING_AWARD_CLOSED });
      }
    }

    const cleanReason = hasText(reason) ? String(reason).trim() : null;

    application.status = newStatus;
    application.statusReason = cleanReason;
    application.statusHistory.push({
      from: previousStatus,
      to: newStatus,
      changedAt: new Date(),
      changedBy: getRequesterId(req),
    });

    if (newStatus === STATUS.GRIEVANCE) {

      application.statusBeforeGrievance = previousStatus;
      application.grievanceReason =
        cleanReason || "تم تحويل الطلب إلى حالة تظلم بواسطة الإدارة";
      application.grievanceAt = new Date();
    } else if (newStatus === STATUS.GRIEVANCE_EDITING) {

      if (!hasText(application.statusBeforeGrievance)) {
        application.statusBeforeGrievance = previousStatus;
      }
    } else if (application.grievanceAt) {

      application.statusBeforeGrievance = null;
      application.grievanceReason = null;
      application.grievanceAt = null;
    }

    await application.save();

    notifyInBackground("updateApplicationStatus", async () => {
      const awardInfo = award ?? (await getAwardInfo(application.awardId));
      await notifyApplicantOfStatusChange(application, awardInfo, newStatus);
    });

    return res.status(200).json({ success: true, data: await toApiApplication(application) });
  } catch (error) {
    logError("updateApplicationStatus", error);
    return next(error);
  }
};

const notifyGrievanceRecipients = async (application, award, applicantName, reason) => {
  const recipients = new Set((application.judgmentIds || []).map(String));

  const admins = await User.find({ role: { $in: PRIVILEGED_ROLES }, isActive: true })
    .select("_id")
    .lean();
  for (const admin of admins) recipients.add(String(admin._id));

  const referenceSuffix = application.referenceCode
    ? ` (رقم الطلب: ${application.referenceCode})`
    : "";

  await sendNotificationToUsers({
    userIds: [...recipients],
    title: "طلب تظلم جديد",
    message: `قام ${applicantName} بتقديم تظلم على طلبه في جائزة "${award?.title || ""}"${referenceSuffix} — سبب التظلم: ${reason}`,
    notificationType: "APPLICATION_GRIEVANCE_SUBMITTED",
    ...awardMeta(application, award),
    link: `admin/applications/${application._id}?mode=view`,
  });
};

const grievanceAccessError = (req, application) => {
  if (!isOwnerOf(application, getRequesterId(req)) && !isPrivileged(req.user.role)) {
    return { status: 403, code: "FORBIDDEN_EDIT" };
  }
  if (application.grievanceAt) {
    return { status: 409, code: "GRIEVANCE_ALREADY_SUBMITTED" };
  }
  if (application.status === STATUS.DRAFT) {
    return { status: 403, code: "GRIEVANCE_NOT_ALLOWED" };
  }
  return null;
};

const grievanceAwardError = (award) => {
  if (!award) return { status: 404, code: "AWARD_NOT_FOUND" };
  if (award.status !== AWARD_GRIEVANCE_STATUS) {
    return { status: 400, code: "GRIEVANCE_AWARD_CLOSED" };
  }
  return null;
};

const submitGrievance = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });

    const application = await Application.findById(req.params.id);
    if (!application) return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });

    const accessError = grievanceAccessError(req, application);
    if (accessError) {
      return res.status(accessError.status).json({ success: false, code: accessError.code, ...GLOBAL_ERRORS[accessError.code] });
    }

    const award = await getAwardInfo(application.awardId);
    const awardError = grievanceAwardError(award);
    if (awardError) {
      return res.status(awardError.status).json({ success: false, code: awardError.code, ...GLOBAL_ERRORS[awardError.code] });
    }

    if (!hasAnyRejectedEntry(application.internationalResearchEvaluation)) {
      return res.status(400).json({ success: false, code: "GRIEVANCE_NOT_ALLOWED", ...GLOBAL_ERRORS.GRIEVANCE_NOT_ALLOWED });
    }

    const reason = String(req.body.reason).trim();
    application.grievanceReason = reason;
    application.grievanceAt = new Date();
    await application.save();

    notifyInBackground("submitGrievance", async () => {
      const applicantName = await getApplicantName(application.applicantId);
      await notifyGrievanceRecipients(application, award, applicantName, reason);
    });

    return res.status(200).json({ success: true, message: "تم إرسال تظلمك بنجاح", data: await toApiApplication(application) });
  } catch (error) {
    logError("submitGrievance", error);
    return next(error);
  }
};

const grievanceListFilter = (user, requesterId, scope) => {
  const base = { grievanceAt: { $ne: null } };

  if (user.role === "applicant") return { ...base, applicantId: requesterId };
  if (user.role === "judge") {
    return scope === "mine"
      ? { ...base, applicantId: requesterId }
      : { ...base, judgmentIds: requesterId };
  }
  return isPrivileged(user.role) ? base : null;
};

const listGrievanceApplications = async (req, res, next) => {
  try {
    const filter = grievanceListFilter(req.user, getRequesterId(req), req.query.scope);
    if (!filter) return res.status(403).json({ success: false, code: "FORBIDDEN_VIEW", ...GLOBAL_ERRORS.FORBIDDEN_VIEW });

    const applications = await listApplications(filter, {
      withJudges: true,
      sort: { grievanceAt: -1, createdAt: -1 },

    });
    const list = await toApiApplications(applications);

    if (req.user.role === "applicant") {
      for (const item of list) {
        for (const historyItem of item.statusHistory || []) delete historyItem.changedBy;
      }
    }

    return res.status(200).json({ success: true, data: list, });
  } catch (error) {
    logError("listGrievanceApplications", error);
    return next(error);
  }
};

module.exports = {
  createApplication,
  updateApplication,
  deleteJournalEntry,
  deleteApplication,
  getApplication,
  getAllApplications,
  getJudgeApplications,
  getApplicationByUserId,
  assignJudgers,
  updateJournalEntryStatus,
  updateApplicationStatus,
  submitGrievance,
  listGrievanceApplications,
};