const mongoose = require("mongoose");
const Application = require("../../models/scientificPublishing/Application");
const Attachment = require("../../models/global/Attachment");
const Award = require("../../models/global/Award");
const Counter = require("../../models/global/Counter");
const User = require("../../models/global/User");
const Author = require("../../models/global/Author");
const { sendNotificationToUser, sendNotificationToUsers } = require("../global/notifications");
const {
  getRequestFiles,
  groupFilesByEntryIndex,
  fileToUrl,
  safeUnlinkByUrl,
  deleteMulterFiles,
} = require("../../utils/files");
const {
  applicantPopulate,
  judgePopulate,
  researchAuthorsPopulate,
  RESEARCH_AUTHORS_PATH,
  APPLICANT_PROFILE_FIELDS,
  JUDGE_PROFILE_FIELDS,
} = require("../../utils/academicRefs");
const {
  STATUS,
  AWARD_OPEN_STATUS,
  AWARD_GRIEVANCE_STATUS,
  statusLabel,
  isEditableStatus,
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

// ───────── 1) الثوابت والرسائل ─────────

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

// [اسم الحقل، التسمية، مؤنث؟]
const REQUIRED_TEXT_FIELDS = [
  ["researchTitle", "عنوان البحث"],
  ["researchUrl", "رابط البحث"],
  ["publishDate", "تاريخ النشر"],
  ["DOIFactor", "DOI"],
  ["pageCountFrom", "رقم الصفحة الابتدائية", true],
  ["pageCountTo", "رقم الصفحة النهائية", true],
  ["journalTitle", "عنوان المجلة"],
  ["journalUrl", "رابط المجلة"],
  ["journal_ISSN", "رقم المجلة"],
  ["journalRole", "دور الباحث"],
];

const INVALID_ID = "صيغة الـ ID غير صحيحة";
const APPLICATION_NOT_FOUND = "الطلب غير موجود";
const AWARD_NOT_FOUND = "الجائزة غير موجودة";
const INCOMPLETE_PENDING = "بيانات الطلب ناقصة للتحويل إلى معلق";
const AWARD_NOT_OPEN = "لا يمكن التقديم على هذه الجائزة إلا عندما تكون الحالة متاح للتقديم";
const NOT_ASSIGNED_JUDGE = "غير مسموح لك، لست من المحكمين المعينين على هذا الطلب";
const PAGE_RANGE_ERROR = "رقم الصفحة الابتدائية يجب أن يكون أصغر من أو يساوي رقم الصفحة النهائية";
const GRIEVANCE_NO_DELETE =
  "لا يمكن حذف أي بحث أثناء وجود تظلم على الطلب — يمكنك تعديل البيانات فقط";

// ───────── 2) دوال صغيرة عامة ─────────

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);
const getRequesterId = (req) => String(req.user._id || req.user.id);
const isPrivileged = (role) => PRIVILEGED_ROLES.includes(role);
const hasText = (value) => Boolean(value && String(value).trim());

const omit = (obj, keys) =>
  Object.fromEntries(Object.entries(obj || {}).filter(([key]) => !keys.includes(key)));

const warnedOnce = new Set();
const warnOnce = (message, key = message) => {
  if (warnedOnce.has(key)) return;
  warnedOnce.add(key);
  console.warn(`[application] ${message}`);
};

// بينفذ في الخلفية: الرد مبيستناش، والفشل بيتسجل بس
const runInBackground = (label, fn) => {
  Promise.resolve()
    .then(fn)
    .catch((err) => console.error(`${label}:`, err?.message));
};

const notifyInBackground = (label, fn) =>
  runInBackground(`${label}: فشل إرسال الإشعارات`, fn);

// ───────── 3) الردود ومعالجة الأخطاء ─────────

const ok = (res, data, statusCode = 200, extra = {}) =>
  res.status(statusCode).json({ success: true, ...extra, data });

const fail = (res, statusCode, message, extra = {}) =>
  res.status(statusCode).json({ success: false, message, ...extra });

// مسار حقل جوه بحث (الفرونت بيستخدمه عشان يحط الخطأ تحت الحقل الصح)
const entryPath = (idx, ...rest) =>
  ["internationalResearchEvaluation", String(idx), ...rest].join(".");

const mongooseErrorsByField = (err) => {
  const out = {};
  for (const [path, detail] of Object.entries(err.errors || {})) {
    const key = path || "root";
    if (key in out) continue;
    out[key] = detail?.message || "بيانات غير صالحة";
  }
  return out;
};

const summarizeFieldErrors = (errorsByField) => {
  const keys = Object.keys(errorsByField);
  if (keys.length === 0) return "بيانات غير صالحة";
  return keys.length === 1
    ? errorsByField[keys[0]]
    : `بيانات غير صالحة (${keys.length} أخطاء)`;
};

const validationErrorPayload = (err) => {
  const errorsByField = mongooseErrorsByField(err);
  return {
    message: summarizeFieldErrors(errorsByField),
    errors: Object.entries(errorsByField).map(([field, message]) =>
      field === "root" ? message : `[${field}]: ${message}`,
    ),
    errorsByField,
  };
};

// أخطاء البيانات والـ ID بترجع 400، والباقي لـ error middleware
const handleError = (err, res, next) => {
  if (err.name === "ValidationError") {
    const { message, errors, errorsByField } = validationErrorPayload(err);
    return fail(res, 400, message, { errors, errorsByField });
  }
  if (err.name === "CastError") {
    return fail(res, 400, INVALID_ID, { errors: [INVALID_ID], errorsByField: {} });
  }
  return next(err);
};

// ───────── 4) الصلاحيات وجلب الطلب ─────────

const isOwnerOf = (application, userId) =>
  String(application.applicantId?._id || application.applicantId) === userId;

const isAssignedJudge = (application, userId) =>
  (application.judgmentIds || []).some((judge) => String(judge?._id || judge) === userId);

// صاحبه دايمًا | المسودة له بس | الإدارة أي طلب مش مسودة | المحكّم المعيّن عليه
const canViewApplication = (application, user) => {
  const userId = String(user._id || user.id);
  if (isOwnerOf(application, userId)) return true;
  if (application.status === STATUS.DRAFT) return false;
  if (isPrivileged(user.role)) return true;
  if (user.role === "judge") return isAssignedJudge(application, userId);
  return false;
};

// بيجيب الطلب، ولو فيه مشكلة بيرد بنفسه ويرجّع null
const findApplicationOrFail = async (res, id) => {
  if (!isValidId(id)) {
    fail(res, 400, INVALID_ID);
    return null;
  }
  const application = await Application.findById(id);
  if (!application) {
    fail(res, 404, APPLICATION_NOT_FOUND);
    return null;
  }
  return application;
};

const getAwardInfo = (awardId) =>
  Award.findById(awardId).select("status title category type").lean();

// ───────── 5) الرقم المرجعي (عدّاد ذرّي: SPA-0001) ─────────

const getNextReferenceCode = async () => {
  const counter = await Counter.findByIdAndUpdate(
    "scientificPublishingApplication",
    { $inc: { seq: 1 } },
    { returnDocument: "after", upsert: true },
  );
  return `SPA-${String(counter.seq).padStart(4, "0")}`;
};

// ───────── 6) المرفقات (تحويلات الشكل) ─────────

// Map أو object أو فاضي → object عادي { فئة: رابط }
const getAttachmentsObj = (attachments) => {
  if (!attachments) return {};
  if (attachments instanceof Map) return Object.fromEntries(attachments);
  if (typeof attachments === "object") return { ...attachments };
  return {};
};

const attachmentsFromFiles = (entryFiles) => {
  const attachments = {};
  if (entryFiles) {
    for (const [category, file] of entryFiles) {
      attachments[category] = fileToUrl(file);
    }
  }
  return attachments;
};

const sanitizeEntry = (entry) => omit(entry, SERVER_MANAGED_ENTRY_FIELDS);

// ───────── 7) فحص بيانات الأبحاث ─────────

const checkBasicFields = (entry, ctx) => {
  const { idx, requireAt, errors, errorsByField } = ctx;

  for (const [field, label, feminine] of REQUIRED_TEXT_FIELDS) {
    requireAt(entryPath(idx, field), label, hasText(entry[field]), feminine);
  }

  if (isInvalidPageRange(entry.pageCountFrom, entry.pageCountTo)) {
    errorsByField[entryPath(idx, "pageCountTo")] = PAGE_RANGE_ERROR;
    errors.push(`البحث رقم ${idx + 1}: ${PAGE_RANGE_ERROR}`);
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
};

// تصنيف WOS / Scopus: لو مفعّل لازم الربع يتحدد
const checkClassifications = (entry, ctx) => {
  const { idx, requireAt } = ctx;
  if (!entry.isDrafted) return;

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
};

// بيانات الدفع: مطلوبة فقط لو المتقدم هو اللي دفع
const checkPayment = (financial, ctx) => {
  const { idx, requireAt } = ctx;
  const payment = financial.payment || {};
  const payPath = (field) => entryPath(idx, "financialDetails", "payment", field);

  requireAt(
    payPath("valueNumber"),
    "قيمة الدفع",
    payment.valueNumber != null && Number(payment.valueNumber) >= 0,
    true,
  );
  requireAt(payPath("valueWords"), "قيمة الدفع بالحروف", hasText(payment.valueWords), true);
  requireAt(payPath("currency"), "العملة", Boolean(payment.currency), true);
  requireAt(payPath("method"), "طريقة الدفع", Boolean(payment.method), true);
  requireAt(payPath("date"), "تاريخ الدفع", Boolean(payment.date));
  requireAt(payPath("name"), "اسم المستلم", hasText(payment.name));
  requireAt(payPath("receiptNumber"), "رقم الإيصال", hasText(payment.receiptNumber));
};

// لازم يتحدد مين دفع | المتقدم: فاتورة + تأكيدها + بيانات الدفع | غيره: ملف الإقرار بس
const checkFinancial = (entry, ctx) => {
  const { idx, requireAt } = ctx;
  const financial = entry.financialDetails || {};
  const attachments = getAttachmentsObj(entry.attachments);

  if (typeof financial.isPaidByApplicant !== "boolean") {
    requireAt(
      entryPath(idx, "financialDetails", "isPaidByApplicant"),
      "بيان الجهة المتحملة لرسوم النشر",
      false,
    );
    return;
  }

  if (financial.isPaidByApplicant) {
    requireAt(
      entryPath(idx, "attachments", "invoiceFile"),
      "ملف الفاتورة",
      Boolean(attachments.invoiceFile),
    );
    requireAt(
      entryPath(idx, "attachments", "confirmationFile"),
      "ملف تأكيد الفاتورة",
      Boolean(attachments.confirmationFile),
    );
    checkPayment(financial, ctx);
  } else {
    requireAt(
      entryPath(idx, "attachments", "declarationFile"),
      "ملف الإقرار",
      Boolean(attachments.declarationFile),
    );
  }
};

// الفحص الصارم قبل التقديم: كل نقص بيتجمّع في رسالة لكل بحث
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

    const ctx = { idx, requireAt, errors, errorsByField };
    checkBasicFields(entry, ctx);
    checkClassifications(entry, ctx);
    checkFinancial(entry, ctx);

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

    errorsByField[entryPath(idx, "researchAuthors")] =
      "مؤلف أو أكثر غير موجودين في قائمة المؤلفين الخاصة بصاحب الطلب";
    errors.push(
      `البحث رقم ${idx + 1}: يوجد مؤلفون غير مضافين في قائمة المؤلفين الخاصة بك (${badHere.length} مؤلف)`,
    );
  });

  return { errors, errorsByField };
};

// ───────── 8) تجهيز الرد للفرونت ─────────

const getAttachmentDocs = (applicationIds) =>
  Attachment.find({ applicationId: { $in: applicationIds } }).lean();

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

// بيضيف الحالات الفعلية والمرفقات على object عادي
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

// بيعمل populate للمتقدم والمؤلفين في مرة واحدة. فشل المؤلفين القدام متسامح، المتقدم لأ.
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
    warnOnce(
      `populate refs: ${err.message}`,
      `populateRefs:${application._id}`,
    );
    const required = paths.filter((p) => p.path !== RESEARCH_AUTHORS_PATH);
    if (required.length > 0) await application.populate(required);
  }
};

// طلب واحد (document) → JSON كامل. الـ populate والمرفقات بيشتغلوا مع بعض.
const toApiApplication = async (application, attachmentDocs) => {
  const [docs] = await Promise.all([
    attachmentDocs ?? getAttachmentDocs([application._id]),
    populateRefs(application),
  ]);
  return shapeApplication(application.toObject({ flattenMaps: true }), docs);
};

// قائمة طلبات (lean أو documents) بـ query واحدة للمرفقات
const toApiApplications = async (applications) => {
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
      list.push(shapeApplication(plain, docsByApplication.get(String(app._id)) || []));
    } catch (err) {
      console.error("application toApiApplications:", String(app._id), err?.message);
    }
  }
  return list;
};

// لو التجهيز فشل بعد نجاح العملية يرجّع نسخة بسيطة بدل 500
const sendApplication = async (
  res,
  application,
  { statusCode = 200, message, attachmentDocs } = {},
) => {
  let data;
  try {
    data = await toApiApplication(application, attachmentDocs);
  } catch (err) {
    console.error("فشل تجهيز الاستجابة:", err.message);
    data = application.toObject({ flattenMaps: true });
  }
  return ok(res, data, statusCode, message ? { message } : {});
};

// query موحّدة للقوائم (lean أسرع بكتير من الـ documents)
const listApplications = (filter, { withJudges = false, sort = { createdAt: -1 } } = {}) => {
  const query = Application.find(filter)
    .populate("awardId")
    .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS));
  if (withJudges) query.populate(judgePopulate(JUDGE_PROFILE_FIELDS));
  return query.populate(researchAuthorsPopulate()).sort(sort).lean();
};

// ───────── 9) الملفات على الـ disk (كلها في الخلفية) ─────────

const unlinkFiles = async (urls) => {
  await Promise.allSettled(urls.map((url) => safeUnlinkByUrl(url)));
};

const unlinkFilesLater = (urls) => {
  if (urls.length > 0) runInBackground("حذف الملفات", () => unlinkFiles(urls));
};

const discardUploadsLater = (files) => {
  if (files.length > 0) {
    runInBackground("حذف الملفات المرفوعة", () => deleteMulterFiles(files));
  }
};

// مسح الملفات اللي اترفعت ومحدش استخدمها في أي مرفق نهائي
const discardUnusedUploads = (uploadedFiles, attachmentMaps) => {
  const used = new Set(attachmentMaps.flatMap((a) => Object.values(a)));
  discardUploadsLater(uploadedFiles.filter((f) => !used.has(fileToUrl(f))));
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

// ───────── 10) الإشعارات (بتتنفذ في الخلفية) ─────────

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
    category: award?.category,
    type: award?.type,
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
    category: award?.category,
    type: award?.type,
    awardId: application.awardId,
    link: `admin/applications/${application._id}?mode=view`,
  });
};

const notifyApplicantOfStatusChange = async (application, award, newStatus) => {
  const reasonSuffix = application.statusReason ? ` — السبب: ${application.statusReason}` : "";
  const awardTitle = award?.title || "";

  if (newStatus === STATUS.GRIEVANCE_EDITING) {
    return sendNotificationToUser({
      userId: application.applicantId,
      title: "يمكنك تعديل طلبك الآن",
      message: `تم فتح طلبك على جائزة "${awardTitle}" للتعديل بعد التظلم. يمكنك تعديل بيانات الطلب وإرساله مرة أخرى${reasonSuffix}`,
      notificationType: "APPLICATION_STATUS_CHANGED",
      category: award?.category,
      type: award?.type,
      awardId: application.awardId,
      link: "applicant/my-applications",
    });
  }

  await sendNotificationToUser({
    userId: application.applicantId,
    title: "تحديث حالة طلبك",
    message: `تم تغيير حالة طلبك على جائزة "${awardTitle}" إلى "${statusLabel(newStatus)}"${reasonSuffix}`,
    notificationType: "APPLICATION_STATUS_CHANGED",
    category: award?.category,
    type: award?.type,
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
    category: award?.category,
    type: award?.type,
    awardId: application.awardId,
    link: `applicant/scientific-publishing/${application._id}/edit`,
  });
};

// ───────── 11) أدوات التعديل: النسخة الاحتياطية وخطة الأبحاث والمرفقات ─────────

// بياخد نسخة من الطلب والمرفقات قبل التعديل ويرجّع دالة استرجاع.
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
      application.internationalResearchEvaluation = appSnapshot.internationalResearchEvaluation;
      application.markModified("internationalResearchEvaluation");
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
 *  - المرفقات: "remove" بتشيل، والملف الجديد بيضيف أو يستبدل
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

    for (const [category, value] of Object.entries(entry.attachments || {})) {
      if (value === "remove") delete finalAttachments[category];
    }

    const entryFiles = filesByEntry.get(idx);
    Object.assign(finalAttachments, attachmentsFromFiles(entryFiles));

    // الحالة والمرفقات بنتحكم فيهم إحنا، مش الفرونت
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
  status: entry.status,
  attachments: entry.finalAttachments,
});

// بيظبّط جدول Attachment على الحالة الجديدة: كل العمليات في bulkWrite واحدة
const syncAttachmentDocs = async (application, plan, uploadedBy) => {
  const { entries, removedEntries } = plan;
  const ops = [];
  const staleFilters = [];

  entries.forEach(({ entryFiles }, idx) => {
    const savedEntry = application.internationalResearchEvaluation[idx];

    // ملف جديد: إضافة أو استبدال على (طلب + بحث + فئة)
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

    // أي مرفق فئته مبقتش في المرفقات النهائية
    staleFilters.push({
      journalEntryId: savedEntry._id,
      category: { $nin: Object.keys(getAttachmentsObj(savedEntry.attachments)) },
    });
  });

  // كل مرفقات الأبحاث المحذوفة
  if (removedEntries.length > 0) {
    staleFilters.push({ journalEntryId: { $in: removedEntries.map((e) => e._id) } });
  }

  if (staleFilters.length > 0) {
    ops.push({
      deleteMany: { filter: { applicationId: application._id, $or: staleFilters } },
    });
  }
  if (ops.length > 0) await Attachment.bulkWrite(ops);
};

// ───────── 12) إنشاء وتعديل وحذف الطلب ─────────

// إنشاء طلب (مسودة أو تقديم مباشر). المتقدم يقدر يقدّم أكتر من طلب على نفس الجائزة.
const createApplication = async (req, res, next) => {
  const uploadedFiles = getRequestFiles(req);
  const abort = (statusCode, message, extra) => {
    discardUploadsLater(uploadedFiles);
    return res.status(statusCode).json({ success: false, message, ...extra });
  };

  try {
    const { awardId, internationalResearchEvaluation } = req.body;
    const status = req.body.status || STATUS.DRAFT;
    const applicantId = getRequesterId(req);

    if (!isValidId(awardId)) return abort(400, INVALID_ID);
    if (![STATUS.DRAFT, STATUS.PENDING].includes(status)) {
      return abort(400, "حالة الطلب غير صحيحة");
    }

    const filesByEntry = groupFilesByEntryIndex(uploadedFiles);
    const entries = (
      Array.isArray(internationalResearchEvaluation) ? internationalResearchEvaluation : []
    ).map((entry, idx) => ({
      ...sanitizeEntry(entry),
      attachments: attachmentsFromFiles(filesByEntry.get(idx)),
    }));

    // فحص المؤلفين شغال بالتوازي مع جلب الجائزة (وخطؤه بيطلع عند الـ await تحت)
    const authorsPromise = validateAuthorsBelongTo(entries, applicantId);
    authorsPromise.catch(() => {});

    const award = await getAwardInfo(awardId);
    if (!award) return abort(404, AWARD_NOT_FOUND);
    if (award.status !== AWARD_OPEN_STATUS) return abort(400, AWARD_NOT_OPEN);

    if (status === STATUS.PENDING) {
      const { errors, errorsByField } = validatePendingApplicationData(entries);
      if (errors.length > 0) {
        return abort(400, INCOMPLETE_PENDING, { errors, errorsByField });
      }
    }

    const authorsCheck = await authorsPromise;
    if (authorsCheck.errors.length > 0) {
      return abort(400, INCOMPLETE_PENDING, {
        errors: authorsCheck.errors,
        errorsByField: authorsCheck.errorsByField,
      });
    }

    const isPending = status === STATUS.PENDING;
    const application = new Application({
      referenceCode: null,
      awardId,
      applicantId,
      status,
      statusHistory: isPending
        ? [{ from: STATUS.DRAFT, to: STATUS.PENDING, changedBy: applicantId }]
        : [],
      internationalResearchEvaluation: entries,
    });
    await application.save();

    const rollback = () =>
      Application.deleteOne({ _id: application._id }).catch((e) =>
        console.error("createApplication: فشل التراجع عن الطلب", e.message),
      );

    // لو حفظ المرفقات فشل نمسح الطلب كأنه محصلش
    let savedAttachments = [];
    const attachmentDocs = buildAttachmentDocs(application, filesByEntry, applicantId);
    if (attachmentDocs.length > 0) {
      try {
        savedAttachments = await Attachment.insertMany(attachmentDocs);
      } catch (attErr) {
        await rollback();
        throw attErr;
      }
    }

    // الرقم المرجعي بيتولّد بعد ما كل حاجة تنجح (عشان مفيش أرقام ضايعة)
    if (isPending) {
      try {
        application.referenceCode = await getNextReferenceCode();
        await application.save();
      } catch (refErr) {
        await rollback();
        throw refErr;
      }
    }

    discardUnusedUploads(uploadedFiles, entries.map((e) => e.attachments));

    if (isPending) {
      notifyInBackground("createApplication", () =>
        notifyAdminsOfNewApplication(application, award),
      );
    }

    return sendApplication(res, application, {
      statusCode: 201,
      attachmentDocs: savedAttachments,
    });
  } catch (error) {
    discardUploadsLater(uploadedFiles);
    console.error("application createApplication:", error?.message);
    return handleError(error, res, next);
  }
};

/*
 * تعديل طلب (على req._existingApplication الجاي من middleware).
 *  - المالك يعدّل بس وهو مسودة / معلّق / تعديل بعد التظلم
 *  - الأدمن والمحكّم المعيّن يعدّلوا في أي حالة
 *  - الحالة تتغير من هنا في حالتين: تقديم المسودة، وإعادة إرسال تعديلات التظلم
 *  - أثناء وجود تظلم الحالة ثابتة والحذف ممنوع
 */
const updateApplication = async (req, res, next) => {
  const uploadedFiles = getRequestFiles(req);
  const abort = (statusCode, message, extra) => {
    discardUploadsLater(uploadedFiles);
    return res.status(statusCode).json({ success: false, message, ...extra });
  };
  const application = req._existingApplication;

  try {
    const { status: incomingStatus, internationalResearchEvaluation: incomingEntries } = req.body;
    const requesterId = getRequesterId(req);
    const privileged = isPrivileged(req.user.role);
    const isOwner = isOwnerOf(application, requesterId);
    const isReviewer = req.user.role === "judge" && isAssignedJudge(application, requesterId);
    const previousStatus = application.status;

    // أثناء وجود تظلم مفتوح الحالة بتفضل ثابتة مهما بعت الفرونت
    const inGrievance = Boolean(application.grievanceAt);
    const requestedStatus = inGrievance ? undefined : incomingStatus;

    // المالك بيبعت status = "grievance" عشان ينهي "تعديل بعد التظلم" ويرجع الطلب للمراجعة.
    // الحفظ العادي بيسيب الطلب في grievance_editing عشان يكمّل تعديله.
    const finishingGrievanceEditing =
      previousStatus === STATUS.GRIEVANCE_EDITING &&
      isOwner &&
      incomingStatus === STATUS.GRIEVANCE;

    const canEditAnyStatus = privileged || isReviewer;
    const isSubmission = previousStatus === STATUS.DRAFT && requestedStatus === STATUS.PENDING;

    // --- الصلاحيات ---
    if (!isOwner && !privileged && !isReviewer) {
      return abort(403, "غير مسموح لك بتعديل هذا الطلب");
    }

    // المحكّم مالوش دعوة بالمسودة ولا بالتقديم
    const reviewerOnly = isReviewer && !isOwner && !privileged;
    if (reviewerOnly && (previousStatus === STATUS.DRAFT || isSubmission)) {
      return abort(403, "غير مسموح لك بتعديل هذا الطلب");
    }

    if (!canEditAnyStatus && !isEditableStatus(previousStatus) && !application.grievanceAt) {
      return abort(403, "لا يمكن تعديل الطلب بعد بدء مراجعته");
    }

    // --- الحالة ---
    if (requestedStatus === STATUS.DRAFT && previousStatus !== STATUS.DRAFT) {
      return abort(400, "لا يمكن إرجاع الطلب لحالة مسودة بعد أن أصبح معلقًا");
    }
    if (
      requestedStatus &&
      requestedStatus !== previousStatus &&
      !isSubmission &&
      !finishingGrievanceEditing
    ) {
      return abort(400, "لا يمكن تغيير حالة الطلب من هذا المسار");
    }

    // التقديم يتطلب جائزة مفتوحة (وبنحتفظ بيها للإشعار)
    let award = null;
    if (isSubmission) {
      award = await getAwardInfo(application.awardId);
      if (!award) return abort(404, AWARD_NOT_FOUND);
      if (award.status !== AWARD_OPEN_STATUS) return abort(400, AWARD_NOT_OPEN);
    }

    // --- خطة الأبحاث ---
    const filesByEntry = groupFilesByEntryIndex(uploadedFiles);
    const hasEntries = Array.isArray(incomingEntries);
    const restore = hasEntries ? createRestorer(application) : null;
    const plan = hasEntries ? prepareEntries(application, incomingEntries, filesByEntry) : null;

    if (inGrievance && plan && plan.removedEntries.length > 0) {
      return abort(403, GRIEVANCE_NO_DELETE);
    }

    // غير الإداريين ميحذفوش بحث اتبتّ فيه
    if (
      plan &&
      !canEditAnyStatus &&
      plan.removedEntries.some((e) => getEffectiveStatus(e) !== ENTRY_STATUS.PENDING)
    ) {
      return abort(400, "لا يمكن حذف بحث تم البت فيه");
    }

    // --- تطبيق التعديلات في الذاكرة ---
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

    // --- فحوصات البيانات ---
    const authorsCheck = await validateAuthorsBelongTo(
      application.internationalResearchEvaluation,
      String(application.applicantId),
    );
    if (authorsCheck.errors.length > 0) {
      return abort(400, INCOMPLETE_PENDING, {
        errors: authorsCheck.errors,
        errorsByField: authorsCheck.errorsByField,
      });
    }

    // الفحص الصارم: في التقديم، وأثناء التظلم، وأثناء تعديل الطلب بعد التظلم
    if (
      application.status === STATUS.PENDING ||
      inGrievance ||
      application.status === STATUS.GRIEVANCE_EDITING
    ) {
      const { errors, errorsByField } = validatePendingApplicationData(
        application.internationalResearchEvaluation,
      );
      if (errors.length > 0) {
        return abort(400, INCOMPLETE_PENDING, { errors, errorsByField });
      }

      if (application.status === STATUS.PENDING && !application.referenceCode) {
        application.referenceCode = await getNextReferenceCode();
      }
    }

    // إنهاء "التعديل بعد التظلم": الطلب يرجع "قيد تظلم" والتظلم نفسه يفضل مفتوح.
    // بنغيّر الحالة هنا عشان تتحفظ مع باقي التعديلات في save واحدة.
    if (finishingGrievanceEditing) {
      application.status = STATUS.GRIEVANCE;
      application.statusHistory.push({
        from: STATUS.GRIEVANCE_EDITING,
        to: STATUS.GRIEVANCE,
        changedAt: new Date(),
        changedBy: requesterId,
      });
    }

    // --- الحفظ ومزامنة المرفقات (ولو فشلت نرجّع النسخة الاحتياطية) ---
    await application.save();

    if (plan) {
      try {
        await syncAttachmentDocs(application, plan, requesterId);
      } catch (attachErr) {
        await restore();
        throw attachErr;
      }
    }

    unlinkFilesLater(plan?.filesToDelete || []);
    discardUnusedUploads(uploadedFiles, plan ? plan.entries.map((e) => e.finalAttachments) : []);

    // --- إشعار الأدمن (لو المالك قدّم أو أضاف أبحاث بعد التقديم) ---
    const wasDraft = previousStatus === STATUS.DRAFT;
    const addedEntries = plan ? plan.entries.filter((e) => e.isNew).length : 0;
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

    return sendApplication(res, application);
  } catch (error) {
    discardUploadsLater(uploadedFiles);
    console.error("application updateApplication:", error?.message);
    return handleError(error, res, next);
  }
};

// حذف طلب كامل: الأدمن أي طلب، والمالك مسودته بس، وممنوع أثناء التظلم
const deleteApplication = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    if (application.grievanceAt) {
      return fail(res, 403, "لا يمكن حذف طلب أثناء وجود تظلم عليه");
    }

    const isOwner = isOwnerOf(application, getRequesterId(req));
    const canDelete =
      isPrivileged(req.user.role) || (isOwner && application.status === STATUS.DRAFT);

    if (!canDelete) {
      return fail(
        res,
        403,
        isOwner ? "لا يمكن حذف طلب تم تقديمه" : "غير مسموح لك بحذف هذا الطلب",
      );
    }

    const attachments = await Attachment.find({ applicationId: application._id }).lean();

    const urlsToDelete = new Set(
      [
        ...attachments.map((att) => att.url),
        ...application.internationalResearchEvaluation.flatMap((entry) =>
          Object.values(getAttachmentsObj(entry.attachments)),
        ),
      ].filter(Boolean),
    );

    await application.deleteOne();

    // التنظيف بعد الحذف في الخلفية
    runInBackground("deleteApplication: فشل تنظيف المرفقات", () =>
      Attachment.deleteMany({ applicationId: application._id }),
    );
    unlinkFilesLater([...urlsToDelete]);

    return res.json({ success: true, message: "تم حذف الطلب وكل الملفات المرتبطة به" });
  } catch (error) {
    console.error("application deleteApplication:", error?.message);
    return next(error);
  }
};

// حذف بحث واحد (journal_id هو _id البحث). ممنوع أثناء التظلم، ومينفعش يتحذف آخر بحث في طلب مقدَّم
const deleteJournalEntry = async (req, res, next) => {
  try {
    if (!isValidId(req.params.journal_id)) return fail(res, 400, INVALID_ID);

    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    const privileged = isPrivileged(req.user.role);
    const isOwner = isOwnerOf(application, getRequesterId(req));
    if (!isOwner && !privileged) return fail(res, 403, "غير مسموح لك بحذف هذا البحث");

    if (application.grievanceAt) return fail(res, 403, GRIEVANCE_NO_DELETE);

    const entry = application.internationalResearchEvaluation.id(req.params.journal_id);
    if (!entry) return fail(res, 404, "البحث غير موجود");

    if (!privileged) {
      if (!isEditableStatus(application.status)) {
        return fail(res, 403, "لا يمكن حذف بحث بعد بدء مراجعة الطلب");
      }
      if (getEffectiveStatus(entry) !== ENTRY_STATUS.PENDING) {
        return fail(res, 400, "لا يمكن حذف بحث تم البت فيه");
      }
    }

    if (
      application.status !== STATUS.DRAFT &&
      application.internationalResearchEvaluation.length <= 1
    ) {
      return fail(res, 400, "لا يمكن حذف آخر بحث في طلب مقدَّم");
    }

    const entryId = entry._id;
    const urlsToDelete = Object.values(getAttachmentsObj(entry.attachments));

    application.internationalResearchEvaluation.pull(entryId);
    await application.save();

    runInBackground("deleteJournalEntry: فشل تنظيف المرفقات", () =>
      Attachment.deleteMany({ applicationId: application._id, journalEntryId: entryId }),
    );
    unlinkFilesLater(urlsToDelete);

    return sendApplication(res, application, { message: "تم حذف البحث بنجاح" });
  } catch (error) {
    console.error("application deleteJournalEntry:", error?.message);
    return handleError(error, res, next);
  }
};

// ───────── 13) عرض الطلبات ─────────

const getApplication = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return fail(res, 400, INVALID_ID);

    // الطلب والمرفقات بالتوازي
    const [application, attachmentDocs] = await Promise.all([
      Application.findById(id)
        .populate("awardId")
        .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS))
        .populate(judgePopulate(JUDGE_PROFILE_FIELDS))
        .populate(researchAuthorsPopulate()),
      getAttachmentDocs([id]),
    ]);

    if (!application) return fail(res, 404, APPLICATION_NOT_FOUND);
    if (!canViewApplication(application, req.user)) {
      return fail(res, 403, "غير مسموح لك بعرض هذا الطلب");
    }

    return res
      .status(200)
      .json({ success: true, data: await toApiApplication(application, attachmentDocs) });
  } catch (error) {
    console.error("application getApplication:", error?.message);
    return next(error);
  }
};

// كل الطلبات ماعدا المسودات (للإدارة، والصلاحية على مستوى الـ route)
const getAllApplications = async (req, res, next) => {
  try {
    const applications = await listApplications(
      { status: { $ne: STATUS.DRAFT } },
      { withJudges: true },
    );
    return res.status(200).json({ success: true, data: await toApiApplications(applications) });
  } catch (error) {
    console.error("application getAllApplications:", error?.message);
    return next(error);
  }
};

// الطلبات المعيّن عليها المحكّم الحالي (من غير المسودات)
const getJudgeApplications = async (req, res, next) => {
  try {
    const applications = await listApplications({
      judgmentIds: getRequesterId(req),
      status: { $ne: STATUS.DRAFT },
    });
    return res.status(200).json({ success: true, data: await toApiApplications(applications) });
  } catch (error) {
    console.error("application getJudgeApplications:", error?.message);
    return next(error);
  }
};

// طلبات مستخدم: صاحب الحساب يشوف كل حاجة، والإدارة من غير المسودات
const getApplicationByUserId = async (req, res, next) => {
  try {
    const requesterId = getRequesterId(req);
    const targetUserId = req.params.userId || requesterId;

    if (!isValidId(targetUserId)) return fail(res, 400, INVALID_ID);

    const isOwner = targetUserId === requesterId;
    if (!isOwner && !isPrivileged(req.user.role)) {
      return fail(res, 403, "غير مسموح لك بعرض طلبات هذا المستخدم");
    }

    const filter = { applicantId: targetUserId };
    if (!isOwner) filter.status = { $ne: STATUS.DRAFT };

    const applications = await listApplications(filter);
    return res.status(200).json({ success: true, data: await toApiApplications(applications) });
  } catch (error) {
    console.error("application getApplicationByUserId:", error?.message);
    return next(error);
  }
};

// ───────── 14) المراجعة: المحكّمين وحالات الأبحاث والطلب ─────────

// القائمة الجديدة بتحل محل القديمة (وممكن تبقى فاضية)
const assignJudgers = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    if (application.status === STATUS.DRAFT) {
      return fail(res, 400, "لا يمكن تعيين محكمين على طلب مسودة");
    }

    const { judgeIds } = req.body;
    if (!Array.isArray(judgeIds)) {
      return fail(res, 400, "يجب إرسال قائمة المحكّمين (ويمكن أن تكون فارغة)");
    }

    const uniqueJudgeIds = [...new Set(judgeIds.map(String))];
    if (!uniqueJudgeIds.every(isValidId)) return fail(res, 400, INVALID_ID);
    if (uniqueJudgeIds.includes(String(application.applicantId))) {
      return fail(res, 400, "لا يمكن تعيين المتقدم محكمًا على بحثه الخاص");
    }

    // لازم كلهم محكّمين نشطين
    if (uniqueJudgeIds.length > 0) {
      const judges = await User.find({
        _id: { $in: uniqueJudgeIds },
        role: "judge",
        isActive: true,
      })
        .select("_id")
        .lean();
      if (judges.length !== uniqueJudgeIds.length) {
        return fail(res, 400, "بعض المحكّمين غير موجودين أو غير مفعّلين");
      }
    }

    const previousJudges = new Set(application.judgmentIds.map(String));
    const newlyAssigned = uniqueJudgeIds.filter((id) => !previousJudges.has(id));

    application.judgmentIds = uniqueJudgeIds;
    await application.save();

    // الإشعار للمعيّنين الجدد بس
    if (newlyAssigned.length > 0) {
      notifyInBackground("assignJudgers", async () => {
        const award = await getAwardInfo(application.awardId);
        await sendNotificationToUsers({
          userIds: newlyAssigned,
          title: "تم تعيينك محكمًا على بحث جديد",
          message: `تم تعيينك محكمًا لتقييم بحث مقدَّم على جائزة "${award?.title || ""}"`,
          notificationType: "JUDGERS_ASSIGNED",
          category: award?.category,
          type: award?.type,
          awardId: application.awardId,
          link: "judge/assigned-applications",
        });
      });
    }

    return sendApplication(res, application);
  } catch (error) {
    console.error("application assignJudgers:", error?.message);
    return handleError(error, res, next);
  }
};

/*
 * تغيير حالة بحث (مقبول / مرفوض / معلّق).
 * لو الطلب في تظلم، أو البحث اتقيّم قبل كده بعد تظلم، النتيجة بتتكتب في
 * statusAfterGrievance والقرار الأصلي يفضل محفوظ.
 */
const updateJournalEntryStatus = async (req, res, next) => {
  try {
    if (!isValidId(req.params.journal_id)) return fail(res, 400, INVALID_ID);

    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    if (req.user.role === "judge" && !isAssignedJudge(application, getRequesterId(req))) {
      return fail(res, 403, NOT_ASSIGNED_JUDGE);
    }
    if (application.status === STATUS.DRAFT) {
      return fail(res, 400, "لا يمكن تغيير حالة بحث في طلب مسودة");
    }

    const entry = application.internationalResearchEvaluation.id(req.params.journal_id);
    if (!entry) return fail(res, 404, "البحث غير موجود");

    const previousStatus = getEffectiveStatus(entry);
    const newStatus = req.body.status;

    if (!Object.values(ENTRY_STATUS).includes(newStatus)) {
      return fail(res, 400, "حالة البحث غير صحيحة");
    }

    const rejectionReason =
      newStatus === ENTRY_STATUS.REJECTED ? req.body.reason || null : null;

    const writeToAfterGrievance =
      Boolean(application.grievanceAt) || hasText(entry.statusAfterGrievance);

    // الموديل بيقبل مقبول/مرفوض بس في statusAfterGrievance
    if (writeToAfterGrievance && newStatus === ENTRY_STATUS.PENDING) {
      return fail(res, 400, "لا يمكن إرجاع نتيجة بحث إلى معلّق بعد التظلم، اختر مقبول أو مرفوض");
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

    return sendApplication(res, application);
  } catch (error) {
    console.error("application updateJournalEntryStatus:", error?.message);
    return handleError(error, res, next);
  }
};

/*
 * تغيير حالة الطلب كله: أي حالة لأي حالة ماعدا الرجوع لمسودة.
 * الدخول في تظلم وقفله بيعدّلوا بيانات التظلم على مستوى الطلب فقط.
 */
const updateApplicationStatus = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    if (req.user.role === "judge" && !isAssignedJudge(application, getRequesterId(req))) {
      return fail(res, 403, NOT_ASSIGNED_JUDGE);
    }

    const { status: newStatus, reason } = req.body;
    const previousStatus = application.status;

    if (!Object.values(STATUS).includes(newStatus)) {
      return fail(res, 400, "حالة الطلب غير صحيحة");
    }
    if (newStatus === STATUS.DRAFT) {
      return fail(res, 400, "لا يمكن إرجاع الطلب إلى حالة مسودة");
    }
    if (previousStatus === STATUS.DRAFT) {
      return fail(res, 400, "لا يمكن تغيير حالة طلب لم يتم تقديمه بعد");
    }
    if (previousStatus === newStatus) {
      return fail(res, 400, `الطلب بالفعل في حالة "${statusLabel(newStatus)}"`);
    }

    // الجائزة بتتجلب مرة واحدة: للفحص هنا، وللإشعار بعد كده
    const award = await getAwardInfo(application.awardId);

    // "التعديل بعد التظلم" لازم يكون فيه تظلم مفتوح وفترة تظلم الجائزة لسه شغالة
    if (newStatus === STATUS.GRIEVANCE_EDITING) {
      if (!application.grievanceAt) {
        return fail(res, 400, "لا يمكن فتح الطلب للتعديل — لا يوجد تظلم مفتوح عليه");
      }
      if (award && award.status !== AWARD_GRIEVANCE_STATUS) {
        return fail(res, 400, "لا يمكن فتح الطلب للتعديل — فترة تظلم الجائزة انتهت");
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
      // دخول التظلم من الإدارة
      application.statusBeforeGrievance = previousStatus;
      application.grievanceReason =
        cleanReason || "تم تحويل الطلب إلى حالة تظلم بواسطة الإدارة";
      application.grievanceAt = new Date();
    } else if (newStatus === STATUS.GRIEVANCE_EDITING) {
      // التظلم يفضل مفتوح. statusBeforeGrievance للتوضيح بس (مش للإرجاع).
      if (!hasText(application.statusBeforeGrievance)) {
        application.statusBeforeGrievance = previousStatus;
      }
    } else if (application.grievanceAt) {
      // خروج نهائي من التظلم: بنمسح بيانات الطلب، ونتايج الأبحاث بتفضل محفوظة
      application.statusBeforeGrievance = null;
      application.grievanceReason = null;
      application.grievanceAt = null;
    }

    await application.save();

    notifyInBackground("updateApplicationStatus", () =>
      notifyApplicantOfStatusChange(application, award, newStatus),
    );

    return sendApplication(res, application);
  } catch (error) {
    console.error("application updateApplicationStatus:", error?.message);
    return handleError(error, res, next);
  }
};

// ───────── 15) التظلم ─────────

// إشعار المحكّمين المعيّنين وكل الإدارة بوجود تظلم جديد
const notifyGrievanceRecipients = async (application, award, applicantName, reason) => {
  const recipients = new Set();
  for (const judgeId of application.judgmentIds || []) {
    recipients.add(String(judgeId));
  }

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
    category: award?.category,
    type: award?.type,
    awardId: application.awardId,
    link: `admin/applications/${application._id}?mode=view`,
  });
};

// بيرجّع خطأ { status, message } أو null
const grievanceAccessError = (req, application) => {
  if (!isOwnerOf(application, getRequesterId(req)) && !isPrivileged(req.user.role)) {
    return { status: 403, message: "هذا الطلب ليس لك" };
  }
  if (application.grievanceAt) {
    return { status: 409, message: "لقد قمت بتقديم تظلم على هذا الطلب من قبل" };
  }
  if (application.status === STATUS.DRAFT) {
    return { status: 403, message: "لا يمكن تقديم تظلم على طلب لم يتم تقديمه" };
  }
  return null;
};

const grievanceAwardError = (award) => {
  if (!award) return { status: 404, message: AWARD_NOT_FOUND };
  if (award.status !== AWARD_GRIEVANCE_STATUS) {
    return { status: 400, message: "لا يمكن تقديم تظلم إلا في فترة تظلم الجائزة المفتوحة" };
  }
  return null;
};

// تقديم التظلم مبيحوّلش الطلب لـ "قيد تظلم": الحالة بتفضل زي ما هي
const enterGrievanceState = (application, reason) => {
  application.grievanceReason = reason;
  application.grievanceAt = new Date();
};

const completeGrievance = async (res, application, award, reason) => {
  await application.save();

  notifyInBackground("submitGrievance", async () => {
    const applicantName = await getApplicantName(application.applicantId);
    await notifyGrievanceRecipients(application, award, applicantName, reason);
  });

  return sendApplication(res, application, { message: "تم إرسال تظلمك بنجاح" });
};

// الشروط بالترتيب: صلاحية → الجائزة في فترة التظلم → وجود بحث مرفوض → حفظ وإشعار
const submitGrievance = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return fail(res, 400, INVALID_ID);

    const application = await Application.findById(req.params.id);
    if (!application) return fail(res, 404, APPLICATION_NOT_FOUND);

    const accessError = grievanceAccessError(req, application);
    if (accessError) return fail(res, accessError.status, accessError.message);

    const award = await getAwardInfo(application.awardId);
    const awardError = grievanceAwardError(award);
    if (awardError) return fail(res, awardError.status, awardError.message);

    if (!hasAnyRejectedEntry(application.internationalResearchEvaluation)) {
      return fail(res, 400, "لا يمكن تقديم تظلم إلا إذا كان هناك بحث مرفوض في الطلب");
    }

    const reason = String(req.body.reason).trim();
    enterGrievanceState(application, reason);

    return completeGrievance(res, application, award, reason);
  } catch (error) {
    console.error("application submitGrievance:", error?.message);
    return handleError(error, res, next);
  }
};

// المتقدم طلباته، المحكّم المعيّن عليه، والإدارة الكل. المتقدم مبيشوفش مين غيّر الحالة.
const listGrievanceApplications = async (req, res, next) => {
  try {
    const role = req.user.role;
    const requesterId = getRequesterId(req);

    const filter = { grievanceAt: { $ne: null } };
    if (role === "applicant") {
      filter.applicantId = requesterId;
    } else if (role === "judge") {
      if (req.query.scope === "mine") {
        filter.applicantId = requesterId;
      } else {
        filter.judgmentIds = requesterId;
      }
    } else if (!isPrivileged(role)) {
      return fail(res, 403, "غير مسموح لك بعرض هذا الطلب");
    }

    const applications = await listApplications(filter, {
      withJudges: true,
      sort: { grievanceAt: -1, createdAt: -1 },
    });
    const list = await toApiApplications(applications);

    if (role === "applicant") {
      for (const item of list) {
        for (const entry of item.statusHistory || []) {
          delete entry.changedBy;
        }
      }
    }

    return res.status(200).json({ success: true, data: list });
  } catch (error) {
    console.error("application listGrievanceApplications:", error?.message);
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