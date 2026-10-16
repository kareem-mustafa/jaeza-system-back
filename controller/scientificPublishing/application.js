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

/* ================================================================== */
/* 1) الثوابت والرسائل                                                  */
/* ================================================================== */

/* الأدوار الإدارية */
const PRIVILEGED_ROLES = ["admin", "supervisor"];

/* حقول البحث اللي السيرفر وحده يتحكم فيها (بتتشال لو جاية من الفرونت) */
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

/* الحقول النصية المطلوبة في كل بحث عند التقديم: [اسم الحقل، التسمية، مؤنث؟] */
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

/* كل رسائل الخطأ في مكان واحد */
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
  GRIEVANCE_EDITING_NO_GRIEVANCE:
    "لا يمكن فتح الطلب للتعديل — لا يوجد تظلم مفتوح عليه",
  GRIEVANCE_EDITING_AWARD_CLOSED:
    "لا يمكن فتح الطلب للتعديل — فترة تظلم الجائزة انتهت",
};

/* ================================================================== */
/* 2) دوال صغيرة عامة                                                   */
/* ================================================================== */

/* هل الـ id صيغته صالحة؟ */
const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

/* id المستخدم الحالي كنص */
const getRequesterId = (req) => String(req.user._id || req.user.id);

/* هل الدور إداري (admin / supervisor)؟ */
const isPrivileged = (role) => PRIVILEGED_ROLES.includes(role);

/* هل القيمة فيها كلام فعلي؟ (المسافات الفاضية متتحسبش) */
const hasText = (value) => Boolean(value && String(value).trim());

/* نسخة من الـ object من غير مفاتيح معيّنة */
const omit = (obj, keys) =>
  Object.fromEntries(
    Object.entries(obj || {}).filter(([key]) => !keys.includes(key)),
  );

/* بيطبع تحذير مرة واحدة بس لكل مفتاح (عشان اللوج ميتملاش) */
const warnedOnce = new Set();
const warnOnce = (message, key = message) => {
  if (warnedOnce.has(key)) return;
  warnedOnce.add(key);
  console.warn(`[application] ${message}`);
};

/* ================================================================== */
/* 3) الردود ومعالجة الأخطاء                                            */
/* ================================================================== */

/* رد نجاح بالشكل الموحّد */
const ok = (res, data, statusCode = 200, extra = {}) =>
  res.status(statusCode).json({ success: true, ...extra, data });

/* رد فشل بالشكل الموحّد */
const fail = (res, statusCode, message, extra = {}) =>
  res.status(statusCode).json({ success: false, message, ...extra });

/* مسار حقل جوه بحث (بيستخدمه الفرونت عشان يحط الخطأ تحت الحقل الصح) */
const entryPath = (idx, ...rest) =>
  ["internationalResearchEvaluation", String(idx), ...rest].join(".");

/* تحويل أخطاء Mongoose لشكل { المسار: الرسالة } */
const mongooseErrorsByField = (err) => {
  const out = {};
  for (const [path, detail] of Object.entries(err.errors || {})) {
    const key = path || "root";
    if (key in out) continue;
    out[key] = detail?.message || MSG.INVALID_DATA;
  }
  return out;
};

/* رسالة واحدة ملخصة من أخطاء الحقول */
const summarizeFieldErrors = (errorsByField) => {
  const keys = Object.keys(errorsByField);
  if (keys.length === 0) return MSG.INVALID_DATA;
  return keys.length === 1
    ? errorsByField[keys[0]]
    : `بيانات غير صالحة (${keys.length} أخطاء)`;
};

/* الـ catch المركزي: أخطاء البيانات والـ ID بترجع 400، والباقي لـ error middleware */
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

/* ================================================================== */
/* 4) الصلاحيات وجلب الطلب                                              */
/* ================================================================== */

/* هل المستخدم هو صاحب الطلب؟ */
const isOwnerOf = (application, userId) =>
  String(application.applicantId?._id || application.applicantId) === userId;

/* هل المستخدم محكّم معيّن على الطلب؟ */
const isAssignedJudge = (application, userId) =>
  (application.judgmentIds || []).some(
    (judge) => String(judge?._id || judge) === userId,
  );

/*
 * مين يقدر يشوف الطلب؟
 * صاحبه دايماً، المسودة محدش غيره، الإدارة أي طلب مش مسودة،
 * والمحكّم الطلبات المعيّن عليها بس.
 */
const canViewApplication = (application, user) => {
  const userId = String(user._id || user.id);
  if (isOwnerOf(application, userId)) return true;
  if (application.status === STATUS.DRAFT) return false;
  if (isPrivileged(user.role)) return true;
  if (user.role === "judge") return isAssignedJudge(application, userId);
  return false;
};

/* بيجيب الطلب، ولو فيه مشكلة بيرد بنفسه ويرجّع null */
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

/* بيجيب بيانات الجائزة اللي محتاجينها في الإشعارات */
const getAwardInfo = (awardId) =>
  Award.findById(awardId).select("status title category type");

/* ================================================================== */
/* 5) الرقم المرجعي                                                     */
/* ================================================================== */

/* بيولّد رقم زي SPA-0001 بعدّاد ذرّي، فمفيش اتنين ياخدوا نفس الرقم */
const getNextReferenceCode = async () => {
  const counter = await Counter.findByIdAndUpdate(
    "scientificPublishingApplication",
    { $inc: { seq: 1 } },
    { returnDocument: "after", upsert: true },
  );
  return `SPA-${String(counter.seq).padStart(4, "0")}`;
};

/* ================================================================== */
/* 6) المرفقات (تحويلات الشكل)                                          */
/* ================================================================== */

/* توحيد شكل المرفقات: Map أو object أو فاضي → object عادي { فئة: رابط } */
const getAttachmentsObj = (attachments) => {
  if (!attachments) return {};
  if (attachments instanceof Map) return Object.fromEntries(attachments);
  if (typeof attachments === "object") return { ...attachments };
  return {};
};

/* ملفات multer الخاصة ببحث → { فئة: رابط } */
const attachmentsFromFiles = (entryFiles) => {
  const attachments = {};
  if (entryFiles) {
    for (const [category, file] of entryFiles) {
      attachments[category] = fileToUrl(file);
    }
  }
  return attachments;
};

/* تنضيف بحث جاي من الفرونت من الحقول اللي السيرفر بس يتحكم فيها */
const sanitizeEntry = (entry) => omit(entry, SERVER_MANAGED_ENTRY_FIELDS);

/* ================================================================== */
/* 7) فحص بيانات الأبحاث                                                */
/* ================================================================== */

/* الحقول النصية الأساسية + نطاق الصفحات + المؤلفين + معامل التأثير */
const checkBasicFields = (entry, ctx) => {
  const { idx, requireAt, errors, errorsByField } = ctx;

  for (const [field, label, feminine] of REQUIRED_TEXT_FIELDS) {
    requireAt(entryPath(idx, field), label, hasText(entry[field]), feminine);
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
};

/* تصنيف WOS / Scopus: لو مفعّل لازم الربع يتحدد */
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

/* بيانات الدفع (الإيصال والمبلغ...). مطلوبة فقط لو المتقدم هو اللي دفع */
const checkPayment = (financial, ctx) => {
  const { idx, requireAt } = ctx;
  const payment = financial.payment || {};
  const payPath = (field) =>
    entryPath(idx, "financialDetails", "payment", field);

  requireAt(
    payPath("valueNumber"),
    "قيمة الدفع",
    payment.valueNumber != null && Number(payment.valueNumber) >= 0,
    true,
  );
  requireAt(
    payPath("valueWords"),
    "قيمة الدفع بالحروف",
    hasText(payment.valueWords),
    true,
  );
  requireAt(payPath("currency"), "العملة", Boolean(payment.currency), true);
  requireAt(payPath("method"), "طريقة الدفع", Boolean(payment.method), true);
  requireAt(payPath("date"), "تاريخ الدفع", Boolean(payment.date));
  requireAt(payPath("name"), "اسم المستلم", hasText(payment.name));
  requireAt(
    payPath("receiptNumber"),
    "رقم الإيصال",
    hasText(payment.receiptNumber),
  );
};

/*
 * الشق المالي:
 *  - لازم يتحدد مين دفع الرسوم
 *  - لو المتقدم دفع: الفاتورة وتأكيدها + بيانات الدفع
 *  - لو غيره دفع: ملف الإقرار بس (ومفيش بيانات دفع)
 */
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

/*
 * الفحص الصارم قبل التقديم (draft → pending).
 * بيرجّع { errors, errorsByField } وكل نقص بيتجمّع في رسالة لكل بحث.
 */
const validatePendingApplicationData = (entries) => {
  if (!entries || entries.length === 0) {
    return { errors: ["يجب إضافة بحث واحد على الأقل"], errorsByField: {} };
  }

  const errors = [];
  const errorsByField = {};

  entries.forEach((entry, idx) => {
    const missing = [];

    // بيسجّل النقص (مرة واحدة لكل مسار) لو الشرط مش متحقق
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
      errors.push(
        `البحث رقم ${idx + 1}: الحقول التالية ناقصة — ${missing.join("، ")}`,
      );
    }
  });

  return { errors, errorsByField };
};

/* بيتأكد إن كل المؤلفين المذكورين تابعين لقائمة مؤلفين صاحب الطلب نفسه */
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

/* ================================================================== */
/* 8) تجهيز الرد للفرونت                                                */
/* ================================================================== */

/* مستندات المرفقات لمجموعة طلبات (query واحدة) */
const getAttachmentDocs = (applicationIds) =>
  Attachment.find({ applicationId: { $in: applicationIds } }).lean();

/* قائمة المرفقات بالشكل اللي الفرونت عايزه (مع ترتيب البحث بتاعها) */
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

/* تحويل طلب واحد لـ JSON كامل: populate + مرفقات + الحالات الفعلية */
const toApiApplication = async (application, attachmentDocs) => {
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
  return data;
};

/* نفس اللي فوق لقائمة طلبات، بـ query واحدة للمرفقات بدل واحدة لكل طلب */
const toApiApplications = async (applications) => {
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
      toApiApplication(app, docsByApplication.get(String(app._id)) || []),
    ),
  );
};

/* بيرد بالطلب. لو التجهيز فشل بعد نجاح العملية يرجّع نسخة بسيطة بدل 500 */
const sendApplication = async (
  res,
  application,
  { statusCode = 200, message } = {},
) => {
  let data;
  try {
    data = await toApiApplication(application);
  } catch (err) {
    console.error("فشل تجهيز الاستجابة:", err.message);
    data = application.toObject({ flattenMaps: true });
  }
  return ok(res, data, statusCode, message ? { message } : {});
};

/* ================================================================== */
/* 9) الملفات على الـ disk                                              */
/* ================================================================== */

/* مسح مجموعة ملفات من الـ disk (لو واحد فشل الباقي يكمّل) */
const unlinkFiles = async (urls) => {
  await Promise.allSettled(urls.map((url) => safeUnlinkByUrl(url)));
};

/* مسح الملفات اللي اترفعت ومحدش استخدمها في أي مرفق نهائي */
const discardUnusedUploads = async (uploadedFiles, attachmentMaps) => {
  try {
    const used = new Set(attachmentMaps.flatMap((a) => Object.values(a)));
    const unused = uploadedFiles.filter((f) => !used.has(fileToUrl(f)));
    if (unused.length > 0) await deleteMulterFiles(unused);
  } catch (err) {
    console.error("فشل حذف الملفات غير المستخدمة:", err.message);
  }
};

/* مستندات Attachment الجديدة، كل ملف مربوط ببحثه المحفوظ */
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

/* ================================================================== */
/* 10) الإشعارات                                                        */
/* ================================================================== */

/* بينفذ الإشعار ولو فشل بيسجّل بس، عشان العملية الأساسية متبوظش */
const safeNotify = async (label, fn) => {
  try {
    await fn();
  } catch (err) {
    console.error(`${label}: فشل إرسال الإشعارات`, err.message);
  }
};

/* اسم المتقدم (أو "مستخدم" لو مش لاقيه) */
const getApplicantName = async (applicantId) => {
  const applicant = await User.findById(applicantId).select("fullName");
  return applicant?.fullName || "مستخدم";
};

/* نفس الإشعار لكل الأدمنية النشطين (إشعارات الداتابيز والـFCM في دفعة واحدة) */
const notifyAdmins = async (payload) => {
  const admins = await User.find({ role: "admin", isActive: true })
    .select("_id")
    .lean();
  await sendNotificationToUsers({
    ...payload,
    userIds: admins.map((admin) => admin._id),
  });
};

/* إشعار الأدمن بطلب جديد */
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

/* إشعار الأدمن بإضافة أبحاث على طلب مقدَّم قبل كده */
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

/* إشعار المتقدم بتغيير حالة طلبه */
const notifyApplicantOfStatusChange = async (application, award, newStatus) => {
  const reasonSuffix = application.statusReason
    ? ` — السبب: ${application.statusReason}`
    : "";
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

/* إشعار المتقدم بتغيير حالة بحث (أو نتيجة تظلم) */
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

/* ================================================================== */
/* 11) أدوات التعديل (النسخة الاحتياطية وخطة الأبحاث والمرفقات)          */
/* ================================================================== */

/*
 * بياخد نسخة احتياطية من الطلب والمرفقات قبل التعديل،
 * ويرجّع دالة لو اتنادت بترجّع كل حاجة زي ما كانت (Undo يدوي).
 */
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

/*
 * بيقارن الأبحاث الجديدة بالقديمة ويطلّع خطة:
 *  - بحث معاه _id موجود: يتربط بنظيره القديم
 *  - بحث من غير _id: يتربط بالقديم اللي في نفس الترتيب
 *  - بحث ملوش نظير: جديد (isNew)
 *  - بحث قديم ملوش نظير: محذوف (removedEntries)
 *  - المرفقات: "remove" بتشيل، والملف الجديد بيضيف أو يستبدل
 *  - filesToDelete: الملفات اللي لازم تتمسح من الـ disk
 */
const prepareEntries = (application, incomingEntries, filesByEntry) => {
  const oldEntries = application.internationalResearchEvaluation;
  const oldById = new Map(oldEntries.map((e) => [String(e._id), e]));
  const claimedIds = new Set();

  // المطابقة الصريحة بالـ _id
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

    // المطابقة الموضعية للأبحاث اللي من غير _id
    if (!oldEntry && !entry._id) {
      const positional = oldEntries[idx];
      if (positional && !claimedIds.has(String(positional._id))) {
        oldEntry = positional;
        claimedIds.add(String(positional._id));
      }
    }

    // المرفقات: نبدأ من القديمة، نشيل "remove"، ونضيف الملفات المرفوعة
    const oldAttachments = oldEntry
      ? getAttachmentsObj(oldEntry.attachments)
      : {};
    const finalAttachments = { ...oldAttachments };

    for (const [category, value] of Object.entries(entry.attachments || {})) {
      if (value === "remove") delete finalAttachments[category];
    }

    const entryFiles = filesByEntry.get(idx);
    Object.assign(finalAttachments, attachmentsFromFiles(entryFiles));

    // دمج بيانات القديم مع الجديد (الحالة والمرفقات بنتحكم فيهم إحنا)
    const base = oldEntry
      ? omit(oldEntry.toObject(), ["attachments", "status"])
      : {};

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

  const removedEntries = oldEntries.filter(
    (e) => !claimedIds.has(String(e._id)),
  );

  // ملفات الأبحاث المحذوفة + الملفات اللي اتغيّرت أو اتشالت في الباقي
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

/* عنصر الخطة → object جاهز يتحط في الـ document */
const toEntryPayload = (entry) => ({
  ...entry.doc,
  ...(entry._id ? { _id: entry._id } : {}),
  status: entry.status,
  attachments: entry.finalAttachments,
});

/* بيظبّط جدول Attachment عشان يطابق الحالة الجديدة بعد الحفظ */
const syncAttachmentDocs = async (application, plan, uploadedBy) => {
  const { entries, removedEntries } = plan;

  // نجمع كل عمليات الإضافة/الاستبدال في bulkWrite واحدة بدل استعلام لكل ملف
  const upserts = [];
  const staleDeletes = [];

  for (let idx = 0; idx < entries.length; idx++) {
    const savedEntry = application.internationalResearchEvaluation[idx];
    const { entryFiles } = entries[idx];

    // الملفات الجديدة: إضافة أو استبدال على (طلب + بحث + فئة)
    if (entryFiles) {
      for (const [category, file] of entryFiles) {
        upserts.push({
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

    // مسح أي مرفق فئته مبقتش موجودة في المرفقات النهائية
    staleDeletes.push({
      applicationId: application._id,
      journalEntryId: savedEntry._id,
      category: {
        $nin: Object.keys(getAttachmentsObj(savedEntry.attachments)),
      },
    });
  }

  if (upserts.length > 0) await Attachment.bulkWrite(upserts);
  if (staleDeletes.length > 0) {
    await Promise.all(staleDeletes.map((filter) => Attachment.deleteMany(filter)));
  }

  // مسح كل مرفقات الأبحاث المحذوفة
  if (removedEntries.length > 0) {
    await Attachment.deleteMany({
      applicationId: application._id,
      journalEntryId: { $in: removedEntries.map((e) => e._id) },
    });
  }
};

/* ================================================================== */
/* 12) إنشاء وتعديل وحذف الطلب                                          */
/* ================================================================== */

/*
 * إنشاء طلب (مسودة أو تقديم مباشر).
 * المتقدم يقدر يقدّم أكتر من طلب على نفس الجائزة.
 */
const createApplication = async (req, res, next) => {
  const uploadedFiles = getRequestFiles(req);
  const abort = async (statusCode, message, extra) => {
    await deleteMulterFiles(uploadedFiles);
    return fail(res, statusCode, message, extra);
  };

  try {
    const { awardId, internationalResearchEvaluation } = req.body;
    const status = req.body.status || STATUS.DRAFT;
    const applicantId = getRequesterId(req);

    if (!isValidId(awardId)) return abort(400, MSG.INVALID_ID);
    if (![STATUS.DRAFT, STATUS.PENDING].includes(status)) {
      return abort(400, MSG.INVALID_STATUS);
    }

    // الجائزة لازم تكون موجودة ومفتوحة للتقديم
    const award = await Award.findById(awardId);
    if (!award) return abort(404, MSG.AWARD_NOT_FOUND);
    if (award.status !== AWARD_OPEN_STATUS) {
      return abort(400, MSG.AWARD_NOT_OPEN);
    }

    // تجهيز الأبحاث: تنضيف + ربط الملفات المرفوعة
    const filesByEntry = groupFilesByEntryIndex(uploadedFiles);
    const entries = (
      Array.isArray(internationalResearchEvaluation)
        ? internationalResearchEvaluation
        : []
    ).map((entry, idx) => ({
      ...sanitizeEntry(entry),
      attachments: attachmentsFromFiles(filesByEntry.get(idx)),
    }));

    // الفحص الصارم لو تقديم مباشر
    if (status === STATUS.PENDING) {
      const { errors, errorsByField } = validatePendingApplicationData(entries);
      if (errors.length > 0) {
        return abort(400, MSG.INCOMPLETE_PENDING, { errors, errorsByField });
      }
    }

    // المؤلفين لازم يكونوا تابعين للمتقدم (مسودة أو تقديم)
    const authorsCheck = await validateAuthorsBelongTo(entries, applicantId);
    if (authorsCheck.errors.length > 0) {
      return abort(400, MSG.INCOMPLETE_PENDING, {
        errors: authorsCheck.errors,
        errorsByField: authorsCheck.errorsByField,
      });
    }

    // حفظ الطلب (الرقم المرجعي وسجل الحالة بس لو تقديم)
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

    // حفظ مستندات المرفقات (ولو فشلت نمسح الطلب كأنه محصلش)
    const attachmentDocs = buildAttachmentDocs(
      application,
      filesByEntry,
      applicantId,
    );
    if (attachmentDocs.length > 0) {
      try {
        await Attachment.insertMany(attachmentDocs);
      } catch (attErr) {
        await Application.deleteOne({ _id: application._id }).catch((e) =>
          console.error("createApplication: فشل التراجع عن الطلب", e.message),
        );
        throw attErr;
      }
    }

    // الرقم المرجعي بيتولّد بس بعد ما كل حاجة تنجح، وبيتحدّث في مكانه جوه المستند
    if (isPending) {
      try {
        application.referenceCode = await getNextReferenceCode();
        await application.save();
      } catch (refErr) {
        await Application.deleteOne({ _id: application._id }).catch((e) =>
          console.error("createApplication: فشل التراجع عن الطلب", e.message),
        );
        throw refErr;
      }
    }

    await discardUnusedUploads(
      uploadedFiles,
      entries.map((e) => e.attachments),
    );

    if (isPending) {
      await safeNotify("createApplication", () =>
        notifyAdminsOfNewApplication(application, award),
      );
    }

    return sendApplication(res, application, { statusCode: 201 });
  } catch (err) {
    await deleteMulterFiles(uploadedFiles);
    return handleError(err, res, next);
  }
};

/*
 * تعديل طلب. بيتنفذ على req._existingApplication (جاي من middleware قبله).
 * القواعد:
 *  - المالك يعدّل بس وهو مسودة / معلّق / تعديل بعد التظلم
 *  - الأدمن والمحكّم المعيّن يعدّلوا في أي حالة
 *  - الحالة تتغير من هنا في حالتين: تقديم المسودة، وإعادة إرسال تعديلات
 *    التظلم (من "قيد تعديل بعد التظلم" إلى "قيد تظلم")
 *  - أثناء وجود تظلم مفتوح الحالة ثابتة والحذف ممنوع
 */
const updateApplication = async (req, res, next) => {
  const uploadedFiles = getRequestFiles(req);
  const abort = async (statusCode, message, extra) => {
    await deleteMulterFiles(uploadedFiles);
    return fail(res, statusCode, message, extra);
  };
  const application = req._existingApplication;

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

    // أثناء وجود تظلم مفتوح الحالة بتفضل ثابتة مهما بعت الفرونت
    const inGrievance = Boolean(application.grievanceAt);
    const requestedStatus = inGrievance ? undefined : incomingStatus;

    // إنهاء "تعديل بعد الاعتراض" صراحةً: المالك يبعت status = "grievance" على نفس الـendpoint
    // فيرجع الطلب لحالة "قيد تظلم" عشان الإدارة تراجعه من جديد بعد التعديل.
    // الحفظ العادي (من غير الحالة دي) بيسيب الطلب في grievance_editing عشان يكمّل تعديله.
    const finishingGrievanceEditing =
      previousStatus === STATUS.GRIEVANCE_EDITING &&
      isOwner &&
      incomingStatus === STATUS.GRIEVANCE;

    // الإدارة والمحكّم المعيّن يعدّلوا في أي حالة، المالك بس هو المقيّد
    const canEditAnyStatus = privileged || isReviewer;
    const isSubmission =
      previousStatus === STATUS.DRAFT && requestedStatus === STATUS.PENDING;

    // --- فحوصات الصلاحية ---
    if (!isOwner && !privileged && !isReviewer) {
      return abort(403, MSG.FORBIDDEN_EDIT);
    }

    // المحكّم مالوش دعوة بالمسودة ولا بتقديم الطلب
    const reviewerOnly = isReviewer && !isOwner && !privileged;
    if (reviewerOnly && (previousStatus === STATUS.DRAFT || isSubmission)) {
      return abort(403, MSG.FORBIDDEN_EDIT);
    }

    if (
      !canEditAnyStatus &&
      !isEditableStatus(previousStatus) &&
      !application.grievanceAt
    ) {
      return abort(403, MSG.CANNOT_EDIT_AFTER_REVIEW);
    }

    // --- فحوصات الحالة ---
    if (requestedStatus === STATUS.DRAFT && previousStatus !== STATUS.DRAFT) {
      return abort(400, MSG.CANNOT_REVERT_DRAFT);
    }
    if (
      requestedStatus &&
      requestedStatus !== previousStatus &&
      !isSubmission &&
      !finishingGrievanceEditing
    ) {
      return abort(400, MSG.CANNOT_CHANGE_STATUS_HERE);
    }

    // التقديم يتطلب إن الجائزة مفتوحة (وبنحتفظ بالجائزة للإشعار بعد كده)
    let award = null;
    if (isSubmission) {
      award = await getAwardInfo(application.awardId);
      if (!award) return abort(404, MSG.AWARD_NOT_FOUND);
      if (award.status !== AWARD_OPEN_STATUS) {
        return abort(400, MSG.AWARD_NOT_OPEN);
      }
    }

    // --- خطة الأبحاث ---
    const filesByEntry = groupFilesByEntryIndex(uploadedFiles);
    const hasEntries = Array.isArray(incomingEntries);
    const restore = hasEntries ? await createRestorer(application) : null;
    const plan = hasEntries
      ? prepareEntries(application, incomingEntries, filesByEntry)
      : null;

    // الحذف ممنوع للجميع أثناء التظلم
    if (inGrievance && plan && plan.removedEntries.length > 0) {
      return abort(403, MSG.CANNOT_DELETE_DURING_GRIEVANCE);
    }

    // غير الإداريين ميحذفوش بحث اتبتّ فيه
    if (
      plan &&
      !canEditAnyStatus &&
      plan.removedEntries.some(
        (e) => getEffectiveStatus(e) !== ENTRY_STATUS.PENDING,
      )
    ) {
      return abort(400, MSG.CANNOT_DELETE_DECIDED_ENTRY);
    }

    // --- تطبيق التعديلات على الـ document (لسه في الذاكرة) ---
    if (plan) {
      application.internationalResearchEvaluation =
        plan.entries.map(toEntryPayload);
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
      return abort(400, MSG.INCOMPLETE_PENDING, {
        errors: authorsCheck.errors,
        errorsByField: authorsCheck.errorsByField,
      });
    }

    // الفحص الصارم بيتطبق في التقديم، وأثناء التظلم، وأثناء تعديل الطلب بعد التظلم
    if (
      application.status === STATUS.PENDING ||
      inGrievance ||
      application.status === STATUS.GRIEVANCE_EDITING
    ) {
      const { errors, errorsByField } = validatePendingApplicationData(
        application.internationalResearchEvaluation,
      );
      if (errors.length > 0) {
        return abort(400, MSG.INCOMPLETE_PENDING, { errors, errorsByField });
      }

      if (application.status === STATUS.PENDING && !application.referenceCode) {
        application.referenceCode = await getNextReferenceCode();
      }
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

    await unlinkFiles(plan?.filesToDelete || []);
    await discardUnusedUploads(
      uploadedFiles,
      plan ? plan.entries.map((e) => e.finalAttachments) : [],
    );

    /*
     * إنهاء "السماح بالتعديل بعد التظلم": الطلب يرجع لحالة "قيد تظلم" عشان
     * الإدارة تراجعه بعد التعديل — وبيانات التظلملو بتفضل محفوظة
     * لأن التظلملو لسه مفتوح لحد ما الإدارة تغيّر الحالة.
     */
    if (finishingGrievanceEditing) {
      application.status = STATUS.GRIEVANCE;
      application.statusHistory.push({
        from: STATUS.GRIEVANCE_EDITING,
        to: STATUS.GRIEVANCE,
        changedAt: new Date(),
        changedBy: requesterId,
      });
      await application.save();
    }

    // --- إشعار الأدمن (لو المالك قدّم أو أضاف أبحاث بعد التقديم) ---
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

    return sendApplication(res, application);
  } catch (err) {
    await deleteMulterFiles(uploadedFiles);
    return handleError(err, res, next);
  }
};

/*
 * حذف طلب كامل (مع مرفقاته وملفاته).
 * الأدمن يحذف أي طلب، والمالك يحذف مسودته بس، والحذف ممنوع أثناء التظلم.
 */
const deleteApplication = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    if (application.grievanceAt) {
      return fail(res, 403, MSG.CANNOT_DELETE_APPLICATION_DURING_GRIEVANCE);
    }

    const isOwner = isOwnerOf(application, getRequesterId(req));
    const canDelete =
      isPrivileged(req.user.role) ||
      (isOwner && application.status === STATUS.DRAFT);

    if (!canDelete) {
      return fail(
        res,
        403,
        isOwner ? MSG.FORBIDDEN_DELETE_SUBMITTED : MSG.FORBIDDEN_DELETE,
      );
    }

    // تجميع كل الملفات المرتبطة قبل الحذف
    const attachments = await Attachment.find({
      applicationId: application._id,
    }).lean();

    const urlsToDelete = new Set(
      [
        ...attachments.map((att) => att.url),
        ...application.internationalResearchEvaluation.flatMap((entry) =>
          Object.values(getAttachmentsObj(entry.attachments)),
        ),
      ].filter(Boolean),
    );

    await application.deleteOne();

    try {
      await Attachment.deleteMany({ applicationId: application._id });
    } catch (cleanupErr) {
      console.error(
        "deleteApplication: فشل تنظيف المرفقات",
        cleanupErr.message,
      );
    }
    await unlinkFiles([...urlsToDelete]);

    return res.json({
      success: true,
      message: "تم حذف الطلب وكل الملفات المرتبطة به",
    });
  } catch (err) {
    return handleError(err, res, next);
  }
};

/*
 * حذف بحث واحد من الطلب (باراميتر journal_id وهو فعلياً _id البحث).
 * ممنوع أثناء التظلم، وغير الإداريين ميحذفوش بحث اتبتّ فيه،
 * ومينفعش يتحذف آخر بحث في طلب مقدَّم.
 */
const deleteJournalEntry = async (req, res, next) => {
  try {
    if (!isValidId(req.params.journal_id)) {
      return fail(res, 400, MSG.INVALID_ID);
    }
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    const privileged = isPrivileged(req.user.role);
    const isOwner = isOwnerOf(application, getRequesterId(req));
    if (!isOwner && !privileged) {
      return fail(res, 403, MSG.FORBIDDEN_DELETE_ENTRY);
    }

    if (application.grievanceAt) {
      return fail(res, 403, MSG.CANNOT_DELETE_DURING_GRIEVANCE);
    }

    const entry = application.internationalResearchEvaluation.id(
      req.params.journal_id,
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

    try {
      await Attachment.deleteMany({
        applicationId: application._id,
        journalEntryId: entryId,
      });
    } catch (cleanupErr) {
      console.error(
        "deleteJournalEntry: فشل تنظيف المرفقات",
        cleanupErr.message,
      );
    }
    await unlinkFiles(urlsToDelete);

    return sendApplication(res, application, {
      message: "تم حذف البحث بنجاح",
    });
  } catch (err) {
    return handleError(err, res, next);
  }
};

/* ================================================================== */
/* 13) عرض الطلبات                                                      */
/* ================================================================== */

/* عرض طلب واحد بتفاصيله (لو عندك صلاحية) */
const getApplication = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return fail(res, 400, MSG.INVALID_ID);

    const application = await Application.findById(req.params.id)
      .populate("awardId")
      .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS))
      .populate(judgePopulate(JUDGE_PROFILE_FIELDS))
      .populate(researchAuthorsPopulate());

    if (!application) return fail(res, 404, MSG.APPLICATION_NOT_FOUND);
    if (!canViewApplication(application, req.user)) {
      return fail(res, 403, MSG.FORBIDDEN_VIEW);
    }

    return ok(res, await toApiApplication(application));
  } catch (err) {
    return handleError(err, res, next);
  }
};

/* كل الطلبات ماعدا المسودات (للإدارة، والصلاحية على مستوى الـ route) */
const getAllApplications = async (req, res, next) => {
  try {
    const applications = await Application.find({
      status: { $ne: STATUS.DRAFT },
    })
      .populate("awardId")
      .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS))
      .populate(judgePopulate(JUDGE_PROFILE_FIELDS))
      .populate(researchAuthorsPopulate())
      .sort({ createdAt: -1 });

    return ok(res, await toApiApplications(applications));
  } catch (err) {
    return next(err);
  }
};

/* الطلبات المعيّن عليها المحكّم الحالي (من غير المسودات) */
const getJudgeApplications = async (req, res, next) => {
  try {
    const applications = await Application.find({
      judgmentIds: getRequesterId(req),
      status: { $ne: STATUS.DRAFT },
    })
      .populate("awardId")
      .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS))
      .populate(researchAuthorsPopulate())
      .sort({ createdAt: -1 });

    return ok(res, await toApiApplications(applications));
  } catch (err) {
    return next(err);
  }
};

/* طلبات مستخدم: صاحب الحساب يشوف كل حاجة، والإدارة تشوف من غير المسودات */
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
      .populate(researchAuthorsPopulate())
      .sort({ createdAt: -1 });

    return ok(res, await toApiApplications(applications));
  } catch (err) {
    return next(err);
  }
};

/* ================================================================== */
/* 14) المراجعة: المحكّمين وحالات الأبحاث والطلب                         */
/* ================================================================== */

/* تعيين المحكّمين (القائمة الجديدة بتحل محل القديمة، وممكن تبقى فاضية) */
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

    // لازم كلهم محكّمين نشطين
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

    // الإشعار للمعيّنين الجدد بس
    if (newlyAssigned.length > 0) {
      await safeNotify("assignJudgers", async () => {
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
  } catch (err) {
    return handleError(err, res, next);
  }
};

/*
 * تغيير حالة بحث (مقبول / مرفوض / معلّق).
 * لو الطلب في تظلم، أو البحث اتقيّم قبل كده بعد تظلم:
 * النتيجة بتتكتب في statusAfterGrievance والقرار الأصلي يفضل محفوظ.
 */
const updateJournalEntryStatus = async (req, res, next) => {
  try {
    if (!isValidId(req.params.journal_id)) {
      return fail(res, 400, MSG.INVALID_ID);
    }
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    if (
      req.user.role === "judge" &&
      !isAssignedJudge(application, getRequesterId(req))
    ) {
      return fail(res, 403, MSG.NOT_ASSIGNED_JUDGE);
    }
    if (application.status === STATUS.DRAFT) {
      return fail(res, 400, MSG.CANNOT_CHANGE_ENTRY_ON_DRAFT);
    }

    const entry = application.internationalResearchEvaluation.id(
      req.params.journal_id,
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
      Boolean(application.grievanceAt) ||
      hasText(entry.statusAfterGrievance);

    // الموديل بيقبل مقبول/مرفوض بس في statusAfterGrievance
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

    if (previousStatus !== newStatus) {
      await safeNotify("updateJournalEntryStatus", async () => {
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
  } catch (err) {
    return handleError(err, res, next);
  }
};

/*
 * تغيير حالة الطلب كله.
 * مفيش قيود انتقال: أي حالة لأي حالة، ماعدا إن الرجوع لـ draft ممنوع.
 * الدخول في تظلم وقفله بيعدّلوا بيانات التظلم على مستوى الطلب فقط.
 */
const updateApplicationStatus = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    if (
      req.user.role === "judge" &&
      !isAssignedJudge(application, getRequesterId(req))
    ) {
      return fail(res, 403, MSG.NOT_ASSIGNED_JUDGE);
    }

    const { status: newStatus, reason } = req.body;
    const previousStatus = application.status;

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
      return fail(
        res,
        400,
        `الطلب بالفعل في حالة "${statusLabel(newStatus)}"`,
      );
    }

    // جلب الجائزة مرة واحدة: الحالة للفحص اللي جاي، والبيانات للـإشعار بعد كده
    const award = await Award.findById(application.awardId).select(
      "status title category type",
    );

    // "السماح بالتعديل بعد التظلم" لازم يكون فيه تظلم مفتوح وفترة تظلم الجائزة لسه شغالة
    if (newStatus === STATUS.GRIEVANCE_EDITING) {
      if (!application.grievanceAt) {
        return fail(res, 400, MSG.GRIEVANCE_EDITING_NO_GRIEVANCE);
      }
      if (award && award.status !== AWARD_GRIEVANCE_STATUS) {
        return fail(res, 400, MSG.GRIEVANCE_EDITING_AWARD_CLOSED);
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
      // دخول التظلم من الإدارة: نعبّي بيانات التظلم
      application.statusBeforeGrievance = previousStatus;
      application.grievanceReason = cleanReason || MSG.GRIEVANCE_SET_BY_STAFF;
      application.grievanceAt = new Date();
    } else if (newStatus === STATUS.GRIEVANCE_EDITING) {
      // السماح بالتعديل بعد التظلم: التظلملو يفضل مفتوح (grievanceAt / grievanceReason
      // وstatusBeforeGrievance بيفضلوا زي ما هم) — وstatusBeforeGrievance بنسجّل فيه
      // الحالة اللى كان عليها الطلب قبل دخول التظلم، للتوضيح بس (مش هدف للإرجاع).
      if (!hasText(application.statusBeforeGrievance)) {
        application.statusBeforeGrievance = previousStatus;
      }
    } else if (application.grievanceAt) {
      // خروج من التظلم نهائيًا: نمسح بيانات الطلب بس، ونتايج الأبحاث بتفضل محفوظة
      application.statusBeforeGrievance = null;
      application.grievanceReason = null;
      application.grievanceAt = null;
    }

    await application.save();

    await safeNotify("updateApplicationStatus", async () => {
      await notifyApplicantOfStatusChange(application, award, newStatus);
    });

    return sendApplication(res, application);
  } catch (err) {
    return handleError(err, res, next);
  }
};

/* ================================================================== */
/* 15) التظلم (Grievance)                                             */
/* ================================================================== */

/* إشعار المحكّمين المعيّنين وكل الإدارة بوجود تظلم جديد */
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
        category: award?.category,
        type: award?.type,
        awardId: application.awardId,
        link: `admin/applications/${application._id}?mode=view`,
      }),
    ),
  );
};

/* تحويل كائن خطأ { status, message } لوسائط دالة fail */
const toFailArgs = (error) => [error.status, error.message];

/* هل المستخدم يقدر يقدّم تظلم على الطلب ده؟ (بيرجّع خطأ أو null) */
const grievanceAccessError = (req, application) => {
  if (
    !isOwnerOf(application, getRequesterId(req)) &&
    !isPrivileged(req.user.role)
  ) {
    return { status: 403, message: MSG.NOT_APPLICATION_OWNER };
  }
  if (application.grievanceAt) {
    return { status: 409, message: MSG.GRIEVANCE_ALREADY_SUBMITTED };
  }
  if (application.status === STATUS.DRAFT) {
    return { status: 403, message: MSG.GRIEVANCE_ON_DRAFT };
  }
  return null;
};

/* هل الجائزة موجودة وفي فترة التظلم؟ (بيرجّع خطأ أو null) */
const grievanceAwardError = (award) => {
  if (!award) return { status: 404, message: MSG.AWARD_NOT_FOUND };
  if (award.status !== AWARD_GRIEVANCE_STATUS) {
    return { status: 400, message: MSG.GRIEVANCE_PERIOD_NOT_OPEN };
  }
  return null;
};

/*
 * بيسجّل التظلم في الذاكرة (من غير حفظ).
 * ⚠️ الحالة بتفضل زي ما هي — تقديم التظلم مبيحوّلش الطلب لـ "قيد تظلم".
 */
const enterGrievanceState = (application, reason) => {
  application.grievanceReason = reason;
  application.grievanceAt = new Date();
};

/* حفظ التظلم وإرسال الإشعارات والرد */
const completeGrievance = async (res, application, award, reason) => {
  await application.save();

  const applicantName = await getApplicantName(application.applicantId);
  await safeNotify("submitGrievance", () =>
    notifyGrievanceRecipients(application, award, applicantName, reason),
  );

  return sendApplication(res, application, {
    message: "تم إرسال تظلمك بنجاح",
  });
};

/*
 * تقديم تظلم. الشروط بالترتيب:
 * صلاحية → الجائزة في فترة التظلم → وجود بحث مرفوض → حفظ وإشعار.
 */
const submitGrievance = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return fail(res, 400, MSG.INVALID_ID);

    const application = await Application.findById(req.params.id);
    if (!application) return fail(res, 404, MSG.APPLICATION_NOT_FOUND);

    const accessError = grievanceAccessError(req, application);
    if (accessError) return fail(res, ...toFailArgs(accessError));

    const award = await Award.findById(application.awardId).select(
      "title category type status",
    );
    const awardError = grievanceAwardError(award);
    if (awardError) return fail(res, ...toFailArgs(awardError));

    if (!hasAnyRejectedEntry(application.internationalResearchEvaluation)) {
      return fail(res, 400, MSG.GRIEVANCE_REQUIRES_REJECTED_ENTRY);
    }

    const reason = String(req.body.reason).trim();
    enterGrievanceState(application, reason);

    return completeGrievance(res, application, award, reason);
  } catch (err) {
    return handleError(err, res, next);
  }
};

/*
 * قائمة الطلبات في حالة تظلم، حسب الدور:
 * المتقدم طلباته، المحكّم المعيّن عليه، والإدارة الكل.
 * المتقدم مبيشوفش مين غيّر الحالة.
 */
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
      return fail(res, 403, MSG.FORBIDDEN_VIEW);
    }

    const applications = await Application.find(filter)
      .populate("awardId")
      .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS))
      .populate(judgePopulate(JUDGE_PROFILE_FIELDS))
      .populate(researchAuthorsPopulate())
      .sort({ grievanceAt: -1, createdAt: -1 });

    const list = await toApiApplications(applications);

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

/* ================================================================== */
/* التصدير                                                              */
/* ================================================================== */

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