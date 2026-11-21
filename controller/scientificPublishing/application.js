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
  labelForField,
  renameUploadedFile,
  renameApplicationFiles,
  RESEARCH_CATEGORY_LABELS,
} = require("../../utils/applicationFileNaming");
const {
  applicantPopulate,
  judgePopulate,
  researchAuthorsPopulate,
  RESEARCH_AUTHORS_PATH,
  APPLICANT_PROFILE_FIELDS,
  JUDGE_PROFILE_FIELDS,
  withApplicantFirst,
  stripApplicantAuthors,
  dropApplicantFromAuthors,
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
  SCIENTIFIC_REQUIRED_TEXT_FIELDS,
  HINTS: FORM_HINTS,
  VALIDATION_MODES,
  judgesCountMessage,
  fieldRule,
  fieldLabel,
  fieldHint,
  GLOBAL_ERRORS,
} = require("../../config/formRules");

// ───────── 1) الثوابت والرسائل ─────────

const PRIVILEGED_ROLES = ["admin", "supervisor"];

/** حقول البحث التي يتحكم بها السيرفر وحده؛ تُحذف إن وصلت من الفرونت. */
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

/** الحقول النصية المطلوبة عند التقديم (المصدر: config/formRules.js). */
const REQUIRED_TEXT_FIELDS = SCIENTIFIC_REQUIRED_TEXT_FIELDS.map(([field]) => field);

/** الحقول التي يحتاجها الرد من مستند المرفق (لتقليل حجم القراءة). */
const ATTACHMENT_RESPONSE_FIELDS = "applicationId journalEntryId category url fileName mimeType";

// ───────── 2) دوال مساعدة عامة ─────────

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);
const getRequesterId = (req) => String(req.user._id || req.user.id);
const isPrivileged = (role) => PRIVILEGED_ROLES.includes(role);

const isOwnerOf = (application, userId) =>
  String(application.applicantId?._id || application.applicantId) === userId;

const isAssignedJudge = (application, userId) =>
  (application.judgmentIds || []).some((judge) => String(judge?._id || judge) === userId);

// صاحبه دائمًا | المسودة له فقط | الإدارة أي طلب غير مسودة | المحكّم المعيّن عليه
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

/** ينفّذ المهمة في الخلفية: الرد لا ينتظرها، والفشل يُسجَّل فقط. */
const runInBackground = (label, fn) => {
  Promise.resolve()
    .then(fn)
    .catch((err) => logError(label, err));
};

const notifyInBackground = (label, fn) => runInBackground(`${label} (فشل إرسال الإشعارات)`, fn);

// ───────── 3) الردود ومعالجة الأخطاء ─────────



/** دالة إنهاء الطلب مبكرًا: تحذف الملفات المرفوعة ثم ترد بالخطأ. */
/** يجلب الطلب، وإن تعذّر يرد بالخطأ بنفسه ويرجّع null. */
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

/**
 * بعد حصول الطلب على رقمه المرجعي تُعاد تسمية ملفاته على الـdisk بالاسم العربي
 * المقروء، وتُحدَّث الروابط في قاعدة البيانات. لا يحفظ الطلب (الحفظ على المستدعي).
 * @returns {Promise<boolean>} هل تغيّرت الروابط فعلًا
 */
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
    // فشل إعادة التسمية لا يوقف حفظ الطلب
    logError("renameApplicationFiles", err);
    return false;
  }
};

// ───────── 6) المرفقات (تحويلات الشكل) ─────────

/** Map أو object أو فارغ ← object عادي { فئة: رابط }. */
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

// ───────── 7) فحص بيانات الأبحاث ─────────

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

  const hasAuthors = Array.isArray(entry.researchAuthors) && entry.researchAuthors.length > 0;
  requireAt(entryPath(idx, "researchAuthors"), hasAuthors, { kind: "minItems" });
  requireAt(entryPath(idx, "impactFactor"), entry.impactFactor != null);
};

/** تصنيف WOS / Scopus: إن كان مفعّلًا فيجب تحديد الربع. */
const checkClassifications = (entry, ctx) => {
  const { idx, requireAt } = ctx;
  // السلوك القائم: يُفحص التصنيف فقط للأبحاث المعلَّمة isDrafted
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

/** بيانات الدفع مطلوبة فقط إن كان المتقدم هو الدافع. */
const checkPayment = (financial, ctx) => {
  const { idx, requireAt } = ctx;
  const payment = financial.payment || {};

  for (const [field, isValid] of PAYMENT_CHECKS) {
    requireAt(entryPath(idx, "financialDetails", "payment", field), isValid(payment));
  }
};

/**
 * يجب تحديد الجهة التي دفعت:
 *  - المتقدم: فاتورة + تأكيدها + بيانات الدفع
 *  - غيره: ملف الإقرار فقط
 */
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

/**
 * الفحص قبل التقديم؛ كل نقص يُجمَّع كخطأ مستقل لكل حقل.
 * التسمية والرسالة والتلميح تأتي من قواعد الحقل في config/formRules.js.
 *  - mode = "draft"  : الصيغ فقط (بدون الحقول المطلوبة)
 *  - mode = "submit" : كل القواعد
 */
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

/** كل المؤلفين يجب أن يكونوا من قائمة مؤلفي صاحب الطلب نفسه (استعلام واحد). */
const validateAuthorsBelongTo = async (entries, applicantId, applicantUser) => {
  const errors = [];
  const errorsByField = {};
  const toId = (authorId) => String(authorId || "").trim();

  // صف مقدّم الطلب (isApplicant / User id) ليس مؤلفًا محفوظًا؛ يُضاف أولًا وقت القراءة فقط.
  dropApplicantFromAuthors(entries, applicantId, applicantUser);

  const referencedIds = new Set();
  for (const entry of entries) {
    for (const authorId of entry.researchAuthors || []) {
      if (toId(authorId)) referencedIds.add(toId(authorId));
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
        .filter(
          (doc) =>
            String(doc.email || "").toLowerCase() === applicantEmail,
        )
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

  const notOwned = new Set([...referencedIds].filter((id) => !owned.has(id)));
  if (notOwned.size === 0) return { errors, errorsByField };

  const message = "يُرجى اختيار مؤلفين من قائمتك فقط.";
  entries.forEach((entry, idx) => {
    if (!(entry.researchAuthors || []).some((authorId) => notOwned.has(toId(authorId)))) return;

    const field = entryPath(idx, "researchAuthors");
    errorsByField[field] = message;
    errors.push({
      code: "AUTHOR_NOT_OWNED",
      field,
      message,
      hint: "يُرجى إضافة المؤلف إلى قائمتك أولًا ثم اختياره من القائمة.",
    });
  });

  return { errors, errorsByField };
};

// ───────── 8) تجهيز الرد للفرونت ─────────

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

/** يضيف الحالات الفعلية والمرفقات على object عادي. */
const shapeApplication = (data, attachmentDocs) => {
  for (const entry of data.internationalResearchEvaluation || []) {
    entry.attachments = getAttachmentsObj(entry.attachments);
    entry.effectiveStatus = getEffectiveStatus(entry);
    entry.effectiveRejectionReason = getEffectiveRejectionReason(entry);
    // مقدّم الطلب يظهر أول المؤلفين دائمًا، وأي نسخة مرسلة منه تُستبعد.
    withApplicantFirst(entry, data.applicantId);
  }
  data.effectiveStatus = getEffectiveStatus(data);
  data.attachments = buildAttachmentsList(data, attachmentDocs);
  return data;
};

/** populate للمتقدم والمؤلفين دفعة واحدة؛ فشل المؤلفين متسامح، والمتقدم لا. */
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

/** طلب واحد (document) ← JSON كامل. الـ populate والمرفقات يعملان بالتوازي. */
const toApiApplication = async (application, attachmentDocs) => {
  const [docs] = await Promise.all([
    attachmentDocs ?? getAttachmentDocs([application._id]),
    populateRefs(application),
  ]);
  return shapeApplication(application.toObject({ flattenMaps: true }), docs);
};

/** قائمة طلبات (lean أو documents) باستعلام واحد للمرفقات. */
const toApiApplications = async (applications) => {
  if (applications.length === 0) return [];

  const docs = await getAttachmentDocs(applications.map((app) => app._id));
  const docsByApplication = new Map();
  for (const doc of docs) {
    const key = String(doc.applicationId);
    if (!docsByApplication.has(key)) docsByApplication.set(key, []);
    docsByApplication.get(key).push(doc);
  }

  // GET متسامح: السجل الذي يتعذر بناؤه يُتخطى مع تسجيل الخطأ بدل رد 500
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

/** استعلام موحّد للقوائم (lean أسرع كثيرًا من الـdocuments). */
const listApplications = (filter, { withJudges = false, sort = { createdAt: -1 } } = {}) => {
  const query = Application.find(filter)
    .populate("awardId")
    .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS));
  if (withJudges) query.populate(judgePopulate(JUDGE_PROFILE_FIELDS));
  return query.populate(researchAuthorsPopulate()).sort(sort).lean();
};

// ───────── 9) الملفات على الـ disk (كلها في الخلفية) ─────────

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

/** يمسح الملفات المرفوعة التي لم تُستخدم في أي مرفق نهائي. */
const discardUnusedUploads = (uploadedFiles, attachmentMaps) => {
  const used = new Set(attachmentMaps.flatMap((attachments) => Object.values(attachments)));
  discardUploadsLater(uploadedFiles.filter((file) => !used.has(fileToUrl(file))));
};

/**
 * يسمّي الملفات المرفوعة بالاسم العربي المقروء.
 * تتابعيًا عن قصد: الملفات المتطابقة التسمية قد تتعارض إن أُعيدت تسميتها معًا.
 */
const renameUploads = async (files, options = {}) => {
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

// ───────── 10) الإشعارات (تُنفَّذ في الخلفية) ─────────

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

// ───────── 11) أدوات التعديل: النسخة الاحتياطية وخطة الأبحاث والمرفقات ─────────

/**
 * يأخذ نسخة من الطلب والمرفقات قبل التعديل، ويرجّع دالة استرجاع.
 * استعلام المرفقات يبدأ فورًا ويعمل بالتوازي مع باقي الخطوات.
 */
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

/**
 * يقارن الأبحاث الجديدة بالقديمة ويُخرج خطة:
 *  - بحث له _id موجود: يُربط بنظيره القديم
 *  - بحث بلا _id: يُربط بالقديم الواقع في الترتيب نفسه
 *  - بحث بلا نظير: جديد (isNew) | بحث قديم بلا نظير: محذوف (removedEntries)
 *  - المرفقات: "remove" تحذف، والملف الجديد يضيف أو يستبدل
 *  - filesToDelete: الملفات التي يجب حذفها من الـdisk
 */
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

    // الحالة والمرفقات يتحكم بهما السيرفر، لا الفرونت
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

/** يطابق جدول Attachment مع الحالة الجديدة بعملية bulkWrite واحدة. */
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

    // أي مرفق فئته لم تعد ضمن المرفقات النهائية
    staleFilters.push({
      journalEntryId: savedEntry._id,
      category: { $nin: Object.keys(getAttachmentsObj(savedEntry.attachments)) },
    });
  });

  // كل مرفقات الأبحاث المحذوفة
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

// ───────── 12) إنشاء الطلب وتعديله وحذفه ─────────

/** يلغي إنشاء طلب فشل جزء منه: يحذف الطلب ومرفقاته معًا. */
const rollbackCreation = (applicationId) =>
  Promise.all([
    Application.deleteOne({ _id: applicationId }),
    Attachment.deleteMany({ applicationId }),
  ]).catch((err) => logError("createApplication: فشل التراجع", err));

/**
 * إنشاء طلب (مسودة أو تقديم مباشر). للمتقدم أكثر من طلب على الجائزة نفسها.
 * ترتيب التنفيذ يقلّل زمن الرد:
 *  1) فحص البيانات (بدون قاعدة بيانات) ثم جلب الجائزة وفحص المؤلفين بالتوازي
 *  2) حفظ الطلب وإدخال المرفقات بالتوازي (الـ _id يُولَّد قبل الحفظ)
 */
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

    // معرّف الطلب يتولّد قبل الملفات عشان كل اسم يبقى مرتبط بالطلب من أول رفعة.
    const draftId = new Application()._id;
    await renameUploads(uploadedFiles, { applicationId: draftId });

    const filesByEntry = groupFilesByEntryIndex(uploadedFiles);
    const entries = (
      Array.isArray(internationalResearchEvaluation) ? internationalResearchEvaluation : []
    ).map((entry, idx) => ({
      ...sanitizeEntry(entry),
      attachments: attachmentsFromFiles(filesByEntry.get(idx)),
    }));

    // مسودة = صيغ فقط، تقديم = كل القواعد
    const dataCheck = validatePendingApplicationData(entries, {
      mode: isPending ? "submit" : "draft",
    });
    if (dataCheck.errors.length > 0) {
      discardUploadsLater(uploadedFiles);
      return res.status(400).json({ success: false, code: "INCOMPLETE_PENDING", ...GLOBAL_ERRORS.INCOMPLETE_PENDING, ...withFieldErrors({ errors: dataCheck.errors, errorsByField: dataCheck.errorsByField }) });
    }

    // استبعاد صف المتقدم بعد فحص الحقول المطلوبة وقبل فحص الملكية.
    const entriesForAuthorsCheck = entries.map((entry) => ({
      ...entry,
      researchAuthors: stripApplicantAuthors(entry.researchAuthors, applicantId, req.user),
    }));

    const [award, authorsCheck] = await Promise.all([
      getAwardInfo(awardId),
      validateAuthorsBelongTo(entriesForAuthorsCheck, applicantId, req.user),
    ]);
    if (!award) {
      discardUploadsLater(uploadedFiles);
      return res.status(404).json({ success: false, code: "AWARD_NOT_FOUND", ...GLOBAL_ERRORS.AWARD_NOT_FOUND });
    }
    if (award.status !== AWARD_OPEN_STATUS) {
      discardUploadsLater(uploadedFiles);
      return res.status(400).json({ success: false, code: "AWARD_NOT_OPEN", ...GLOBAL_ERRORS.AWARD_NOT_OPEN });
    }
    if (authorsCheck.errors.length > 0) {
      discardUploadsLater(uploadedFiles);
      return res.status(400).json({ success: false, code: "INCOMPLETE_PENDING", ...GLOBAL_ERRORS.INCOMPLETE_PENDING, ...withFieldErrors({ errors: authorsCheck.errors, errorsByField: authorsCheck.errorsByField }) });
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
      internationalResearchEvaluation: entriesForAuthorsCheck,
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

    // الرقم المرجعي يُولَّد بعد نجاح كل شيء حتى لا تضيع أرقام
    if (isPending) {
      try {
        application.referenceCode = await getNextReferenceCode();
        const renamed = await renameApplicationFilesWithCode(application);
        await application.save();
        // الروابط تغيّرت بعد إعادة التسمية، فتُجلب المرفقات من جديد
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

/**
 * تعديل طلب (من req._existingApplication الذي يضعه الـmiddleware).
 *  - المالك يعدّل فقط وهو مسودة / معلّق / تعديل بعد التظلم
 *  - الأدمن والمحكّم المعيّن يعدّلان في أي حالة
 *  - الحالة تتغير من هنا في حالتين: تقديم المسودة، وإعادة إرسال تعديلات التظلم
 *  - أثناء وجود تظلم تبقى الحالة ثابتة ويُمنع الحذف
 */
const updateApplication = async (req, res, next) => {
  const uploadedFiles = getRequestFiles(req);
  const application = req._existingApplication;

  try {
    const { status: incomingStatus, internationalResearchEvaluation: incomingEntries } = req.body;
    const requesterId = getRequesterId(req);
    const privileged = isPrivileged(req.user.role);
    const isOwner = isOwnerOf(application, requesterId);
    const isReviewer = req.user.role === "judge" && isAssignedJudge(application, requesterId);
    const canEditAnyStatus = privileged || isReviewer;
    const previousStatus = application.status;

    // أثناء وجود تظلم مفتوح تبقى الحالة ثابتة مهما أرسل الفرونت
    const inGrievance = Boolean(application.grievanceAt);
    const requestedStatus = inGrievance ? undefined : incomingStatus;

    // المالك يرسل "grievance" لإنهاء "التعديل بعد التظلم" وإعادة الطلب للمراجعة،
    // أما الحفظ العادي فيُبقيه في grievance_editing ليكمل تعديله.
    const finishingGrievanceEditing =
      previousStatus === STATUS.GRIEVANCE_EDITING &&
      isOwner &&
      incomingStatus === STATUS.GRIEVANCE;
    const isSubmission = previousStatus === STATUS.DRAFT && requestedStatus === STATUS.PENDING;

    // --- الصلاحيات ---
    if (!isOwner && !canEditAnyStatus) {
      discardUploadsLater(uploadedFiles);
      return res.status(403).json({ success: false, code: "FORBIDDEN_EDIT", ...GLOBAL_ERRORS.FORBIDDEN_EDIT });
    }

    // المحكّم لا شأن له بالمسودة ولا بالتقديم
    const reviewerOnly = isReviewer && !isOwner && !privileged;
    if (reviewerOnly && (previousStatus === STATUS.DRAFT || isSubmission)) {
      discardUploadsLater(uploadedFiles);
      return res.status(403).json({ success: false, code: "FORBIDDEN_EDIT", ...GLOBAL_ERRORS.FORBIDDEN_EDIT });
    }
    if (!canEditAnyStatus && !isEditableStatus(previousStatus) && !inGrievance) {
      discardUploadsLater(uploadedFiles);
      return res.status(403).json({ success: false, code: "CANNOT_EDIT_AFTER_REVIEW", ...GLOBAL_ERRORS.CANNOT_EDIT_AFTER_REVIEW });
    }

    // --- الحالة ---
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

    // --- خطة الأبحاث ---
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
      // غير الإداريين لا يحذفون بحثًا تم البت فيه
      const removedDecided = plan.removedEntries.some(
        (entry) => getEffectiveStatus(entry) !== ENTRY_STATUS.PENDING,
      );
      if (!canEditAnyStatus && removedDecided) {
        discardUploadsLater(uploadedFiles);
        return res.status(400).json({ success: false, code: "ENTRY_DECIDED", ...GLOBAL_ERRORS.ENTRY_DECIDED });
      }
    }

    // النسخة الاحتياطية تُؤخذ قبل أي تعديل في الذاكرة
    const restore = plan ? createRestorer(application) : null;

    // الجائزة (عند التقديم فقط) وفحص المؤلفين مستقلان، فيعملان بالتوازي.
    // فحص المؤلفين يُنفَّذ فقط عند تغيّر الأبحاث أو عند التقديم، تجنّبًا لاستعلامات غير لازمة.
    const entriesToCheck = plan
      ? plan.entries.map((entry) => entry.doc)
      : application.internationalResearchEvaluation;
    const shouldCheckAuthors = Boolean(plan) || isSubmission;
    // فحص الملكية على نسخة مستبعد منها صف المتقدم؛ الأصل يبقى حتى ينتهي
    // فحص الحقول المطلوبة (المتقدم يُحسب كأول مؤلف).
    const entriesForAuthorsCheck = shouldCheckAuthors
      ? entriesToCheck.map((entry) => ({
          ...(typeof entry.toObject === "function" ? entry.toObject() : entry),
          researchAuthors: stripApplicantAuthors(
            entry.researchAuthors,
            application.applicantId,
            req.user,
          ),
        }))
      : [];
    const [award, authorsCheck] = await Promise.all([
      isSubmission ? getAwardInfo(application.awardId) : null,
      shouldCheckAuthors
        ? validateAuthorsBelongTo(
            entriesForAuthorsCheck,
            String(application.applicantId),
            req.user,
          )
        : Promise.resolve({ errors: [], errorsByField: {} }),
    ]);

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
    if (authorsCheck.errors.length > 0) {
      discardUploadsLater(uploadedFiles);
      return res.status(400).json({ success: false, code: "INCOMPLETE_PENDING", ...GLOBAL_ERRORS.INCOMPLETE_PENDING, ...withFieldErrors({ errors: authorsCheck.errors, errorsByField: authorsCheck.errorsByField }) });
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

    // الفحص الصارم: عند التقديم، وأثناء التظلم، وأثناء التعديل بعد التظلم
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

    // إنهاء "التعديل بعد التظلم": يعود الطلب "قيد تظلم" والتظلم نفسه يبقى مفتوحًا
    if (finishingGrievanceEditing) {
      application.status = STATUS.GRIEVANCE;
      application.statusHistory.push({
        from: STATUS.GRIEVANCE_EDITING,
        to: STATUS.GRIEVANCE,
        changedAt: new Date(),
        changedBy: requesterId,
      });
    }

    // بعد نجاح فحص الحقول المطلوبة: استبعاد صف المتقدم قبل الحفظ.
    if (shouldCheckAuthors) {
      application.internationalResearchEvaluation.forEach((entry, idx) => {
        const cleaned = entriesForAuthorsCheck[idx];
        if (cleaned) entry.researchAuthors = cleaned.researchAuthors;
      });
    } else {
      dropApplicantFromAuthors(
        application.internationalResearchEvaluation,
        application.applicantId,
        req.user,
      );
    }

    // --- الحفظ ومزامنة المرفقات بالتوازي (وعند فشل أي منهما تُسترجع النسخة الاحتياطية) ---
    const [saveResult, attachResult] = await Promise.allSettled([
      application.save(),
      plan ? syncAttachmentDocs(application, plan, requesterId) : Promise.resolve(),
    ]);
    if (saveResult.status === "rejected" || attachResult.status === "rejected") {
      if (restore) await restore();
      throw (saveResult.status === "rejected" ? saveResult.reason : attachResult.reason);
    }

    unlinkFilesLater(plan?.filesToDelete || []);
    discardUnusedUploads(
      uploadedFiles,
      plan ? plan.entries.map((entry) => entry.finalAttachments) : [],
    );

    // --- إشعار الأدمن (عند تقديم المالك أو إضافته أبحاثًا بعد التقديم) ---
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

/** حذف طلب كامل: الأدمن أي طلب، والمالك مسودته فقط، وممنوع أثناء التظلم. */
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

    // قراءة المرفقات وحذف الطلب مستقلان، فيعملان بالتوازي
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

    // التنظيف بعد الحذف في الخلفية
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

/**
 * حذف بحث واحد (journal_id هو _id البحث).
 * ممنوع أثناء التظلم، ولا يُحذف آخر بحث في طلب مقدَّم.
 */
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

// ───────── 13) عرض الطلبات ─────────

const getApplication = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });

    // الطلب والمرفقات بالتوازي
    const [application, attachmentDocs] = await Promise.all([
      Application.findById(id)
        .populate("awardId")
        .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS))
        .populate(judgePopulate(JUDGE_PROFILE_FIELDS))
        .populate(researchAuthorsPopulate()),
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

/** كل الطلبات عدا المسودات (للإدارة؛ الصلاحية على مستوى الـroute). */
const getAllApplications = async (req, res, next) => {
  try {
    const applications = await listApplications(
      { status: { $ne: STATUS.DRAFT } },
      { withJudges: true },
    );
    return res.status(200).json({ success: true, data: await toApiApplications(applications) });
  } catch (error) {
    logError("getAllApplications", error);
    return next(error);
  }
};

/** الطلبات المعيّن عليها المحكّم الحالي (عدا المسودات). */
const getJudgeApplications = async (req, res, next) => {
  try {
    const applications = await listApplications({
      judgmentIds: getRequesterId(req),
      status: { $ne: STATUS.DRAFT },
    });
    return res.status(200).json({ success: true, data: await toApiApplications(applications) });
  } catch (error) {
    logError("getJudgeApplications", error);
    return next(error);
  }
};

/** طلبات مستخدم: صاحب الحساب يرى كل شيء، والإدارة ترى غير المسودات. */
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

    const applications = await listApplications(filter);
    return res.status(200).json({ success: true, data: await toApiApplications(applications) });
  } catch (error) {
    logError("getApplicationByUserId", error);
    return next(error);
  }
};

// ───────── 14) المراجعة: المحكّمون وحالات الأبحاث والطلب ─────────

/** القائمة الجديدة تحل محل القديمة. العدد المطلوب = MAX_JUDGES بالضبط. */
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

    // يجب أن يكونوا جميعًا محكّمين نشطين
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

    // الإشعار للمعيّنين الجدد فقط
    if (newlyAssigned.length > 0) {
      notifyInBackground("assignJudgers", async () => {
        const award = await getAwardInfo(application.awardId);
        await sendNotificationToUsers({
          userIds: newlyAssigned,
          title: "تم تعيينك محكمًا على بحث جديد",
          message: `تم تعيينك محكمًا لتقييم بحث مقدَّم على جائزة "${award?.title || ""}"`,
          notificationType: "JUDGERS_ASSIGNED",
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

/**
 * تغيير حالة بحث (مقبول / مرفوض / معلّق).
 * إن كان الطلب في تظلم أو سبق تقييم البحث بعد تظلم، تُكتب النتيجة في
 * statusAfterGrievance ويبقى القرار الأصلي محفوظًا.
 */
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

    // الموديل يقبل مقبول/مرفوض فقط في statusAfterGrievance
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

/**
 * تغيير حالة الطلب كله: أي حالة إلى أي حالة عدا الرجوع لمسودة.
 * الدخول في التظلم وإنهاؤه يعدّلان بيانات التظلم على مستوى الطلب فقط.
 */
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

    // المحكّم لا يغيّر حالة الطلب إلى «تم التقييم» (للإدارة والمشرف فقط)
    if (newStatus === STATUS.EVALUATED && req.user.role === "judge") {
      return res.status(403).json({ success: false, code: "JUDGE_EVALUATED_ADMIN_ONLY", ...GLOBAL_ERRORS.JUDGE_EVALUATED_ADMIN_ONLY });
    }
    // ولا يرجّع طلب «تم التقييم» لورا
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

    // الجائزة مطلوبة هنا للفحص في حالة واحدة فقط؛ وفيما عداها تُجلب في الخلفية للإشعار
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
      // دخول التظلم من الإدارة
      application.statusBeforeGrievance = previousStatus;
      application.grievanceReason =
        cleanReason || "تم تحويل الطلب إلى حالة تظلم بواسطة الإدارة";
      application.grievanceAt = new Date();
    } else if (newStatus === STATUS.GRIEVANCE_EDITING) {
      // التظلم يبقى مفتوحًا؛ statusBeforeGrievance للتوضيح فقط (ليس للإرجاع)
      if (!hasText(application.statusBeforeGrievance)) {
        application.statusBeforeGrievance = previousStatus;
      }
    } else if (application.grievanceAt) {
      // خروج نهائي من التظلم: تُمسح بيانات الطلب، ونتائج الأبحاث تبقى محفوظة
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

// ───────── 15) التظلم ─────────

/** إشعار المحكّمين المعيّنين وكل الإدارة بوجود تظلم جديد. */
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

/** @returns {{status: number, code: string} | null} */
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

/**
 * الشروط بالترتيب: صلاحية ← الجائزة في فترة التظلم ← وجود بحث مرفوض ← حفظ وإشعار.
 * تقديم التظلم لا يحوّل الطلب إلى "قيد تظلم"، بل تبقى حالته كما هي.
 */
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

/** فلتر قائمة التظلمات حسب الدور؛ null يعني غير مسموح. */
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

/** المتقدم يرى طلباته، والمحكّم المعيّن عليه، والإدارة الكل. المتقدم لا يرى من غيّر الحالة. */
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

    return res.status(200).json({ success: true, data: list });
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