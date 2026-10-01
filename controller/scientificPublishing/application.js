const mongoose = require("mongoose");
const Application = require("../../models/scientificPublishing/Application");
const Attachment = require("../../models/global/Attachment");
const Award = require("../../models/global/Award");
const Counter = require("../../models/global/Counter");
const User = require("../../models/global/User");
const { sendNotificationToUser } = require("../global/notifications");
const {
  getRequestFiles,
  groupFilesByEntryIndex,
  fileToUrl,
  safeUnlinkByUrl,
  deleteMulterFiles,
} = require("../../utils/files");

/* ================================================================== */
/* Constants                                                            */
/* ================================================================== */

const STATUS = {
  DRAFT: "draft",
  PENDING: "pending",
  UNDER_REVIEW: "under_review",
  EVALUATED: "evaluated",
  REJECTED: "rejected",
  ACCEPTED: "accepted",
};

const PRIVILEGED_ROLES = ["admin", "supervisor"];
const OWNER_EDITABLE_STATUSES = [STATUS.DRAFT, STATUS.PENDING];

// أي تعديل على حالة الطلب لازم يعدي من الجدول ده
const STATUS_TRANSITIONS = {
  [STATUS.DRAFT]: [],
  [STATUS.PENDING]: [STATUS.UNDER_REVIEW, STATUS.REJECTED],
  [STATUS.UNDER_REVIEW]: [STATUS.PENDING, STATUS.EVALUATED, STATUS.REJECTED],
  [STATUS.EVALUATED]: [STATUS.UNDER_REVIEW, STATUS.ACCEPTED, STATUS.REJECTED],
  [STATUS.ACCEPTED]: [STATUS.EVALUATED],
  [STATUS.REJECTED]: [STATUS.UNDER_REVIEW],
};

const STATUS_LABELS = {
  draft: "مسودة",
  pending: "معلّق",
  under_review: "قيد المراجعة",
  evaluated: "تم التقييم",
  accepted: "مقبول",
  rejected: "مرفوض",
};

const ENTRY_STATUS_LABELS = {
  pending: "معلّق",
  approved: "مقبول",
  rejected: "مرفوض",
};

// حقول يتحكم فيها السيرفر بس ومينفعش تيجي من الـ body
const SERVER_MANAGED_ENTRY_FIELDS = [
  "_id",
  "status",
  "rejectionReason",
  "attachments",
  "createdAt",
  "updatedAt",
  "__v",
];

const APPLICANT_PROFILE_FIELDS =
  "fullName email NID phoneNumber college department";

const MSG = {
  INVALID_ID: "صيغة الـ ID غير صحيحة",
  APPLICATION_NOT_FOUND: "الطلب غير موجود",
  ENTRY_NOT_FOUND: "البحث غير موجود",
  FORBIDDEN_VIEW: "غير مسموح لك بعرض هذا الطلب",
  NOT_ASSIGNED_JUDGE: "غير مسموح لك، لست من المحكمين المعينين على هذا الطلب",
  INCOMPLETE_PENDING: "بيانات الطلب ناقصة للتحويل إلى معلق",
  INVALID_DATA: "بيانات غير صالحة",
};

/* ================================================================== */
/* Helpers                                                              */
/* ================================================================== */

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);
const getRequesterId = (req) => String(req.user._id || req.user.id);
const isPrivileged = (role) => PRIVILEGED_ROLES.includes(role);
const hasText = (value) => Boolean(value && String(value).trim());

const ok = (res, data, statusCode = 200, extra = {}) =>
  res.status(statusCode).json({ success: true, ...extra, data });

const fail = (res, statusCode, message, extra = {}) =>
  res.status(statusCode).json({ success: false, message, ...extra });

/**
 * أخطاء Mongoose بتيجي في `err.errors` بالشكل
 * `{ "<المسار>": ValidationError }`، والمسارات جاية index-based
 * (`internationalResearchEvaluation.0.journalTitle`) — يعني **نفس** شكل
 * `errorsByField` اللي بيطلعه الـZod. بنحوّلها عشان الفرونت يلاقي
 * نفس العقد في كل أنواع أخطاء الـ400، مش بس أخطاء الـschema.
 */
const mongooseErrorsByField = (err) => {
  const out = {};
  for (const [path, detail] of Object.entries(err.errors || {})) {
    const key = path || "root";
    if (key in out) continue;
    out[key] = detail?.message || MSG.INVALID_DATA;
  }
  return out;
};

/** نفس منطق `buildSummaryMessage` في `middleware/validate.js` — نصوص عربية للمستخدم. */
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

const omit = (obj, keys) =>
  Object.fromEntries(
    Object.entries(obj || {}).filter(([key]) => !keys.includes(key)),
  );

const sanitizeEntry = (entry) => omit(entry, SERVER_MANAGED_ENTRY_FIELDS);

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

const getNextReferenceCode = async () => {
  const counter = await Counter.findByIdAndUpdate(
    "scientificPublishingApplication",
    { $inc: { seq: 1 } },
    { returnDocument: "after", upsert: true },
  );
  return `SPA-${String(counter.seq).padStart(4, "0")}`;
};

/**
 * ⭐ تحقق التقديم النهائي — runs على `status === "pending"` بس.
 *
 * دي **المصدر الوحيد** لقواعد "الطلب لازم يتقبل". الفرونت
 * (`collectMissing` في scientific-publishing.component.ts) مبني على نفس
 * القائمة بالظبط، فلو عدّلت هنا لازم تعدّل هناك كمان.
 *
 * المسارات بتطلع جاهزة للفرونت:
 *   `internationalResearchEvaluation.<i>.<field>[.<subfield>]`
 * (نفس الشكل اللي `errorsByField` بتاع الـZod بيستخدمه)
 *
 * ملاحظات مهمة:
 *  - **لا تكرّر** قيود الـZod (نوع/مدى/صيغة الرابط). لو عدّى الـZod
 *    يبقى القيمة صح، فالمهم هنا هو **الوجود** بس.
 *  - `isDrafted` + `active` مع بعض: لو التصنيف مش مفعّل أصلاً مش
 *    منطقي نجبّر حد يدخل رتبة ليه.
 */
const validatePendingApplicationData = (entries) => {
  if (!entries || entries.length === 0) {
    return {
      errors: ["يجب إضافة بحث واحد على الأقل"],
      errorsByField: {},
    };
  }

  const errors = [];
  const errorsByField = {};
  const entryPath = (idx, ...rest) =>
    ["internationalResearchEvaluation", String(idx), ...rest].join(".");

  // لو نفس المسار اتسجّل أكتر من مرة، أول رسالة بس هي اللي بتتفضّل.
  const add = (path, label, feminine = false) => {
    if (errorsByField[path]) return;
    errorsByField[path] = `${label} ${feminine ? "مطلوبة" : "مطلوب"}`;
  };

  entries.forEach((entry, idx) => {
    const missing = [];

    /** سجّل "مطلوب" في الملخص + في `errorsByField` لو الشرط مش متحقق. */
    const requireAt = (path, label, ok, feminine = false) => {
      if (ok) return;
      missing.push(label);
      add(path, label, feminine);
    };

    /** نفس الكده بس بمفتاح الحقل مباشرة جوّه البحث رقم `idx`. */
    const requireField = (field, label, feminine = false) =>
      requireAt(entryPath(idx, field), label, hasText(entry[field]), feminine);

    // ====== 1) بيانات البحث الأساسية ======
    requireField("researchTitle", "عنوان البحث");
    requireField("researchUrl", "رابط البحث");
    requireField("publishDate", "تاريخ النشر");
    requireField("DOIFactor", "DOI");
    requireField("pageCountFrom", "رقم الصفحة الابتدائية", true);
    requireField("pageCountTo", "رقم الصفحة النهائية", true);
    requireAt(
      entryPath(idx, "researchAuthors"),
      "اسم مؤلف واحد على الأقل",
      Array.isArray(entry.researchAuthors) &&
        entry.researchAuthors.some((author) => hasText(author)),
      true,
    );

    // ====== 2) بيانات المجلة العلمية ======
    requireField("journalTitle", "عنوان المجلة");
    requireField("journalUrl", "رابط المجلة");
    requireField("journalId", "رقم المجلة");
    requireField("journalRole", "دور الباحث");
    // المدى (0..100) بيتحقّق منه الـZod قبل ما نوصل هنا.
    requireAt(
      entryPath(idx, "impactFactor"),
      "معامل التأثير",
      entry.impactFactor !== null && entry.impactFactor !== undefined,
    );

    // التصنيف مطلوب بس لو المجلة مصنّفة **و** التصنيف مفعّل.
    if (entry.isDrafted && entry.wosClassification?.active) {
      requireAt(
        entryPath(idx, "wosClassification", "wosQuartile"),
        "تصنيف WOS",
        hasText(entry.wosClassification.wosQuartile),
      );
    }
    if (entry.isDrafted && entry.scopusClassification?.active) {
      requireAt(
        entryPath(idx, "scopusClassification", "scopusQuartile"),
        "تصنيف Scopus",
        hasText(entry.scopusClassification.scopusQuartile),
      );
    }

    // ====== 3) بيانات الدعم المالى المطلوب =====
    const financial = entry.financialDetails || {};
    const attachments = getAttachmentsObj(entry.attachments);
    if (typeof financial.isPaidByApplicant !== "boolean") {
      requireAt(
        entryPath(idx, "financialDetails", "isPaidByApplicant"),
        "بيان الجهة المتحملة لرسوم النشر",
        false,
      );
    } else if (financial.isPaidByApplicant) {
      // المتقدم هو اللي دفع بنفسه → لازم نلاقي إثبات الدفع: الفاتورة
      // وتأكيدها. من غير كده مفيش طريقة نتأكد إن الرسوم اتدفعت.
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
    } else if (!attachments.declarationFile) {
      // الجهة المتحملة هي اللي دفعت → المتقدم يوقّع إقرار.
      requireAt(
        entryPath(idx, "attachments", "declarationFile"),
        "ملف الإقرار",
        false,
      );
    }

    // ⭐ بيانات الدفع مطلوبة **دايمًا** عند التقديم — سواء دفع المتقدم
    // الرسوم بنفسه أو الجهة المتحملة. في الحالتين لازم نعرف قيمة
    // الرسوم ومصدرها. الفرق الوحيد هو ملف الإقرار، اللي مطلوب بس
    // لمّا ما دفعش المتقدم بنفسه.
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

    if (missing.length > 0) {
      errors.push(
        `البحث رقم ${idx + 1}: الحقول التالية ناقصة — ${missing.join("، ")}`,
      );
    }
  });

  return { errors, errorsByField };
};

/* ---------------------------- Serialization ---------------------------- */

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

const toApiApplication = async (application, attachmentDocs) => {
  if (!application.populated("applicantId")) {
    await application.populate("applicantId", APPLICANT_PROFILE_FIELDS);
  }

  const docs = attachmentDocs ?? (await getAttachmentDocs([application._id]));
  const data = application.toObject({ flattenMaps: true });

  for (const entry of data.internationalResearchEvaluation || []) {
    entry.attachments = getAttachmentsObj(entry.attachments);
  }
  data.attachments = buildAttachmentsList(application, docs);
  return data;
};

// query واحدة للمرفقات بدل query لكل طلب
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

// للـ endpoints اللي بتعدّل: لو تجهيز الاستجابة فشل بعد نجاح الحفظ منرجعش خطأ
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

/* ------------------------------ Files ---------------------------------- */

const unlinkFiles = async (urls) => {
  await Promise.allSettled(urls.map((url) => safeUnlinkByUrl(url)));
};

// أي ملف اترفع ومتربطش بأي بحث بيتمسح من الديسك
const discardUnusedUploads = async (uploadedFiles, attachmentMaps) => {
  try {
    const used = new Set(attachmentMaps.flatMap((a) => Object.values(a)));
    const unused = uploadedFiles.filter((f) => !used.has(fileToUrl(f)));
    if (unused.length > 0) await deleteMulterFiles(unused);
  } catch (err) {
    console.error("فشل حذف الملفات غير المستخدمة:", err.message);
  }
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

/* --------------------------- Notifications ----------------------------- */

const safeNotify = async (label, fn) => {
  try {
    await fn();
  } catch (err) {
    console.error(`${label}: فشل إرسال الإشعارات`, err.message);
  }
};

const getApplicantName = async (applicantId) => {
  const applicant = await User.findById(applicantId).select(
    "fullName username",
  );
  return applicant?.fullName || applicant?.username || "مستخدم";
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

/* ------------------------- Update internals ---------------------------- */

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
    Object.assign(finalAttachments, attachmentsFromFiles(entryFiles));

    const base = oldEntry
      ? omit(oldEntry.toObject(), ["attachments", "status"])
      : {};

    return {
      _id: oldEntry?._id,
      status: oldEntry ? oldEntry.status : STATUS.PENDING,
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
  const { entries, removedEntries } = plan;

  for (let idx = 0; idx < entries.length; idx++) {
    const savedEntry = application.internationalResearchEvaluation[idx];
    const { entryFiles } = entries[idx];

    if (entryFiles) {
      for (const [category, file] of entryFiles) {
        await Attachment.findOneAndUpdate(
          {
            applicationId: application._id,
            journalEntryId: savedEntry._id,
            category,
          },
          {
            url: fileToUrl(file),
            fileName: file.originalname,
            mimeType: file.mimetype,
            uploadedBy,
            applicationId: application._id,
            journalEntryId: savedEntry._id,
            category,
          },
          { upsert: true, returnDocument: "after" },
        );
      }
    }

    await Attachment.deleteMany({
      applicationId: application._id,
      journalEntryId: savedEntry._id,
      category: { $nin: Object.keys(getAttachmentsObj(savedEntry.attachments)) },
    });
  }

  if (removedEntries.length > 0) {
    await Attachment.deleteMany({
      applicationId: application._id,
      journalEntryId: { $in: removedEntries.map((e) => e._id) },
    });
  }
};

/* ================================================================== */
/* CRUD                                                                 */
/* ================================================================== */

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
      return abort(400, "حالة الطلب غير صحيحة");
    }

    const award = await Award.findById(awardId);
    if (!award) return abort(404, "الجائزة غير موجودة");
    if (award.status !== "open") {
      return abort(
        400,
        "لا يمكن التقديم على هذه الجائزة إلا عندما تكون الحالة متاح للتقديم",
      );
    }

    const filesByEntry = groupFilesByEntryIndex(uploadedFiles);
    const entries = (
      Array.isArray(internationalResearchEvaluation)
        ? internationalResearchEvaluation
        : []
    ).map((entry, idx) => ({
      ...sanitizeEntry(entry),
      attachments: attachmentsFromFiles(filesByEntry.get(idx)),
    }));

    if (status === STATUS.PENDING) {
      const { errors, errorsByField } = validatePendingApplicationData(entries);
      if (errors.length > 0)
        return abort(400, MSG.INCOMPLETE_PENDING, { errors, errorsByField });
    }

    const application = new Application({
      awardId,
      applicantId,
      status,
      referenceCode:
        status === STATUS.PENDING ? await getNextReferenceCode() : undefined,
      internationalResearchEvaluation: entries,
    });
    await application.save();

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

    await discardUnusedUploads(
      uploadedFiles,
      entries.map((e) => e.attachments),
    );

    if (status === STATUS.PENDING) {
      await safeNotify("createApplication", () =>
        notifyAdminsOfNewApplication(application, award),
      );
    }

    return sendApplication(res, application, { statusCode: 201 });
  } catch (err) {
    await deleteMulterFiles(uploadedFiles);
    if (err.code === 11000) {
      return fail(res, 409, "لقد قمت بالتقديم على هذه الجائزة من قبل");
    }
    return handleError(err, res, next);
  }
};

const getApplication = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return fail(res, 400, MSG.INVALID_ID);

    const application = await Application.findById(req.params.id)
      .populate("awardId")
      .populate("applicantId", APPLICANT_PROFILE_FIELDS)
      .populate("judgmentIds", "fullName name email");

    if (!application) return fail(res, 404, MSG.APPLICATION_NOT_FOUND);
    if (!canViewApplication(application, req.user)) {
      return fail(res, 403, MSG.FORBIDDEN_VIEW);
    }

    return ok(res, await toApiApplication(application));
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
      .populate("applicantId", APPLICANT_PROFILE_FIELDS)
      .populate("judgmentIds", "fullName name email")
      .sort({ createdAt: -1 });

    return ok(res, await toApiApplications(applications));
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
      .populate("applicantId", APPLICANT_PROFILE_FIELDS)
      .sort({ createdAt: -1 });

    return ok(res, await toApiApplications(applications));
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
      return fail(res, 403, "غير مسموح لك بعرض طلبات هذا المستخدم");
    }

    const filter = { applicantId: targetUserId };
    if (!isOwner) filter.status = { $ne: STATUS.DRAFT };

    const applications = await Application.find(filter)
      .populate("awardId")
      .populate("applicantId", APPLICANT_PROFILE_FIELDS)
      .sort({ createdAt: -1 });

    return ok(res, await toApiApplications(applications));
  } catch (err) {
    return next(err);
  }
};

const updateApplication = async (req, res, next) => {
  const uploadedFiles = getRequestFiles(req);
  const abort = async (statusCode, message, extra) => {
    await deleteMulterFiles(uploadedFiles);
    return fail(res, statusCode, message, extra);
  };
  const application = req._existingApplication;

  try {
    const {
      status: requestedStatus,
      internationalResearchEvaluation: incomingEntries,
    } = req.body;
    const requesterId = getRequesterId(req);
    const privileged = isPrivileged(req.user.role);
    const isOwner = isOwnerOf(application, requesterId);
    const previousStatus = application.status;

    // ✅ المحكم المعيّن على الطلب ده بالذات (مش أي محكم)
    const isJudge = req.user.role === "judge";
    const isAssignedJudgeHere =
      isJudge && isAssignedJudge(application, requesterId);

    // مين يقدر يعدّل بعد ما الطلب يتقدّم: الأدمن/المشرف + المحكم المعيّن
    const isStaff = privileged || isAssignedJudgeHere;

    if (isJudge && !isOwner && !isAssignedJudgeHere) {
      return abort(403, MSG.NOT_ASSIGNED_JUDGE);
    }
    if (!isOwner && !isStaff) {
      return abort(403, "غير مسموح لك بتعديل هذا الطلب");
    }
    // المحكم ما يشوفش المسودات أصلًا (canViewApplication)، فمايعدّلهاش
    if (isAssignedJudgeHere && !isOwner && previousStatus === STATUS.DRAFT) {
      return abort(403, "لا يمكن تعديل طلب لم يتم تقديمه بعد");
    }
    if (!isStaff && !OWNER_EDITABLE_STATUSES.includes(previousStatus)) {
      return abort(403, "لا يمكن تعديل الطلب بعد بدء مراجعته");
    }

    if (requestedStatus === STATUS.DRAFT && previousStatus !== STATUS.DRAFT) {
      return abort(400, "لا يمكن إرجاع الطلب لحالة مسودة بعد أن أصبح معلقًا");
    }
    const isSubmission =
      previousStatus === STATUS.DRAFT && requestedStatus === STATUS.PENDING;
    if (requestedStatus && requestedStatus !== previousStatus && !isSubmission) {
      return abort(400, "لا يمكن تغيير حالة الطلب من هذا المسار");
    }

    const filesByEntry = groupFilesByEntryIndex(uploadedFiles);
    const restore = Array.isArray(incomingEntries)
      ? await createRestorer(application)
      : null;
    const plan = Array.isArray(incomingEntries)
      ? prepareEntries(application, incomingEntries, filesByEntry)
      : null;

    // حذف بحث تم البت فيه: للأدمن/المشرف بس (زي deleteJournalEntry)
    if (
      plan &&
      !privileged &&
      plan.removedEntries.some((e) => e.status !== STATUS.PENDING)
    ) {
      return abort(400, "لا يمكن حذف بحث تم البت فيه");
    }

    if (plan) {
      application.internationalResearchEvaluation =
        plan.entries.map(toEntryPayload);
    }
    if (requestedStatus) application.status = requestedStatus;

    if (application.status === STATUS.PENDING) {
      const { errors, errorsByField } = validatePendingApplicationData(
        application.internationalResearchEvaluation,
      );
      if (errors.length > 0)
        return abort(400, MSG.INCOMPLETE_PENDING, { errors, errorsByField });

      if (!application.referenceCode) {
        application.referenceCode = await getNextReferenceCode();
      }
    }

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

    const wasDraft = previousStatus === STATUS.DRAFT;
    const addedEntries = plan ? plan.entries.filter((e) => e.isNew).length : 0;
    const justSubmitted = wasDraft && application.status === STATUS.PENDING;

    if (isOwner && (justSubmitted || (!wasDraft && addedEntries > 0))) {
      await safeNotify("updateApplication", async () => {
        const award = await Award.findById(application.awardId).select(
          "title category type",
        );
        if (justSubmitted) {
          await notifyAdminsOfNewApplication(application, award);
        } else {
          await notifyAdminsOfAddedEntries(application, award, addedEntries);
        }
      });
    }

    return sendApplication(res, application);
  } catch (err) {
    await deleteMulterFiles(uploadedFiles);
    return handleError(err, res, next);
  }
};

const deleteApplication = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    const isOwner = isOwnerOf(application, getRequesterId(req));
    const canDelete =
      isPrivileged(req.user.role) ||
      (isOwner && application.status === STATUS.DRAFT);

    if (!canDelete) {
      return fail(
        res,
        403,
        isOwner ? "لا يمكن حذف طلب تم تقديمه" : "غير مسموح لك بحذف هذا الطلب",
      );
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
      ].filter(Boolean),
    );

    await application.deleteOne();

    try {
      await Attachment.deleteMany({ applicationId: application._id });
    } catch (cleanupErr) {
      console.error("deleteApplication: فشل تنظيف المرفقات", cleanupErr.message);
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

/* ================================================================== */
/* Journal entries, judges & statuses                                   */
/* ================================================================== */

const deleteJournalEntry = async (req, res, next) => {
  try {
    if (!isValidId(req.params.journalId)) {
      return fail(res, 400, MSG.INVALID_ID);
    }
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    const privileged = isPrivileged(req.user.role);
    const isOwner = isOwnerOf(application, getRequesterId(req));
    if (!isOwner && !privileged) {
      return fail(res, 403, "غير مسموح لك بحذف هذا البحث");
    }

    const entry = application.internationalResearchEvaluation.id(
      req.params.journalId,
    );
    if (!entry) return fail(res, 404, MSG.ENTRY_NOT_FOUND);

    if (!privileged) {
      if (!OWNER_EDITABLE_STATUSES.includes(application.status)) {
        return fail(res, 403, "لا يمكن حذف بحث بعد بدء مراجعة الطلب");
      }
      if (entry.status !== STATUS.PENDING) {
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

    try {
      await Attachment.deleteMany({
        applicationId: application._id,
        journalEntryId: entryId,
      });
    } catch (cleanupErr) {
      console.error("deleteJournalEntry: فشل تنظيف المرفقات", cleanupErr.message);
    }
    await unlinkFiles(urlsToDelete);

    return sendApplication(res, application, {
      message: "تم حذف البحث بنجاح",
    });
  } catch (err) {
    return handleError(err, res, next);
  }
};

const assignJudgers = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    if (application.status === STATUS.DRAFT) {
      return fail(res, 400, "لا يمكن تعيين محكمين على طلب مسودة");
    }

    const { judgeIds } = req.body;
    if (!Array.isArray(judgeIds) || judgeIds.length === 0) {
      return fail(res, 400, "لازم تحدد قائمة المحكّمين");
    }

    const uniqueJudgeIds = [...new Set(judgeIds.map(String))];
    if (!uniqueJudgeIds.every(isValidId)) {
      return fail(res, 400, MSG.INVALID_ID);
    }
    if (uniqueJudgeIds.includes(String(application.applicantId))) {
      return fail(res, 400, "لا يمكن تعيين المتقدم محكمًا على بحثه الخاص");
    }

    const judges = await User.find({
      _id: { $in: uniqueJudgeIds },
      role: "judge",
      isActive: true,
    }).select("_id");
    if (judges.length !== uniqueJudgeIds.length) {
      return fail(res, 400, "بعض المحكّمين غير موجودين أو غير مفعّلين");
    }

    const previousJudges = new Set(application.judgmentIds.map(String));
    const newlyAssigned = uniqueJudgeIds.filter((id) => !previousJudges.has(id));

    application.judgmentIds = uniqueJudgeIds;
    await application.save();

    if (newlyAssigned.length > 0) {
      await safeNotify("assignJudgers", async () => {
        const award = await Award.findById(application.awardId).select(
          "title category type",
        );
        await Promise.allSettled(
          newlyAssigned.map((judgeId) =>
            sendNotificationToUser({
              userId: judgeId,
              title: "تم تعيينك محكمًا على بحث جديد",
              message: `تم تعيينك محكمًا لتقييم بحث مقدَّم على جائزة "${award?.title || ""}"`,
              notificationType: "JUDGERS_ASSIGNED",
              category: award?.category,
              type: award?.type,
              awardId: application.awardId,
              link: "judge/assigned-applications",
            }),
          ),
        );
      });
    }

    return sendApplication(res, application);
  } catch (err) {
    return handleError(err, res, next);
  }
};

const updateJournalEntryStatus = async (req, res, next) => {
  try {
    if (!isValidId(req.params.journalId)) {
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
      return fail(res, 400, "لا يمكن تغيير حالة بحث في طلب مسودة");
    }

    const entry = application.internationalResearchEvaluation.id(
      req.params.journalId,
    );
    if (!entry) return fail(res, 404, MSG.ENTRY_NOT_FOUND);

    const previousStatus = entry.status;
    const newStatus = req.body.status;

    entry.status = newStatus;
    entry.rejectionReason =
      newStatus === "rejected" ? req.body.reason || null : null;
    await application.save();

    if (previousStatus !== newStatus) {
      await safeNotify("updateJournalEntryStatus", async () => {
        const award = await Award.findById(application.awardId).select(
          "title category type",
        );
        const entryTitle =
          entry.researchTitle || entry.journalTitle || "أحد الأبحاث";

        await sendNotificationToUser({
          userId: application.applicantId,
          title: "تحديث حالة بحث",
          message: `تم تغيير حالة "${entryTitle}" ضمن طلبك على جائزة "${award?.title || ""}" إلى "${ENTRY_STATUS_LABELS[newStatus] || newStatus}"`,
          notificationType: "JOURNAL_ENTRY_STATUS_CHANGED",
          category: award?.category,
          type: award?.type,
          awardId: application.awardId,
          link: `applicant/scientific-publishing/${application._id}/edit`,
        });
      });
    }

    return sendApplication(res, application);
  } catch (err) {
    return handleError(err, res, next);
  }
};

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

    // ✅ أي حالة صالحة (غير مسودة) مسموحة من أي حالة تانية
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
      return fail(
        res,
        400,
        `الطلب بالفعل في حالة "${STATUS_LABELS[newStatus] || newStatus}"`,
      );
    }

    application.status = newStatus;
    // السبب اختياري ومقبول مع أي حالة، ولو اتبعت فاضي بيتمسح السبب القديم
    application.statusReason = hasText(reason) ? String(reason).trim() : null;
    await application.save();

    await safeNotify("updateApplicationStatus", async () => {
      const award = await Award.findById(application.awardId).select(
        "title category type",
      );
      const reasonSuffix = application.statusReason
        ? ` — السبب: ${application.statusReason}`
        : "";

      await sendNotificationToUser({
        userId: application.applicantId,
        title: "تحديث حالة طلبك",
        message: `تم تغيير حالة طلبك على جائزة "${award?.title || ""}" إلى "${STATUS_LABELS[newStatus] || newStatus}"${reasonSuffix}`,
        notificationType: "APPLICATION_STATUS_CHANGED",
        category: award?.category,
        type: award?.type,
        awardId: application.awardId,
        link: "applicant/my-applications",
      });
    });

    return sendApplication(res, application);
  } catch (err) {
    return handleError(err, res, next);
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
};