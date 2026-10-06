const mongoose = require("mongoose");
const Application = require("../../models/scientificPublishing/Application");
const Attachment = require("../../models/global/Attachment");
const Award = require("../../models/global/Award");
const Counter = require("../../models/global/Counter");
const User = require("../../models/global/User");
const Author = require("../../models/global/Author");
const { sendNotificationToUser } = require("../global/notifications");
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
} = require("../../utils/academicRefs");

const STATUS = {
  DRAFT: "draft",
  PENDING: "pending",
  UNDER_REVIEW: "under_review",
  EVALUATED: "evaluated",
  REJECTED: "rejected",
  ACCEPTED: "accepted",
};

const ENTRY_STATUS = {
  PENDING: "pending",
  APPROVED: "approved",
  REJECTED: "rejected",
};

const PRIVILEGED_ROLES = ["admin", "supervisor"];
const OWNER_EDITABLE_STATUSES = [STATUS.DRAFT, STATUS.PENDING];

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

const SERVER_MANAGED_ENTRY_FIELDS = [
  "_id",
  "status",
  "rejectionReason",
  "attachments",
  "createdAt",
  "updatedAt",
  "__v",
];

const JUDGE_PROFILE_FIELDS =
  "fullName name email scientificDegree university college department";

const MSG = {
  INVALID_ID: "صيغة الـ ID غير صحيحة",
  APPLICATION_NOT_FOUND: "الطلب غير موجود",
  ENTRY_NOT_FOUND: "البحث غير موجود",
  FORBIDDEN_VIEW: "غير مسموح لك بعرض هذا الطلب",
  FORBIDDEN_EDIT: "غير مسموح لك بتعديل هذا الطلب",
  FORBIDDEN_DELETE: "غير مسموح لك بحذف هذا الطلب",
  FORBIDDEN_DELETE_SUBMITTED: "لا يمكن حذف طلب تم تقديمه",
  FORBIDDEN_DELETE_ENTRY: "غير مسموح لك بحذف هذا البحث",
  NOT_ASSIGNED_JUDGE: "غير مسموح لك، لست من المحكمين المعينين على هذا الطلب",
  INCOMPLETE_PENDING: "بيانات الطلب ناقصة للتحويل إلى معلق",
  INVALID_DATA: "بيانات غير صالحة",
  INVALID_STATUS: "حالة الطلب غير صحيحة",
  INVALID_ENTRY_STATUS: "حالة البحث غير صحيحة",
  INVALID_PAGE_RANGE:
    "رقم الصفحة الابتدائية يجب أن يكون أصغر من أو يساوي رقم الصفحة النهائية",
  AWARD_NOT_FOUND: "الجائزة غير موجودة",
  AWARD_NOT_OPEN: "لا يمكن التقديم على هذه الجائزة إلا عندما تكون الحالة متاح للتقديم",
  ALREADY_APPLIED: "لقد قمت بالتقديم على هذه الجائزة من قبل",
  CANNOT_REVERT_DRAFT: "لا يمكن إرجاع الطلب لحالة مسودة بعد أن أصبح معلقًا",
  CANNOT_CHANGE_STATUS_HERE: "لا يمكن تغيير حالة الطلب من هذا المسار",
  CANNOT_EDIT_AFTER_REVIEW: "لا يمكن تعديل الطلب بعد بدء مراجعته",
  CANNOT_DELETE_DECIDED_ENTRY: "لا يمكن حذف بحث تم البت فيه",
  CANNOT_DELETE_LAST_ENTRY: "لا يمكن حذف آخر بحث في طلب مقدَّم",
  CANNOT_DELETE_ENTRY_AFTER_REVIEW: "لا يمكن حذف بحث بعد بدء مراجعة الطلب",
  CANNOT_ASSIGN_ON_DRAFT: "لا يمكن تعيين محكمين على طلب مسودة",
  INVALID_JUDGES_LIST: "لازم تبعت قائمة المحكّمين (ممكن تكون فاضية)",
  CANNOT_ASSIGN_APPLICANT: "لا يمكن تعيين المتقدم محكمًا على بحثه الخاص",
  INVALID_JUDGES: "بعض المحكّمين غير موجودين أو غير مفعّلين",
  CANNOT_CHANGE_ENTRY_ON_DRAFT: "لا يمكن تغيير حالة بحث في طلب مسودة",
  CANNOT_SET_DRAFT: "لا يمكن إرجاع الطلب إلى حالة مسودة",
  CANNOT_CHANGE_UNSUBMITTED: "لا يمكن تغيير حالة طلب لم يتم تقديمه بعد",
  FORBIDDEN_VIEW_USER: "غير مسموح لك بعرض طلبات هذا المستخدم",
};

const DIGITS_ONLY = /^\d+$/;

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);
const getRequesterId = (req) => String(req.user._id || req.user.id);
const isPrivileged = (role) => PRIVILEGED_ROLES.includes(role);
const hasText = (value) => Boolean(value && String(value).trim());

/**
 * يرجّع true لو الصفحة الابتدائية أكبر من النهائية.
 * المقارنة بتتم بس لما القيمتين أرقام صريحة (digits فقط)،
 * أما لو أي واحدة فيها حروف (زي e1234 أو xii) بنتجاهل المقارنة.
 */
const isInvalidPageRange = (from, to) => {
  const fromValue = String(from ?? "").trim();
  const toValue = String(to ?? "").trim();
  return (
    DIGITS_ONLY.test(fromValue) &&
    DIGITS_ONLY.test(toValue) &&
    Number(fromValue) > Number(toValue)
  );
};

const warnedOnce = new Set();
const warnOnce = (message, key = message) => {
  if (warnedOnce.has(key)) return;
  warnedOnce.add(key);
  console.warn(`[application] ${message}`);
};

const ok = (res, data, statusCode = 200, extra = {}) =>
  res.status(statusCode).json({ success: true, ...extra, data });

const fail = (res, statusCode, message, extra = {}) =>
  res.status(statusCode).json({ success: false, message, ...extra });

const entryPath = (idx, ...rest) =>
  ["internationalResearchEvaluation", String(idx), ...rest].join(".");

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

const validatePendingApplicationData = (entries) => {
  if (!entries || entries.length === 0) {
    return {
      errors: ["يجب إضافة بحث واحد على الأقل"],
      errorsByField: {},
    };
  }

  const errors = [];
  const errorsByField = {};

  const add = (path, label, feminine = false) => {
    if (errorsByField[path]) return;
    errorsByField[path] = `${label} ${feminine ? "مطلوبة" : "مطلوب"}`;
  };

  entries.forEach((entry, idx) => {
    const missing = [];

    const requireAt = (path, label, ok, feminine = false) => {
      if (ok) return;
      missing.push(label);
      add(path, label, feminine);
    };

    const requireField = (field, label, feminine = false) =>
      requireAt(entryPath(idx, field), label, hasText(entry[field]), feminine);

    requireField("researchTitle", "عنوان البحث");
    requireField("researchUrl", "رابط البحث");
    requireField("publishDate", "تاريخ النشر");
    requireField("DOIFactor", "DOI");
    requireField("pageCountFrom", "رقم الصفحة الابتدائية", true);
    requireField("pageCountTo", "رقم الصفحة النهائية", true);

    // الصفحة الابتدائية لازم تكون أصغر من (أو تساوي) الصفحة النهائية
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

    requireField("journalTitle", "عنوان المجلة");
    requireField("journalUrl", "رابط المجلة");
    requireField("journal_ISSN", "رقم المجلة");
    requireField("journalRole", "دور الباحث");
    requireAt(
      entryPath(idx, "impactFactor"),
      "معامل التأثير",
      entry.impactFactor !== null && entry.impactFactor !== undefined,
    );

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

    const financial = entry.financialDetails || {};
    const attachments = getAttachmentsObj(entry.attachments);
    if (typeof financial.isPaidByApplicant !== "boolean") {
      requireAt(
        entryPath(idx, "financialDetails", "isPaidByApplicant"),
        "بيان الجهة المتحملة لرسوم النشر",
        false,
      );
    } else if (financial.isPaidByApplicant) {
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
      requireAt(
        entryPath(idx, "attachments", "declarationFile"),
        "ملف الإقرار",
        false,
      );
    }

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

    const path = entryPath(idx, "researchAuthors");
    errorsByField[path] =
      "مؤلف أو أكثر غير موجودين في قائمة المؤلفين الخاصة بصاحب الطلب";
    errors.push(
      `البحث رقم ${idx + 1}: فيه مؤلفين مش مضافين في قائمة المؤلفين بتاعك (${badHere.length} مؤلف)`,
    );
  });

  return { errors, errorsByField };
};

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
  }
  data.attachments = buildAttachmentsList(application, docs);
  return data;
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

  return Promise.all(
    applications.map((app) =>
      toApiApplication(app, docsByApplication.get(String(app._id)) || []),
    ),
  );
};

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

const unlinkFiles = async (urls) => {
  await Promise.allSettled(urls.map((url) => safeUnlinkByUrl(url)));
};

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

const safeNotify = async (label, fn) => {
  try {
    await fn();
  } catch (err) {
    console.error(`${label}: فشل إرسال الإشعارات`, err.message);
  }
};

const getApplicantName = async (applicantId) => {
  const applicant = await User.findById(applicantId).select("fullName");
  return applicant?.fullName || "مستخدم";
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
      category: {
        $nin: Object.keys(getAttachmentsObj(savedEntry.attachments)),
      },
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
      return abort(400, MSG.INVALID_STATUS);
    }

    const award = await Award.findById(awardId);
    if (!award) return abort(404, MSG.AWARD_NOT_FOUND);
    if (award.status !== "open" && award.status !== "in_progress") {
      return abort(400, MSG.AWARD_NOT_OPEN);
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
      if (errors.length > 0) {
        return abort(400, MSG.INCOMPLETE_PENDING, { errors, errorsByField });
      }
    }

    const authorsCheck = await validateAuthorsBelongTo(entries, applicantId);
    if (authorsCheck.errors.length > 0) {
      return abort(400, MSG.INCOMPLETE_PENDING, {
        errors: authorsCheck.errors,
        errorsByField: authorsCheck.errorsByField,
      });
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
      return fail(res, 409, MSG.ALREADY_APPLIED);
    }
    return handleError(err, res, next);
  }
};

const getApplication = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return fail(res, 400, MSG.INVALID_ID);

    const application = await Application.findById(req.params.id)
      .populate("awardId")
      .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS))
      .populate(judgePopulate(JUDGE_PROFILE_FIELDS));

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
      .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS))
      .populate(judgePopulate(JUDGE_PROFILE_FIELDS))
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
      .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS))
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
      return fail(res, 403, MSG.FORBIDDEN_VIEW_USER);
    }

    const filter = { applicantId: targetUserId };
    if (!isOwner) filter.status = { $ne: STATUS.DRAFT };

    const applications = await Application.find(filter)
      .populate("awardId")
      .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS))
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
    const isReviewer =
      req.user.role === "judge" && isAssignedJudge(application, requesterId);
    const previousStatus = application.status;

    // admin / supervisor / المحكّم المسند يقدروا يعدّلوا في أي حالة
    // (المالك بس هو المقيّد بـ draft/pending)
    const canEditAnyStatus = privileged || isReviewer;

    // مالك أو أدمن/مشرف أو محكم مسند
    if (!isOwner && !privileged && !isReviewer) {
      return abort(403, MSG.FORBIDDEN_EDIT);
    }

    // المحكم المسند مالوش دعوة بالـ draft (مش بيشوفه أصلاً في canViewApplication)
    // امسح البلوك ده لو عايزه يعدّل الـ draft كمان
    if (
      isReviewer &&
      !isOwner &&
      !privileged &&
      previousStatus === STATUS.DRAFT
    ) {
      return abort(403, MSG.FORBIDDEN_EDIT);
    }

    // المالك بس هو اللي يتقيّد بـ draft/pending
    if (
      !canEditAnyStatus &&
      !OWNER_EDITABLE_STATUSES.includes(previousStatus)
    ) {
      return abort(403, MSG.CANNOT_EDIT_AFTER_REVIEW);
    }

    if (requestedStatus === STATUS.DRAFT && previousStatus !== STATUS.DRAFT) {
      return abort(400, MSG.CANNOT_REVERT_DRAFT);
    }

    const isSubmission =
      previousStatus === STATUS.DRAFT && requestedStatus === STATUS.PENDING;
    if (
      requestedStatus &&
      requestedStatus !== previousStatus &&
      !isSubmission
    ) {
      return abort(400, MSG.CANNOT_CHANGE_STATUS_HERE);
    }

    // المحكم المسند مش بيقدّم الطلب (draft→pending) — ده للمالك/الأدمن
    if (isReviewer && !isOwner && !privileged && isSubmission) {
      return abort(403, MSG.FORBIDDEN_EDIT);
    }

    const filesByEntry = groupFilesByEntryIndex(uploadedFiles);
    const restore = Array.isArray(incomingEntries)
      ? await createRestorer(application)
      : null;
    const plan = Array.isArray(incomingEntries)
      ? prepareEntries(application, incomingEntries, filesByEntry)
      : null;

    if (
      plan &&
      !canEditAnyStatus &&
      plan.removedEntries.some((e) => e.status !== ENTRY_STATUS.PENDING)
    ) {
      return abort(400, MSG.CANNOT_DELETE_DECIDED_ENTRY);
    }

    if (plan) {
      application.internationalResearchEvaluation =
        plan.entries.map(toEntryPayload);
    }
    if (requestedStatus) application.status = requestedStatus;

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

    if (application.status === STATUS.PENDING) {
      const { errors, errorsByField } = validatePendingApplicationData(
        application.internationalResearchEvaluation,
      );
      if (errors.length > 0) {
        return abort(400, MSG.INCOMPLETE_PENDING, { errors, errorsByField });
      }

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
        isOwner ? MSG.FORBIDDEN_DELETE_SUBMITTED : MSG.FORBIDDEN_DELETE,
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

const deleteJournalEntry = async (req, res, next) => {
  try {
    if (!isValidId(req.params.journal_ISSN)) {
      return fail(res, 400, MSG.INVALID_ID);
    }
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    const privileged = isPrivileged(req.user.role);
    const isOwner = isOwnerOf(application, getRequesterId(req));
    if (!isOwner && !privileged) {
      return fail(res, 403, MSG.FORBIDDEN_DELETE_ENTRY);
    }

    const entry = application.internationalResearchEvaluation.id(
      req.params.journal_ISSN,
    );
    if (!entry) return fail(res, 404, MSG.ENTRY_NOT_FOUND);

    if (!privileged) {
      if (!OWNER_EDITABLE_STATUSES.includes(application.status)) {
        return fail(res, 403, MSG.CANNOT_DELETE_ENTRY_AFTER_REVIEW);
      }
      if (entry.status !== ENTRY_STATUS.PENDING) {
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
    if (!isValidId(req.params.journal_ISSN)) {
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
      req.params.journal_ISSN,
    );
    if (!entry) return fail(res, 404, MSG.ENTRY_NOT_FOUND);

    const previousStatus = entry.status;
    const newStatus = req.body.status;

    if (!Object.values(ENTRY_STATUS).includes(newStatus)) {
      return fail(res, 400, MSG.INVALID_ENTRY_STATUS);
    }

    entry.status = newStatus;
    entry.rejectionReason =
      newStatus === ENTRY_STATUS.REJECTED ? req.body.reason || null : null;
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
        `الطلب بالفعل في حالة "${STATUS_LABELS[newStatus] || newStatus}"`,
      );
    }
    application.status = newStatus;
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