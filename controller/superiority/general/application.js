const mongoose = require("mongoose");
const Application = require("../../../models/superiority/general/application");
const Evaluation = require("../../../models/superiority/general/evaluation");
const Grades = require("../../../models/superiority/general/grades");
const Attachment = require("../../../models/global/Attachment");
const Award = require("../../../models/global/Award");
const Counter = require("../../../models/global/Counter");
const User = require("../../../models/global/User");
const Author = require("../../../models/global/Author");
const { sendNotificationToUser, sendNotificationToUsers } = require("../../global/notifications");
const {
  getRequestFiles,
  fileToUrl,
  safeUnlinkByUrl,
  deleteMulterFiles,
} = require("../../../utils/files");
const {
  groupResearchFilesByIndex,
  researchAttachmentsFromFiles,
  sanitizeAttachmentKey,
  collectItemFileRefs,
  collectEmbeddedFileUrls,
  mergeItemFiles,
} = require("../../../utils/generalSectorFiles");
const {
  GENERAL_RESEARCH_FILE_CATEGORIES,
} = require("../../../models/superiority/general/researchEntry");
const {
  renameUploadedFiles,
  renameApplicationFiles,
} = require("../../../utils/applicationFileNaming");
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
} = require("../../../utils/academicRefs");
const {
  STATUS,
  SUPERIORITY_STATUS_VALUES,
  AWARD_OPEN_STATUS,
  statusLabel,
  isEditableStatus,
  JUDGES_COUNT,
} = require("../../../utils/applicationStatus");
const { getEffectiveStatus } = require("../../../utils/effectiveStatus");
const { isInvalidPageRange } = require("../../../validators/superiority/generalApplicationValidators");
const { upsertSuggestedGrades } = require("../../../utils/superiority/general/generalSectorGrades");
const { withFieldErrors } = require("../../../utils/fieldErrors");
const {
  SUPERIORITY_REQUIRED_TEXT_FIELDS: REQUIRED_TEXT_FIELDS,
  SUPERIORITY_REQUIRED_ITEM_FILES: REQUIRED_ITEM_FILES,
  HINTS: FORM_HINTS,
  VALIDATION_MODES,
  ADMINISTRATIVE_POSITIONS,
  ADMINISTRATIVE_POSITION_PARENT,
  GLOBAL_ERRORS,
} = require("../../../config/formRules");
const {
  JUDGE_PROGRESS_STATUS,
  JUDGE_PROGRESS_LABELS,
} = require("../../../utils/superiority/general/judgeProgress");

// ───────── 0) دوال عامة ─────────

const PRIVILEGED_ROLES = ["admin", "supervisor"];

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);
const getRequesterId = (req) => String(req.user._id || req.user.id);
const isPrivileged = (role) => PRIVILEGED_ROLES.includes(role);

const isOwnerOf = (application, userId) =>
  String(application.applicantId?._id || application.applicantId) === userId;

const isAssignedJudge = (application, userId) =>
  (application.judgmentIds || []).some((judge) => String(judge?._id || judge) === userId);



// الرد مبيستناش، والفشل بيتسجل بس
const runInBackground = (label, fn) => {
  Promise.resolve()
    .then(fn)
    .catch((err) => console.error(`${label}:`, err?.message));
};

// بيستنى كل الـ promises تخلص وبعدين يرمي أول خطأ (عشان الـ rollback ميتعارضش مع عملية شغالة)
const settleAll = async (promises) => {
  const results = await Promise.allSettled(promises);
  const rejected = results.find((r) => r.status === "rejected");
  if (rejected) throw rejected.reason;
  return results.map((r) => r.value);
};

// ───────── 1) الثوابت والرسائل ─────────

// حقول البحث اللي السيرفر وحده يتحكم فيها
const SERVER_MANAGED_ENTRY_FIELDS = [
  "_id",
  "status",
  "rejectionReason",
  "attachments",
  "createdAt",
  "updatedAt",
  "__v",
];

// الجذور المسموح تتحط عليها ملفات pdf/image، والمقاطع المرفوضة (حماية من prototype pollution)
const ITEM_FILE_ROOTS = new Set(["scientificActivity", "internationalPublishing"]);
const UNSAFE_PATH_SEGMENTS = new Set(["__proto__", "constructor", "prototype"]);

// ───────── 2) دوال صغيرة عامة ─────────

const hasText = (value) => Boolean(value && String(value).trim());
// موجودة فعلًا: نص غير فاضي، أو boolean (حتى false)، أو رقم (حتى 0)
const isFilled = (value) =>
  typeof value === "boolean" || typeof value === "number" || hasText(value);
const refId = (ref) => (ref && typeof ref === "object" && ref._id ? ref._id : ref);

const omit = (obj, keys) =>
  Object.fromEntries(Object.entries(obj || {}).filter(([key]) => !keys.includes(key)));

const warnedOnce = new Set();
const warnOnce = (message, key = message) => {
  if (warnedOnce.has(key)) return;
  warnedOnce.add(key);
  console.warn(`[general-application] ${message}`);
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

const entryPath = (idx, ...rest) =>
  ["internationalResearchEvaluation", String(idx), ...rest].join(".");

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

// ───────── معالجة الأخطاء وجلب الطلب ─────────

// أخطاء البيانات والـ ID بترجع 400، والباقي لـ error middleware
// لو فيه مشكلة بيرد بنفسه ويرجّع null
// ───────── 3) الصلاحيات ─────────

// صاحبه دايمًا | المسودة له بس | الإدارة أي طلب مش مسودة | المحكّم المعيّن عليه
const canViewApplication = (application, user) => {
  const userId = String(user._id || user.id);
  if (isOwnerOf(application, userId)) return true;
  if (application.status === STATUS.DRAFT) return false;
  if (isPrivileged(user.role)) return true;
  if (user.role === "judge") return isAssignedJudge(application, userId);
  return false;
};

// المحكّم ميشوفش باقي المحكمين ولا تقييماتهم ولا المتوسط النهائي
const hidePeerJudgesForJudge = (data, user) => {
  if (!data || !user || user.role !== "judge") return data;
  const myId = String(user._id || user.id);
  const isMe = (judge) => String(judge?._id || judge) === myId;

  if (Array.isArray(data.judgmentIds)) data.judgmentIds = data.judgmentIds.filter(isMe);
  if (Array.isArray(data.judgmentsBy)) data.judgmentsBy = data.judgmentsBy.filter(isMe);
  if (Array.isArray(data.judgeProgress)) {
    data.judgeProgress = data.judgeProgress.filter((item) => isMe(item?.judgeId));
  }
  delete data.finalAvgScore;
  return data;
};

// ───────── 4) الجائزة والرقم المرجعي ─────────

// withTitles: عناوين النوع والفئة (للرقم المرجعي بس)
// .exec() ضروري: من غيره الـ Query بيتنفّذ مرتين (catch ثم await) ويرمي "Query was already executed"
const getAward = (awardId, { withTitles = false } = {}) => {
  const query = Award.findById(awardId).select("status title category type");
  if (withTitles) query.populate("type", "title").populate("category", "title");
  return query.lean().exec();
};

const referenceArgs = (award) => ({
  prizeTitle: award?.type?.title,
  categoryTitle: award?.category?.title,
});

// توحيد الكتابة (ى/ي، ة/ه، مسافات) عشان اختلاف الإملاء ميضيّعش البادئة
const normalizeArabic = (value) =>
  String(value || "")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ")
    .trim();

const normalizeKeys = (map) =>
  Object.fromEntries(Object.entries(map).map(([key, value]) => [normalizeArabic(key), value]));

// بادئة لكل جائزة/فئة + عدّاد ذرّي منفصل لكل فئة (مثال: تفوق + علوم تطبيقية = SGA)
const PRIZE_PREFIX = normalizeKeys({
  "جائزة الجامعة التقديرية": "A",
  "جائزة الجامعة التشجيعية": "E",
  "جائزة الجامعة للتفوق": "S",
  "جائزة مساهمة تكليف النشر العلمى": "SP",
});
const SECTOR_PREFIX = normalizeKeys({
  "العلوم والبحث العلمى التطبيقى": "GA",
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

// بيعيد تسمية ملفات الطلب بالرقم المرجعي ويحدّث الروابط في المستند (من غير save)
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
      "scientificActivity",
      "internationalPublishing",
    ]) {
      application.set(field, updated[field]);
      application.markModified(field);
    }
    return true;
  } catch (err) {
    // فشل إعادة التسمية مش بيوقف حفظ الطلب
    console.error("renameApplicationFiles failed:", err.message);
    return false;
  }
};

// رقم مرجعي (save أولًا عشان الرقم ميضيعش) ثم إعادة تسمية الملفات + save تانية
const issueReferenceCode = async (application, award) => {
  application.referenceCode = await nextReferenceCode(referenceArgs(award));
  await application.save({ validateModifiedOnly: true });

  const renamed = await renameApplicationFilesWithCode(application);
  if (!renamed) return;

  try {
    await application.save({ validateModifiedOnly: true });
  } catch (err) {
    // الملفات اتغير اسمها على الـ disk لكن الروابط الجديدة متحفظتش
    console.error(
      `issueReferenceCode: فشل حفظ روابط الملفات بعد إعادة التسمية (${application._id}):`,
      err.message,
    );
    throw err;
  }
};

// ───────── 5) الملفات (على الـ disk، في الخلفية) ─────────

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

// ───────── 6) تجهيز الرد للفرونت ─────────

const getAttachmentDocs = (applicationIds) =>
  Attachment.find({ applicationId: { $in: applicationIds } }).lean();

// قائمة المرفقات الموحّدة: ملفات الأبحاث (research) + ملفات العناصر (item)
const buildAttachmentsList = (application, attachmentDocs) => {
  const entries = application.internationalResearchEvaluation || [];
  const entryIndexById = new Map(entries.map((entry, idx) => [String(entry._id), idx]));
  const entryTitleById = new Map(
    entries.map((entry) => [String(entry._id), entry.researchTitle || null]),
  );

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

// بيضيف الحالة الفعلية والمرفقات على object عادي
const shapeApplication = (data, attachmentDocs, viewer) => {
  for (const entry of data.internationalResearchEvaluation || []) {
    entry.attachments = getAttachmentsObj(entry.attachments);
    // مقدّم الطلب يظهر أول المؤلفين دائمًا، وأي نسخة مرسلة منه تُستبعد.
    withApplicantFirst(entry, data.applicantId);
  }
  withProgressLabels(data);
  data.effectiveStatus = getEffectiveStatus(data);
  data.attachments = buildAttachmentsList(data, attachmentDocs);
  return hidePeerJudgesForJudge(data, viewer);
};

// فشل المؤلفين القدام متسامح، المتقدم لأ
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

// الـ populate والمرفقات بيشتغلوا مع بعض
const toApiApplication = async (application, attachmentDocs, viewer) => {
  const [docs] = await Promise.all([
    attachmentDocs ?? getAttachmentDocs([application._id]),
    populateRefs(application),
  ]);
  return shapeApplication(application.toObject({ flattenMaps: true }), docs, viewer);
};

// query واحدة للمرفقات لكل القائمة
const toApiApplications = async (applications, viewer) => {
  if (applications.length === 0) return [];

  const docs = await getAttachmentDocs(applications.map((app) => app._id));
  const docsByApplication = new Map();
  for (const doc of docs) {
    const key = String(doc.applicationId);
    if (!docsByApplication.has(key)) docsByApplication.set(key, []);
    docsByApplication.get(key).push(doc);
  }

  // GET متسامح: السجل اللي مينفعش يتبني بيتخطى بدل ما يرجّع 500
  const list = [];
  for (const app of applications) {
    try {
      const plain =
        typeof app.toObject === "function" ? app.toObject({ flattenMaps: true }) : app;
      list.push(shapeApplication(plain, docsByApplication.get(String(app._id)) || [], viewer));
    } catch (err) {
      console.error("general-application toApiApplications:", String(app._id), err?.message);
    }
  }
  return list;
};

const listApplications = (filter, { withJudges = false } = {}) => {
  const query = Application.find(filter)
    .populate("awardId")
    .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS));
  if (withJudges) query.populate(judgePopulate(JUDGE_PROFILE_FIELDS));
  return query.populate(researchAuthorsPopulate()).sort({ createdAt: -1 }).lean();
};

// ───────── 7) الإشعارات (في الخلفية على نسخة خفيفة من الطلب) ─────────

// بنسجّل الحقول قبل أي populate عشان الإشعار ميتأثرش بتوقيته
const briefOf = (application) => ({
  _id: application._id,
  applicantId: refId(application.applicantId),
  awardId: refId(application.awardId),
  statusReason: application.statusReason,
});

const notifyInBackground = (label, fn) =>
  runInBackground(`${label}: فشل إرسال الإشعارات`, fn);

const getApplicantName = async (applicantId) => {
  const applicant = await User.findById(applicantId).select("fullName").lean();
  return applicant?.fullName || "مستخدم";
};

const notifyAdmins = async (payload) => {
  const admins = await User.find({ role: "admin", isActive: true }).select("_id").lean();
  await sendNotificationToUsers({ ...payload, userIds: admins.map((admin) => admin._id) });
};

const adminApplicationNotice = (application, award) => ({
  category: refId(award?.category),
  type: refId(award?.type),
  awardId: application.awardId,
  link: `admin/applications/${application._id}?mode=view`,
});

const notifyAdminsOfNewApplication = async (application, award) => {
  const applicantName = await getApplicantName(application.applicantId);
  await notifyAdmins({
    title: "طلب تقديم جديد",
    message: `قام ${applicantName} بتقديم طلب جديد على جائزة "${award?.title || ""}"`,
    notificationType: "NEW_APPLICATION",
    ...adminApplicationNotice(application, award),
  });
};

const notifyAdminsOfAddedEntries = async (application, award, count) => {
  const applicantName = await getApplicantName(application.applicantId);
  const label = count === 1 ? "بحث جديد" : `${count} أبحاث جديدة`;
  await notifyAdmins({
    title: "بحث جديد على طلب سابق",
    message: `قام ${applicantName} بإضافة ${label} على طلبه المُقدَّم على جائزة "${award?.title || ""}"`,
    notificationType: "APPLICATION_ENTRY_ADDED",
    ...adminApplicationNotice(application, award),
  });
};

const notifyApplicantOfStatusChange = async (application, award, newStatus) => {
  const reasonSuffix = application.statusReason ? ` — السبب: ${application.statusReason}` : "";
  await sendNotificationToUser({
    userId: application.applicantId,
    title: "تحديث حالة طلبك",
    message: `تم تغيير حالة طلبك على جائزة "${award?.title || ""}" إلى "${statusLabel(newStatus)}"${reasonSuffix}`,
    notificationType: "APPLICATION_STATUS_CHANGED",
    category: refId(award?.category),
    type: refId(award?.type),
    awardId: application.awardId,
    link: "applicant/my-applications",
  });
};

// الدرجات المقترحة بيانات مشتقّة: فشلها مبيأثرش على الطلب
const saveSuggestedGrades = async (application) => {
  try {
    await upsertSuggestedGrades(application);
  } catch (err) {
    console.error("saveSuggestedGrades failed:", err.message);
  }
};

// ───────── 8) فحص البيانات ─────────

// draft: صيغة بس | submit: كل القواعد (VALIDATION_MODES في config/formRules.js)
const validationModeFor = (status) => (status === STATUS.DRAFT ? "draft" : "submit");

// نوع النشاط «مناصب إدارية» لازم يكون معاه منصب من القائمة المسموحة
const validateAdministrativePositions = (scientificActivity) => {
  const errors = [];
  const errorsByField = {};
  const activities = scientificActivity?.communityActivities;
  if (!Array.isArray(activities)) return { errors, errorsByField };

  activities.forEach((activity, idx) => {
    const titles = Array.isArray(activity?.title) ? activity.title : [];
    if (!titles.includes(ADMINISTRATIVE_POSITION_PARENT)) return;

    const position = String(activity?.administrativePosition || "").trim();
    if (position && ADMINISTRATIVE_POSITIONS.includes(position)) return;

    const path = `scientificActivity.communityActivities.${idx}.administrativePosition`;
    const message = "لازم تختار المنصب الإداري من القائمة";
    errorsByField[path] = message;
    errors.push({
      code: "ADMINISTRATIVE_POSITION_REQUIRED",
      field: path,
      message,
      hint: FORM_HINTS.administrativePosition,
    });
  });

  return { errors, errorsByField };
};

const validatePendingApplicationData = (rawEntries, { mode = "submit" } = {}) => {
  const entries = Array.isArray(rawEntries) ? rawEntries : [];
  const { requireRequiredFields } = VALIDATION_MODES[mode] || VALIDATION_MODES.submit;

  if (requireRequiredFields && entries.length === 0) {
    const field = "internationalResearchEvaluation";
    const message = "يجب إضافة بحث واحد على الأقل";
    return {
      errors: [
        {
          code: "AT_LEAST_ONE_ENTRY",
          field,
          message,
          hint: "يُرجى إضافة بحث واحد على الأقل قبل تقديم الطلب.",
        },
      ],
      errorsByField: { [field]: message },
    };
  }

  const errors = [];
  const errorsByField = {};

  entries.forEach((entry, idx) => {
    const missing = [];
    const requireAt = (path, label, valid, feminine = false, hint) => {
      if (valid) return;
      const message = `${label} ${feminine ? "مطلوبة" : "مطلوب"}`;
      missing.push(label);
      if (!errorsByField[path]) {
        errorsByField[path] = message;
        errors.push({
          code: "FIELD_REQUIRED",
          field: path,
          message,
          hint: hint || `أدخل ${label} ثم أعد المحاولة.`,
        });
      }
    };

    if (requireRequiredFields) {
      for (const [field, label, feminine] of REQUIRED_TEXT_FIELDS) {
        requireAt(
          entryPath(idx, field),
          label,
          isFilled(entry[field]),
          feminine,
          FORM_HINTS[field],
        );
      }
    }

    // فحص الصيغة في كل الأوضاع
    if (isInvalidPageRange(entry.pageCountFrom, entry.pageCountTo)) {
      const path = entryPath(idx, "pageCountTo");
      errorsByField[path] = GLOBAL_ERRORS.INVALID_PAGE_RANGE.message;
      errors.push({
        code: "INVALID_PAGE_RANGE",
        field: path,
        message: GLOBAL_ERRORS.INVALID_PAGE_RANGE.message,
        hint: "يُرجى التأكد من أن رقم الصفحة الابتدائية لا يتجاوز رقم الصفحة النهائية.",
      });
    }

    if (requireRequiredFields) {
      requireAt(
        entryPath(idx, "researchAuthors"),
        "مؤلف واحد على الأقل",
        Array.isArray(entry.researchAuthors) && entry.researchAuthors.length > 0,
        true,
        FORM_HINTS.researchAuthors,
      );
      requireAt(
        entryPath(idx, "impactFactor"),
        "معامل التأثير",
        entry.impactFactor !== null && entry.impactFactor !== undefined,
        false,
        FORM_HINTS.impactFactor,
      );

      if (entry.wosClassification?.active) {
        requireAt(
          entryPath(idx, "wosClassification", "wosQuartile"),
          "تصنيف WOS",
          hasText(entry.wosClassification.wosQuartile),
          false,
          FORM_HINTS.wosQuartile,
        );
      }
    }

    if (missing.length > 0) {
      errors.push({
        code: "ENTRY_INCOMPLETE",
        field: `internationalResearchEvaluation.${idx}`,
        message: `البحث رقم ${idx + 1}: الحقول التالية ناقصة — ${missing.join("، ")}`,
        hint: "يُرجى مراجعة الحقول المعلّمة بالأحمر في هذا البحث.",
      });
    }
  });

  return { errors, errorsByField };
};

const ITEM_FILE_FIELDS = ["pdf", "image"];
const hasItemFile = (item) => ITEM_FILE_FIELDS.some((field) => hasText(item?.[field]));

const requiredFileMessage = (label) => `يُرجى رفع ملف إثبات لبند «${label}».`;

/*
 * عند التقديم كل بند مفعّل وليه ملف إثبات لازم يكون معاه ملف (القائمة في config/formRules.js).
 * المؤلفات العلمية: مفعّلة بوجود العنصر. النشر الدولي: مفعّل لو h-index أو الاقتباسات > 0.
 * الأنشطة المجتمعية والأبحاث العلمية مالهمش إلزام.
 */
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

const communityEntriesFromLegacyPositions = (positions) =>
  (Array.isArray(positions) ? positions : [])
    .map((position) => {
      const entry = {};
      const titles = normalizeTitleList(position?.title);
      if (titles.length > 0) entry.title = titles;
      if (hasText(position?.pdf)) entry.pdf = String(position.pdf).trim();
      return entry;
    })
    .filter((entry) => entry.title || entry.pdf);

const appendCommunityEntries = (scientificActivity, entries) => {
  if (entries.length === 0) return;
  scientificActivity.communityActivities = [
    ...(Array.isArray(scientificActivity.communityActivities)
      ? scientificActivity.communityActivities
      : []),
    ...entries,
  ];
};

// توافق مع الفرونت القديم: المناصب الإدارية بتتحوّل لأنشطة مجتمعية
const absorbLegacyAdministrativePositions = (scientificActivity) => {
  if (!scientificActivity || typeof scientificActivity !== "object") return;
  appendCommunityEntries(
    scientificActivity,
    communityEntriesFromLegacyPositions(scientificActivity.administrativePositions),
  );
  delete scientificActivity.administrativePositions;
};

// نفس التحويل للمناصب المخزّنة في طلب قديم قبل الحفظ
const absorbStoredAdministrativePositions = (application, scientificActivity) => {
  if (!scientificActivity) return;
  appendCommunityEntries(
    scientificActivity,
    communityEntriesFromLegacyPositions(application.scientificActivity?.administrativePositions),
  );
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

// بيحافظ على تقدّم المحكّمين الحاليين، ويضيف الجديد، ويشيل اللي اتشالوا
const syncJudgeProgress = (application, judgeIds) => {
  const previous = new Map(
    (application.judgeProgress || []).map((item) => [
      String(item.judgeId?._id || item.judgeId),
      item,
    ]),
  );
  application.judgeProgress = judgeIds.map(
    (judgeId) => previous.get(String(judgeId)) || defaultJudgeProgress(judgeId),
  );
};

// كل المؤلفين لازم يكونوا من قائمة مؤلفين صاحب الطلب
const validateAuthorsBelongTo = async (entries, applicantId, applicantUser) => {
  const errors = [];
  const errorsByField = {};

  // صف مقدّم الطلب (isApplicant / User id) ليس مؤلفًا محفوظًا؛ يُضاف أولًا وقت القراءة فقط.
  dropApplicantFromAuthors(entries, applicantId, applicantUser);

  const referencedIds = new Set();
  for (const entry of entries) {
    for (const authorId of entry.researchAuthors || []) {
      const value = String(authorId || "").trim();
      if (value) referencedIds.add(value);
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

  const missing = new Set([...referencedIds].filter((id) => !owned.has(id)));
  if (missing.size === 0) return { errors, errorsByField };

  entries.forEach((entry, idx) => {
    const hasMissing = (entry.researchAuthors || []).some((authorId) =>
      missing.has(String(authorId || "").trim()),
    );
    if (!hasMissing) return;

    const field = entryPath(idx, "researchAuthors");
    errorsByField[field] = GLOBAL_ERRORS.AUTHOR_NOT_OWNED.message;
    errors.push({
      code: "AUTHOR_NOT_OWNED",
      field,
      message: GLOBAL_ERRORS.AUTHOR_NOT_OWNED.message,
      hint: "يُرجى إضافة المؤلف إلى قائمتك أولًا ثم اختياره من القائمة.",
    });
  });

  return { errors, errorsByField };
};

// ───────── 9) ملفات عناصر الأنشطة (pdf__ / image__) ─────────

// بيحط روابط الملفات المرفوعة جوه الـ body ويرجّع الروابط المستخدمة
const applyItemFiles = (body, uploadedFiles) => {
  const usedUrls = new Set();

  for (const file of uploadedFiles) {
    const match = /^(pdf|image)__(.+)$/.exec(file.fieldname);
    if (!match) continue;
    const [, field, path] = match;

    const segments = splitPath(path);
    if (!ITEM_FILE_ROOTS.has(segments[0])) continue;
    if (segments.some((segment) => UNSAFE_PATH_SEGMENTS.has(segment))) continue;

    const url = fileToUrl(file);
    const current = getByPath(body, path);

    if (current && typeof current === "object") {
      current[field] = url;
      usedUrls.add(url);
      continue;
    }

    if (isIndexSegment(segments[segments.length - 1])) continue;

    setByPath(body, path, { [field]: url });
    usedUrls.add(url);
  }

  return usedUrls;
};

// بيظبّط مستندات Attachment لعناصر الأنشطة، ويرجّع الروابط اللي لازم تتمسح من الـ disk
const syncItemAttachmentDocs = async (application, uploadedFiles, uploadedBy, { isNew = false } = {}) => {
const data = application.toObject({ flattenMaps: true });
  const refs = collectItemFileRefs(data.scientificActivity, data.internationalPublishing);

  const uploadedByUrl = new Map(uploadedFiles.map((file) => [fileToUrl(file), file]));
  const existing = isNew
    ? []
    : await Attachment.find({ applicationId: application._id, journalEntryId: null }).lean();

  // لو العنصر لسه من غير _id بنستخدم الرابط كهوية بديلة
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
    if (expectedKeys.has(keyOf(att))) continue;
    urlsToUnlink.push(att.url);
    operations.push({ deleteOne: { filter: { _id: att._id } } });
  }

  if (operations.length > 0) await Attachment.bulkWrite(operations);
  return urlsToUnlink;
};

// ───────── 10) مرفقات الأبحاث وخطة التعديل ─────────

// نسخة احتياطية من الطلب والمرفقات قبل التعديل + دالة استرجاع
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
      for (const field of [
        "internationalResearchEvaluation",
        "internationalPublishing",
        "scientificActivity",
      ]) {
        application[field] = appSnapshot[field];
        application.markModified(field);
      }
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
 *  - معاه _id موجود: يتربط بنظيره | من غير _id: يتربط بالقديم في نفس الترتيب
 *  - ملوش نظير: جديد (isNew) | قديم ملوش نظير: محذوف (removedEntries)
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

    // مفتاح "remove" بيتقبل منسّف (بدون نقطة) أو بالاسم الخام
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

/*
 * بيزامن Attachment collection مع entry.attachments (المصدر الأساسي):
 *  - كل ملف ليه document (upsert)
 *  - document فئته مبقتش موجودة بيتمسح، ومرفقات الأبحاث المحذوفة كمان
 */
const syncResearchAttachmentsFromEntries = async (
  application,
  uploadedFiles,
  uploadedBy,
  removedEntries = [],
) => {
  const filesByUrl = new Map(uploadedFiles.map((f) => [fileToUrl(f), f]));
  const operations = [];
  const staleFilters = [];

  for (const entry of application.internationalResearchEvaluation) {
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
      // ملف قديم مش مرفوع في الطلب ده: اسم ونوع افتراضيين عند الإنشاء بس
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

// ───────── 11) إنشاء وتعديل وحذف الطلب ─────────

// لو الـ rollback نفسه فشل بنسجّل ده عشان يتنضّف يدويًا
const rollbackApplication = async (applicationId) => {
  const results = await Promise.allSettled([
    Application.deleteOne({ _id: applicationId }),
    Attachment.deleteMany({ applicationId }),
  ]);
  results.forEach((result) => {
    if (result.status === "rejected") {
      console.error(
        `rollbackApplication: فشل التنظيف (${applicationId}):`,
        result.reason?.message,
      );
    }
  });
};

const createApplication = async (req, res, next) => {
  const uploadedFiles = getRequestFiles(req);
  let application = null;
  let persisted = false;

    try {
    const { awardId, internationalResearchEvaluation } = req.body;
    const status = req.body.status || STATUS.DRAFT;
    const isPending = status === STATUS.PENDING;
    const applicantId = getRequesterId(req);

    if (!isValidId(awardId)) {
      discardUploadsLater(uploadedFiles);
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    if (![STATUS.DRAFT, STATUS.PENDING].includes(status)) {
      discardUploadsLater(uploadedFiles);
      return res.status(400).json({ success: false, code: "INVALID_STATUS", ...GLOBAL_ERRORS.INVALID_STATUS });
    }

    // الجائزة بتتجلب بالتوازي مع تجهيز الملفات (عناوين النوع والفئة للتقديم بس)
    const awardPromise = getAward(awardId, { withTitles: isPending });
    awardPromise.catch(() => {});

    await renameUploadedFiles(uploadedFiles);
    const filesByEntry = groupResearchFilesByIndex(uploadedFiles, GENERAL_RESEARCH_FILE_CATEGORIES);
    const itemUsedUrls = applyItemFiles(req.body, uploadedFiles);

    // لازم بعد applyItemFiles: ممكن تنشئ العنصر لو مش موجود في الـ body
    const { internationalPublishing, scientificActivity } = req.body;
    absorbLegacyAdministrativePositions(scientificActivity);

    const entries = (
      Array.isArray(internationalResearchEvaluation) ? internationalResearchEvaluation : []
    ).map((entry, idx) => ({
      ...omit(entry, SERVER_MANAGED_ENTRY_FIELDS),
      attachments: researchAttachmentsFromFiles(filesByEntry.get(idx)),
    }));

    const award = await awardPromise;
    if (!award) {
      discardUploadsLater(uploadedFiles);
      return res.status(404).json({ success: false, code: "AWARD_NOT_FOUND", ...GLOBAL_ERRORS.AWARD_NOT_FOUND });
    }
    if (award.status !== AWARD_OPEN_STATUS) {
      discardUploadsLater(uploadedFiles);
      return res.status(400).json({ success: false, code: "AWARD_NOT_OPEN", ...GLOBAL_ERRORS.AWARD_NOT_OPEN });
    }

    const validationChecks = [
      validatePendingApplicationData(entries, { mode: validationModeFor(status) }),
    ];
    if (isPending) {
      validationChecks.push(
        validateRequiredActivityFiles(scientificActivity, internationalPublishing),
        validateAdministrativePositions(scientificActivity),
      );
    }
    const validation = mergeValidationResults(...validationChecks);
    if (validation.errors.length > 0) {
      discardUploadsLater(uploadedFiles);
      return res.status(400).json({ success: false, code: "INCOMPLETE_PENDING", ...GLOBAL_ERRORS.INCOMPLETE_PENDING, ...withFieldErrors({
        ...validation,
      }) });
    }

    // استبعاد صف المتقدم بعد فحص الحقول المطلوبة وقبل فحص الملكية.
    const entriesForAuthorsCheck = entries.map((entry) => ({
      ...entry,
      researchAuthors: stripApplicantAuthors(entry.researchAuthors, applicantId, req.user),
    }));

    const authorsCheck = await validateAuthorsBelongTo(
      entriesForAuthorsCheck,
      applicantId,
      req.user,
    );
    if (authorsCheck.errors.length > 0) {
      discardUploadsLater(uploadedFiles);
      return res.status(400).json({ success: false, code: "INCOMPLETE_PENDING", ...GLOBAL_ERRORS.INCOMPLETE_PENDING, ...withFieldErrors(authorsCheck) });
    }

    application = new Application({
      referenceCode: null,
      awardId,
      applicantId,
      status,
      statusHistory: isPending
        ? [{ from: STATUS.DRAFT, to: STATUS.PENDING, changedBy: applicantId }]
        : [],
      internationalPublishing,
      scientificActivity,
      internationalResearchEvaluation: entriesForAuthorsCheck,
    });
    await application.save();
    persisted = true;

    await settleAll([
      syncResearchAttachmentsFromEntries(application, uploadedFiles, applicantId),
      uploadedFiles.length > 0
        ? syncItemAttachmentDocs(application, uploadedFiles, applicantId, { isNew: true })
        : null,
    ]);

    // الرقم المرجعي بعد ما كل حاجة تنجح (عشان مفيش أرقام ضايعة)
    if (isPending) await issueReferenceCode(application, award);

    discardUnusedUploads(
      uploadedFiles,
      new Set([
        ...itemUsedUrls,
        ...entriesForAuthorsCheck.flatMap((e) => Object.values(e.attachments)),
      ]),
    );
    runInBackground("saveSuggestedGrades", () => saveSuggestedGrades(application));

    if (isPending) {
      const brief = briefOf(application);
      notifyInBackground("createApplication", () => notifyAdminsOfNewApplication(brief, award));
    }

    return res.status(201).json({ success: true, data: await toApiApplication(application, undefined, req.user) });
  } catch (err) {
    // أي فشل بعد الحفظ: نمسح الطلب ومرفقاته
    if (persisted) await rollbackApplication(application._id);
    discardUploadsLater(uploadedFiles);
    return next(err);
  }
};

const updateApplication = async (req, res, next) => {
  const uploadedFiles = getRequestFiles(req);
  const application = req._existingApplication;

    // الـ middleware اللي قبلنا لازم يكون حمّل الطلب
  if (!application) {
    discardUploadsLater(uploadedFiles);
    return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
  }

  try {
    const { status: requestedStatus, internationalResearchEvaluation: incomingEntries } = req.body;
    const requesterId = getRequesterId(req);
    const privileged = isPrivileged(req.user.role);
    const isOwner = isOwnerOf(application, requesterId);
    const isReviewer = req.user.role === "judge" && isAssignedJudge(application, requesterId);
    const previousStatus = application.status;

    const canEditAnyStatus = privileged || isReviewer;
    const isSubmission = previousStatus === STATUS.DRAFT && requestedStatus === STATUS.PENDING;

    // --- الصلاحيات ---
    if (!isOwner && !canEditAnyStatus) {
      discardUploadsLater(uploadedFiles);
      return res.status(403).json({ success: false, code: "FORBIDDEN_EDIT", ...GLOBAL_ERRORS.FORBIDDEN_EDIT });
    }

    // المسودة والتقديم لصاحب الطلب فقط
    if (previousStatus === STATUS.DRAFT && !isOwner) {
      discardUploadsLater(uploadedFiles);
      return res.status(403).json({ success: false, code: "FORBIDDEN_EDIT", ...GLOBAL_ERRORS.FORBIDDEN_EDIT });
    }

    if (!canEditAnyStatus && !isEditableStatus(previousStatus)) {
      discardUploadsLater(uploadedFiles);
      return res.status(403).json({ success: false, code: "CANNOT_EDIT_AFTER_REVIEW", ...GLOBAL_ERRORS.CANNOT_EDIT_AFTER_REVIEW });
    }

    // --- الحالة ---
    if (requestedStatus === STATUS.DRAFT && previousStatus !== STATUS.DRAFT) {
      discardUploadsLater(uploadedFiles);
      return res.status(400).json({ success: false, code: "CANNOT_REVERT_DRAFT", ...GLOBAL_ERRORS.CANNOT_REVERT_DRAFT });
    }
    if (requestedStatus && requestedStatus !== previousStatus && !isSubmission) {
      discardUploadsLater(uploadedFiles);
      return res.status(400).json({ success: false, code: "CANNOT_CHANGE_STATUS_HERE", ...GLOBAL_ERRORS.CANNOT_CHANGE_STATUS_HERE });
    }

    // الجائزة بتتجلب بالتوازي مع تجهيز الملفات (للتقديم بس)
    let awardPromise = null;
    if (isSubmission) {
      awardPromise = getAward(application.awardId, { withTitles: true });
      awardPromise.catch(() => {});
    }

    // --- خطة التعديل ---
    await renameUploadedFiles(uploadedFiles);
    const filesByEntry = groupResearchFilesByIndex(uploadedFiles, GENERAL_RESEARCH_FILE_CATEGORIES);
    const itemUsedUrls = applyItemFiles(req.body, uploadedFiles);

    let award = null;
    if (awardPromise) {
      award = await awardPromise;
      if (!award) {
        discardUploadsLater(uploadedFiles);
        return res.status(404).json({ success: false, code: "AWARD_NOT_FOUND", ...GLOBAL_ERRORS.AWARD_NOT_FOUND });
      }
      if (award.status !== AWARD_OPEN_STATUS) {
        discardUploadsLater(uploadedFiles);
        return res.status(400).json({ success: false, code: "AWARD_NOT_OPEN", ...GLOBAL_ERRORS.AWARD_NOT_OPEN });
      }
    }

    const incomingAdministrativePositions = Array.isArray(
      req.body.scientificActivity?.administrativePositions,
    )
      ? req.body.scientificActivity.administrativePositions
      : [];
    absorbLegacyAdministrativePositions(req.body.scientificActivity);
    if (req.body.scientificActivity && incomingAdministrativePositions.length === 0) {
      absorbStoredAdministrativePositions(application, req.body.scientificActivity);
    }
    const hasEntries = Array.isArray(incomingEntries);
    const touchesItems =
      req.body.internationalPublishing !== undefined || req.body.scientificActivity !== undefined;

    const restore = hasEntries || touchesItems ? createRestorer(application) : null;
    const plan = hasEntries ? prepareEntries(application, incomingEntries, filesByEntry) : null;

    // --- تطبيق التعديلات في الذاكرة ---
    if (plan) application.internationalResearchEvaluation = plan.entries.map(toEntryPayload);

    for (const field of ["internationalPublishing", "scientificActivity"]) {
      if (req.body[field] === undefined) continue;
      mergeItemFiles(application[field]?.toObject?.() ?? application[field], req.body[field]);
      application[field] = req.body[field];
    }

    if (requestedStatus) application.status = requestedStatus;
    if (isSubmission) {
      application.statusHistory.push({
        from: STATUS.DRAFT,
        to: STATUS.PENDING,
        changedBy: requesterId,
      });
    }

    // --- فحوصات البيانات ---
    // فحص الملكية على نسخة مستبعد منها صف المتقدم، مع إبقاء الأصل حتى
    // ينتهي فحص الحقول المطلوبة (المتقدم يُحسب كأول مؤلف).
    let entriesForAuthorsCheck = null;
    if (hasEntries || isSubmission) {
      entriesForAuthorsCheck = application.internationalResearchEvaluation.map((entry) => ({
        ...(typeof entry.toObject === "function" ? entry.toObject() : entry),
        researchAuthors: stripApplicantAuthors(
          entry.researchAuthors,
          application.applicantId,
          req.user,
        ),
      }));
      const authorsCheck = await validateAuthorsBelongTo(
        entriesForAuthorsCheck,
        application.applicantId,
        req.user,
      );
      if (authorsCheck.errors.length > 0) {
        discardUploadsLater(uploadedFiles);
        return res.status(400).json({ success: false, code: "INCOMPLETE_PENDING", ...GLOBAL_ERRORS.INCOMPLETE_PENDING, ...withFieldErrors({ ...authorsCheck }) });
      }
    }

    const validationMode = validationModeFor(application.status);
    const checks = [
      validatePendingApplicationData(application.internationalResearchEvaluation, {
        mode: validationMode,
      }),
    ];
    if (validationMode === "submit" && (touchesItems || isSubmission)) {
      checks.push(
        validateRequiredActivityFiles(
          application.scientificActivity,
          application.internationalPublishing,
        ),
        validateAdministrativePositions(application.scientificActivity),
      );
    }
    const validation = mergeValidationResults(...checks);
    if (validation.errors.length > 0) {
      discardUploadsLater(uploadedFiles);
      return res.status(400).json({ success: false, code: "INCOMPLETE_PENDING", ...GLOBAL_ERRORS.INCOMPLETE_PENDING, ...withFieldErrors({
        ...validation,
      }) });
    }

    // بعد نجاح فحص الحقول المطلوبة: استبعاد صف المتقدم قبل الحفظ.
    if (entriesForAuthorsCheck) {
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

    await application.save();

    // --- المرفقات والرقم المرجعي (ولو فشلت نرجّع النسخة الاحتياطية) ---
    let itemUrlsToUnlink = [];
    try {
      const researchSync =
        plan || isSubmission
          ? syncResearchAttachmentsFromEntries(
              application,
              uploadedFiles,
              requesterId,
              plan?.removedEntries || [],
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

    unlinkFilesLater([...(plan?.filesToDelete || []), ...itemUrlsToUnlink]);
    discardUnusedUploads(
      uploadedFiles,
      new Set([
        ...itemUsedUrls,
        ...(plan ? plan.entries.flatMap((e) => Object.values(e.finalAttachments)) : []),
      ]),
    );
    runInBackground("saveSuggestedGrades", () => saveSuggestedGrades(application));

    // --- إشعار الأدمن (لو المالك قدّم أو أضاف أبحاث بعد التقديم) ---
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

    return res.status(200).json({ success: true, data: await toApiApplication(application, undefined, req.user) });
  } catch (err) {
    discardUploadsLater(uploadedFiles);
    return next(err);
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

    const isOwner = isOwnerOf(application, getRequesterId(req));
    const privileged = isPrivileged(req.user.role);
    if (!isOwner && !privileged) return res.status(403).json({ success: false, code: "FORBIDDEN_DELETE", ...GLOBAL_ERRORS.FORBIDDEN_DELETE });
    if (isOwner && !privileged && application.status !== STATUS.DRAFT) {
      return res.status(403).json({ success: false, code: "FORBIDDEN_DELETE_SUBMITTED", ...GLOBAL_ERRORS.FORBIDDEN_DELETE_SUBMITTED });
    }

    const attachments = await Attachment.find({ applicationId: application._id }).lean();

    const urlsToDelete = new Set(
      [
        ...attachments.map((att) => att.url),
        ...application.internationalResearchEvaluation.flatMap((entry) =>
          Object.values(getAttachmentsObj(entry.attachments)),
        ),
        ...collectEmbeddedFileUrls(application.toObject({ flattenMaps: true })),
      ].filter(Boolean),
    );

    await application.deleteOne();

    runInBackground("deleteApplication: فشل تنظيف المرفقات", () =>
      Attachment.deleteMany({ applicationId: application._id }),
    );
    runInBackground("deleteApplication: فشل تنظيف الدرجات", () =>
      Grades.deleteMany({ application: application._id }),
    );
    runInBackground("deleteApplication: فشل تنظيف التقييمات", () =>
      Evaluation.deleteMany({ application: application._id }),
    );
    unlinkFilesLater([...urlsToDelete]);

    return res.status(200).json({ success: true, ...{ message: "تم حذف الطلب وكل الملفات المرتبطة به" }, data: undefined });
  } catch (err) {
    return next(err);
  }
};

const deleteResearchEntry = async (req, res, next) => {
  try {
    if (!isValidId(req.params.research_id)) return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });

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

    const entry = application.internationalResearchEvaluation.id(req.params.research_id);
    if (!entry) return res.status(404).json({ success: false, code: "ENTRY_NOT_FOUND", ...GLOBAL_ERRORS.ENTRY_NOT_FOUND });

    if (!privileged && !isEditableStatus(application.status)) {
      return res.status(403).json({ success: false, code: "CANNOT_DELETE_ENTRY_AFTER_REVIEW", ...GLOBAL_ERRORS.CANNOT_DELETE_ENTRY_AFTER_REVIEW });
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
    runInBackground("saveSuggestedGrades", () => saveSuggestedGrades(application));

    runInBackground("deleteResearchEntry: فشل تنظيف المرفقات", () =>
      Attachment.deleteMany({ applicationId: application._id, journalEntryId: entryId }),
    );
    unlinkFilesLater(urlsToDelete);

    return res.status(200).json({ success: true, message: "تم حذف البحث بنجاح", data: await toApiApplication(application, undefined, req.user) });
  } catch (err) {
    return next(err);
  }
};

// ───────── 12) عرض الطلبات ─────────

const getApplication = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });

    // lean + الطلب والمرفقات بالتوازي (من غير بناء mongoose document)
    const [application, attachmentDocs] = await Promise.all([
      Application.findById(id)
        .populate("awardId")
        .populate(applicantPopulate(APPLICANT_PROFILE_FIELDS))
        .populate(judgePopulate(JUDGE_PROFILE_FIELDS))
        .populate(researchAuthorsPopulate())
        .lean(),
      getAttachmentDocs([id]),
    ]);

    if (!application) return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
    if (!canViewApplication(application, req.user)) return res.status(403).json({ success: false, code: "FORBIDDEN_VIEW", ...GLOBAL_ERRORS.FORBIDDEN_VIEW });

    return res.status(200).json({ success: true, data: shapeApplication(application, attachmentDocs, req.user) });
  } catch (err) {
    return next(err);
  }
};

const getAllApplications = async (req, res, next) => {
  try {
    const applications = await listApplications(
      { status: { $ne: STATUS.DRAFT } },
      { withJudges: true },
    );
    return res.status(200).json({ success: true, data: await toApiApplications(applications, req.user) });
  } catch (err) {
    return next(err);
  }
};

const getJudgeApplications = async (req, res, next) => {
  try {
    const applications = await listApplications({
      judgmentIds: getRequesterId(req),
      status: { $ne: STATUS.DRAFT },
    });
    return res.status(200).json({ success: true, data: await toApiApplications(applications, req.user) });
  } catch (err) {
    return next(err);
  }
};

// صاحب الحساب يشوف كل حاجة، والإدارة من غير المسودات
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
    return res.status(200).json({ success: true, data: await toApiApplications(applications, req.user) });
  } catch (err) {
    return next(err);
  }
};

// ───────── 13) المراجعة: المحكّمين وحالة الطلب ─────────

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
    if (uniqueJudgeIds.includes(String(application.applicantId))) {
      return res.status(400).json({ success: false, code: "CANNOT_ASSIGN_APPLICANT", ...GLOBAL_ERRORS.CANNOT_ASSIGN_APPLICANT });
    }

    // من محكّم واحد إلى JUDGES_COUNT محكّمين نشطين
    if (uniqueJudgeIds.length < 1 || uniqueJudgeIds.length > JUDGES_COUNT) {
      return res.status(400).json({ success: false, code: "JUDGES_COUNT_INVALID", ...GLOBAL_ERRORS.JUDGES_COUNT_INVALID, ...withFieldErrors({
        errors: [
          {
            
            field: "judgeIds",
            message: GLOBAL_ERRORS.JUDGES_COUNT_INVALID.message,
            hint: FORM_HINTS.judgeIds,
          },
        ],
        errorsByField: { judgeIds: GLOBAL_ERRORS.JUDGES_COUNT_INVALID.message },
      }) });
    }

    const judgesCount = await User.countDocuments({
      _id: { $in: uniqueJudgeIds },
      role: "judge",
      isActive: true,
    });
    if (judgesCount !== uniqueJudgeIds.length) return res.status(400).json({ success: false, code: "INVALID_JUDGES", ...GLOBAL_ERRORS.INVALID_JUDGES });

    const previousJudges = new Set(application.judgmentIds.map(String));
    const newlyAssigned = uniqueJudgeIds.filter((id) => !previousJudges.has(id));
    // أي محكّم كان معيّن ومبقاش في القائمة الجديدة (استبدال أو إزالة)
    const replacedJudgeIds = [...previousJudges].filter((id) => !uniqueJudgeIds.includes(id));

    if (replacedJudgeIds.length > 0 && !hasText(reason)) {
      return res.status(400).json({ success: false, code: "REPLACEMENT_REASON_REQUIRED", ...GLOBAL_ERRORS.REPLACEMENT_REASON_REQUIRED, ...withFieldErrors({
        errors: [
          {
            
            field: "reason",
            message: GLOBAL_ERRORS.REPLACEMENT_REASON_REQUIRED.message,
            hint: FORM_HINTS.replacementReason,
          },
        ],
        errorsByField: { reason: GLOBAL_ERRORS.REPLACEMENT_REASON_REQUIRED.message },
      }) });
    }

    application.judgmentIds = uniqueJudgeIds;
    if (replacedJudgeIds.length > 0) {
      const replacedBy = getRequesterId(req);
      const replacedAt = new Date();
      const history = Array.isArray(application.replacedJudges)
        ? application.replacedJudges
        : [];
      replacedJudgeIds.forEach((judgeId) => {
        history.push({ judge: judgeId, replacedAt, replacedBy, reason: reason || null });
      });
      application.replacedJudges = history;

      // تقييم المستبدَل يتحوّل لـ«مستبدل» عشان ميدخلش في المتوسط
      await Evaluation.updateMany(
        { application: application._id, judgmentId: { $in: replacedJudgeIds } },
        { $set: { statusOfJudgment: "مستبدل" } },
      );
    }
    syncJudgeProgress(application, uniqueJudgeIds);
    await application.save();

    // تغيير المحكّمين ممكن يغيّر الدرجات المقترحة
    runInBackground("saveSuggestedGrades", () => saveSuggestedGrades(application));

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
          link: `admin/applications/${brief._id}?mode=view`,
        });
      });
    }

    return res.status(200).json({ success: true, data: await toApiApplication(application, undefined, req.user) });
  } catch (err) {
    return next(err);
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
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
    }

    const judgeId = getRequesterId(req);
    if (!isAssignedJudge(application, judgeId)) return res.status(403).json({ success: false, code: "NOT_ASSIGNED_JUDGE", ...GLOBAL_ERRORS.NOT_ASSIGNED_JUDGE });
    if (application.status === STATUS.DRAFT) return res.status(400).json({ success: false, code: "CANNOT_JUDGE_DRAFT", ...GLOBAL_ERRORS.CANNOT_JUDGE_DRAFT });

    const progress = ensureJudgeProgress(application, judgeId);
    if (progress.status === JUDGE_PROGRESS_STATUS.FINISHED) {
      return res.status(400).json({ success: false, code: "JUDGING_ALREADY_FINISHED", ...GLOBAL_ERRORS.JUDGING_ALREADY_FINISHED });
    }
    if (progress.status === JUDGE_PROGRESS_STATUS.STARTED) {
      return res.status(400).json({ success: false, code: "JUDGING_ALREADY_STARTED", ...GLOBAL_ERRORS.JUDGING_ALREADY_STARTED });
    }

    progress.status = JUDGE_PROGRESS_STATUS.STARTED;
    progress.startedAt = new Date();
    await application.save();

    return res.status(200).json({ success: true, data: await toApiApplication(application, undefined, req.user) });
  } catch (err) {
    return next(err);
  }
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
    if (!isAssignedJudge(application, judgeId)) return res.status(403).json({ success: false, code: "NOT_ASSIGNED_JUDGE", ...GLOBAL_ERRORS.NOT_ASSIGNED_JUDGE });
    if (application.status === STATUS.DRAFT) return res.status(400).json({ success: false, code: "CANNOT_JUDGE_DRAFT", ...GLOBAL_ERRORS.CANNOT_JUDGE_DRAFT });

    const progress = findJudgeProgress(application, judgeId);
    if (!progress || progress.status === JUDGE_PROGRESS_STATUS.NOT_STARTED) {
      return res.status(400).json({ success: false, code: "JUDGING_NOT_STARTED", ...GLOBAL_ERRORS.JUDGING_NOT_STARTED });
    }
    if (progress.status === JUDGE_PROGRESS_STATUS.FINISHED) {
      return res.status(400).json({ success: false, code: "JUDGING_ALREADY_FINISHED", ...GLOBAL_ERRORS.JUDGING_ALREADY_FINISHED });
    }

    const evaluation = await Evaluation.findOne({
      application: application._id,
      judgmentId: judgeId,
    });
    if (!evaluation) return res.status(400).json({ success: false, code: "JUDGING_EVALUATION_REQUIRED", ...GLOBAL_ERRORS.JUDGING_EVALUATION_REQUIRED });

    const now = new Date();
    progress.status = JUDGE_PROGRESS_STATUS.FINISHED;
    progress.finishedAt = now;
    evaluation.lockedByJudgeAt = now;
    await Promise.all([application.save(), evaluation.save()]);

    return res.status(200).json({ success: true, data: await toApiApplication(application, undefined, req.user) });
  } catch (err) {
    return next(err);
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

    const previousStatus = application.status;
    const newStatus = req.body.status;

    if (req.user.role === "judge" && !isAssignedJudge(application, getRequesterId(req))) {
      return res.status(403).json({ success: false, code: "NOT_ASSIGNED_JUDGE", ...GLOBAL_ERRORS.NOT_ASSIGNED_JUDGE });
    }

    // المحكّم لا يغيّر حالة الطلب إلى «تم التقييم» إلا في النشر العلمي
    if (newStatus === STATUS.EVALUATED && req.user.role === "judge") {
      return res.status(403).json({ success: false, code: "JUDGE_EVALUATED_ADMIN_ONLY", ...GLOBAL_ERRORS.JUDGE_EVALUATED_ADMIN_ONLY });
    }

    if (!SUPERIORITY_STATUS_VALUES.includes(newStatus)) return res.status(400).json({ success: false, code: "INVALID_STATUS", ...GLOBAL_ERRORS.INVALID_STATUS });
    if (newStatus === STATUS.DRAFT) return res.status(400).json({ success: false, code: "CANNOT_SET_DRAFT", ...GLOBAL_ERRORS.CANNOT_SET_DRAFT });
    if (previousStatus === STATUS.DRAFT) return res.status(400).json({ success: false, code: "CANNOT_CHANGE_UNSUBMITTED", ...GLOBAL_ERRORS.CANNOT_CHANGE_UNSUBMITTED });
    if (previousStatus === newStatus) {
      return res.status(400).json({ success: false, code: "APPLICATION_SAME_STATUS", ...GLOBAL_ERRORS.APPLICATION_SAME_STATUS });
    }

    application.status = newStatus;
    application.statusReason = hasText(req.body.reason) ? String(req.body.reason).trim() : null;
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

    return res.status(200).json({ success: true, data: await toApiApplication(application, undefined, req.user) });
  } catch (err) {
    return next(err);
  }
};

module.exports = {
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
