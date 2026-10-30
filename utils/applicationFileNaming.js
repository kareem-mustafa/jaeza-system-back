// تسمية الملفات العربية القصيرة + إعادة التسمية عندما يحصل الطلب على رقم.
//
// صيغة الاسم: «{رقم الطلب}-{تسمية قصيرة}.{الامتداد}» مثل: E-GA-0012-المجلة.pdf
//  - إذا لم يكن للطلب رقم بعد → اسم مؤقت قصير: «tmp-{تسمية قصيرة}.{الامتداد}».
//  - إذا وُجد تعارض في الاسم → نضيف لاحقة رقمية قصيرة (-2، -3، ...) عند التعارض فقط.
//  - تُحفظ الحروف العربية (NFC) من غير أي transliteration، وتُزال المحارف غير الآمنة.
//
// يُستخدم في الواجهة الخلفية (superiority + encouraging + scientific publishing).
// عندما يحصل الطلب على رقم مرجعي نعيد تسمية جميع ملفاته ونحدّث الروابط في قاعدة البيانات.

const fs = require("fs");
const path = require("path");

const { baseUploadsDir } = require("./multer");
const { encodeOnce, urlToDiskPath } = require("./files");

const TEMP_PREFIX = "tmp";
const DEFAULT_LABEL = "ملف";
const MAX_BASE_NAME_LENGTH = 120;
const UPLOADS_ROOT = path.resolve(baseUploadsDir);

// ───────── التسميات ─────────

// تسميات بنود النشاط العلمي (التفوق)
const ITEM_LABELS = {
  "scientificActivity.awardsGrantsPatents.isGlobal.award": "جائزة عالمية",
  "scientificActivity.awardsGrantsPatents.isGlobal.grants": "منحة عالمية",
  "scientificActivity.awardsGrantsPatents.isGlobal.patents": "براءة عالمية",
  "scientificActivity.awardsGrantsPatents.isRegional.award": "جائزة إقليمية",
  "scientificActivity.awardsGrantsPatents.isRegional.grants": "منحة إقليمية",
  "scientificActivity.awardsGrantsPatents.isLocal.award": "جائزة محلية",
  "scientificActivity.scientificBodyMembership.isInternational": "عضوية دولية",
  "scientificActivity.scientificBodyMembership.isSpecial": "عضوية متخصصة",
  "scientificActivity.scientificBodyMembership.isLocal": "عضوية محلية",
  "scientificActivity.conferenceParticipation.isInternationalConference": "مؤتمر دولي",
  "scientificActivity.conferenceParticipation.isLocalConference": "مؤتمر محلي",
  "scientificActivity.conferenceParticipation.isParticipatingConference": "مشاركة مؤتمر",
  "scientificActivity.conferenceParticipation.isInternationalArtsExhibition": "معرض دولي",
  "scientificActivity.conferenceParticipation.isLocalArtsExhibition": "معرض محلي",
  "scientificActivity.thesisSupervision.isSupervised": "إشراف رسائل",
  "scientificActivity.publishedWorks": "مؤلف علمي",
  "scientificActivity.reviewActivities.isInternational": "تحكيم دولي",
  "scientificActivity.reviewActivities.isThesis": "تحكيم رسائل",
  "scientificActivity.reviewActivities.isBook": "تحكيم كتاب",
  /* جائزة الجامعة التشجيعية: الأنشطة الأكاديمية مجمّعة تحت academicActivities */
  "scientificActivity.academicActivities.thesisSupervision.isSupervised": "إشراف رسائل",
  "scientificActivity.academicActivities.publishedWorks": "مؤلف علمي",
  "scientificActivity.academicActivities.reviewActivities.isInternational": "تحكيم دولي",
  "scientificActivity.fundedResearch.isMain": "بحث ممول رئيسي",
  "scientificActivity.fundedResearch.isParticipant": "بحث ممول مشارك",
  "scientificActivity.fundedResearch.isCenterOrLab": "مركز بحثي",
  "scientificActivity.fundedResearch.isUni": "بحث ممول جامعي",
  "scientificActivity.communityActivities": "نشاط مجتمعي",
  "scientificActivity.administrativePositions": "منصب إداري",
  internationalPublishing: "النشر الدولي",
};

// تسميات فئات مرفقات الأبحاث (النشر العلمي + التفوق)
const RESEARCH_CATEGORY_LABELS = {
  journalFile: "المجلة",
  certificateFile: "الشهادة",
  other: "إضافي",
  invoiceFile: "الفاتورة",
  confirmationFile: "تأكيد الفاتورة",
  declarationFile: "الإقرار",
};

const ITEM_FIELD_REGEX = /^(?:pdf|image)__(.+)$/;
const RESEARCH_FILE_REGEX = /^add(\d+)_([A-Za-z]+)$/;
const ENTRY_ATTACHMENT_FIELD_REGEX =
  /^internationalResearchEvaluation\[(\d+)\]\[attachments\]\[([^[\]]+)\]$/;

// يستبعد أرقام الـindex من المسار: a.0.b -> a.b
const stripIndexes = (itemPath) => itemPath.replace(/\.\d+(?=\.|$)/g, "");

const itemLabel = (itemPath) => ITEM_LABELS[stripIndexes(itemPath)] || DEFAULT_LABEL;

const researchFileLabel = (index, suffix) => `بحث ${Number(index) + 1} ${suffix}`;

// كل عنصر = [regex لاسم الحقل، دالة تبني التسمية من نتيجة الـmatch]
const FIELD_LABELERS = [
  [ITEM_FIELD_REGEX, ([, itemPath]) => itemLabel(itemPath)],
  [
    RESEARCH_FILE_REGEX,
    ([, index, category]) => researchFileLabel(index, RESEARCH_CATEGORY_LABELS[category] || DEFAULT_LABEL),
  ],
  [
    ENTRY_ATTACHMENT_FIELD_REGEX,
    ([, index, key]) => researchFileLabel(index, key.trim() || DEFAULT_LABEL),
  ],
];

/**
 * تسمية الملف من اسم الحقل في الـ multipart.
 * تقبل: pdf__<itemPath> | image__<itemPath> | add<index>_<category> |
 *        internationalResearchEvaluation[i][attachments][key]
 */
const labelForField = (fieldname = "") => {
  const field = String(fieldname);
  for (const [regex, buildLabel] of FIELD_LABELERS) {
    const match = regex.exec(field);
    if (match) return buildLabel(match);
  }
  return DEFAULT_LABEL;
};

// ───────── بناء الأسماء ─────────

/**
 * تنظيف الاسم قبل تخزينه على الـ disk:
 *  - تطبيع NFC ليُخزَّن العربي بشكل متّسق.
 *  - إزالة المحارف الممنوعة في أسماء الملفات (/ \ : * ? " < > |).
 *  - أي شيء غير (حروف / أرقام / علامات / _ / - / مسافات) يتحول لمسافة.
 *  - تُحفظ المسافات ليظل الاسم مقروءًا.
 */
const sanitizeFileBaseName = (value) =>
  String(value || "")
    .normalize("NFC")
    .replace(/[/\\:*?"<>|]/g, "")
    .replace(/[^\p{L}\p{N}\p{M}_\-\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_BASE_NAME_LENGTH)
    .replace(/[_\-.]+$/, "");

/**
 * الاسم الأساسي القصير:
 *  - مع رقم الطلب: «{code}-{label}»
 *  - من غير رقم:    «tmp-{label}» (اسم مؤقت يُستبدل عند إسناد الرقم)
 */
const buildReadableBaseName = (label, applicationCode, draftId) => {
  const safeLabel = sanitizeFileBaseName(label) || DEFAULT_LABEL;
  const safeCode = sanitizeFileBaseName(applicationCode);
  if (safeCode) return `${safeCode}-${safeLabel}`;
  const shortDraft = draftId ? sanitizeFileBaseName(String(draftId)).slice(0, 6) : "draft";
  return `${TEMP_PREFIX}-${shortDraft}-${safeLabel}`;
};

const safeExtension = (filename) => {
  const ext = path.extname(String(filename || ""));
  return /^\.[A-Za-z0-9]{1,10}$/.test(ext) ? ext : "";
};

const fileExists = (filePath) =>
  fs.promises.access(filePath).then(
    () => true,
    () => false,
  );

/** مسار فريد على الـ disk: يضيف لاحقة (-2، -3، ...) عند التعارض فقط. */
const resolveUniquePath = async (dir, base, ext) => {
  let candidate = path.join(dir, `${base}${ext}`);
  for (let counter = 2; await fileExists(candidate); counter += 1) {
    candidate = path.join(dir, `${base}-${counter}${ext}`);
  }
  return candidate;
};

/**
 * الرابط المخزّن في قاعدة البيانات.
 * يُرمّز كل جزء مرة واحدة فقط (يفكّ encodeOnce أي ترميز قديم أولًا)
 * حتى لا يحدث ترميز مزدوج.
 */
const relativeUrl = (absolutePath) => {
  const relative = path
    .relative(UPLOADS_ROOT, path.resolve(absolutePath))
    .split(path.sep)
    .map(encodeOnce)
    .join("/");
  return `/uploads/${relative}`;
};

// ───────── إعادة التسمية ─────────

/**
 * إعادة تسمية ملف موجود على الـ disk بالاسم المقروء.
 * تُرجع { path, fileName, url } أو null إذا كان الملف خارج مجلد الرفع أو غير موجود.
 */
const renameStoredFile = async (currentPath, { label, applicationCode, draftId } = {}) => {
  if (!currentPath) return null;

  const absolute = path.resolve(currentPath);
  if (!absolute.startsWith(UPLOADS_ROOT + path.sep)) return null;

  const base = buildReadableBaseName(label, applicationCode, draftId);
  const target = await resolveUniquePath(path.dirname(absolute), base, safeExtension(absolute));

  try {
    await fs.promises.rename(absolute, target);
  } catch (err) {
    if (err.code === "ENOENT") return null; // الملف غير موجود
    throw err;
  }

  return { path: target, fileName: path.basename(target), url: relativeUrl(target) };
};

/**
 * إعادة تسمية ملف رُفع للتوّ (وقت الرفع).
 * تعدّل file.path و file.filename وتضيف file.attachmentLabel (تعدّل الـfile نفسه).
 */
const renameUploadedFile = async (file, { label, applicationCode } = {}) => {
  if (!file?.path) return;
  const draftId = file.filename ? file.filename.slice(0, 8) : (file.originalname || file.filename || "draft").slice(0, 8);

  const result = await renameStoredFile(file.path, { label, applicationCode, draftId });
  if (!result) return;

  file.path = result.path;
  file.filename = result.fileName;
  file.originalName ||= file.originalname;
  file.attachmentLabel = label;
};

/**
 * إعادة تسمية كل الملفات المرفوعة لطلب واحد (نفس المنطق لكل الجوائز).
 * لو الطلب لسه ماخدش رقم مرجعي → اسم مؤقت قصير.
 */
const renameUploadedFiles = async (files = [], options = {}) => {
  for (const file of files) {
    await renameUploadedFile(file, {
      label: labelForField(file?.fieldname),
      applicationCode: options.applicationCode,
    });
  }
};

// تستبدل الروابط القديمة بالجديدة في أي مكان داخل مستند الطلب (تعدّل الـobject نفسه)
const replaceUrlsInApplication = (application, urlMap) => {
  if (!urlMap?.size) return application;

  const visit = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(visit);

    for (const [key, value] of Object.entries(node)) {
      if (typeof value === "string") {
        if (urlMap.has(value)) node[key] = urlMap.get(value);
      } else {
        visit(value);
      }
    }
  };

  visit(application);
  return application;
};

/**
 * إعادة تسمية كل ملفات طلب معيّن بعد ما ياخد رقم مرجعي،
 * وتحديث الروابط والأسماء في قاعدة البيانات.
 *
 * @param {object} options.application      مستند الطلب
 * @param {string} options.applicationCode  الرقم المرجعي
 * @param {object} options.Attachment       موديل Attachment
 * @param {string} [options.applicationId]  معرّف الطلب (الافتراضي application._id)
 * @returns {Promise<{application: object, renamed: number}>}
 */
const renameApplicationFiles = async ({ application, applicationCode, Attachment, applicationId } = {}) => {
  if (!application || !applicationCode || !Attachment) return { application, renamed: 0 };

  const docs = await Attachment.find({ applicationId: applicationId || application._id })
    .select("url label category")
    .lean();
  if (!docs.length) return { application, renamed: 0 };

  const urlMap = new Map();
  const dbUpdates = [];

  // تُعاد تسمية الملفات واحدًا تلو الآخر عن قصد: إذا كان لملفين نفس الاسم وعملناهما بالتوازي
  // فقد يختاران المسار الخالي نفسه ويكتب الثاني فوق الأول.
  // تُجمَّع تحديثات الـDB في bulkWrite واحد بدل update لكل ملف.
  try {
    for (const doc of docs) {
      const result = await renameStoredFile(urlToDiskPath(doc.url), {
        label: doc.label || doc.category || DEFAULT_LABEL,
        applicationCode,
      });
      if (!result) continue;

      urlMap.set(doc.url, result.url);
      dbUpdates.push({
        updateOne: { filter: { _id: doc._id }, update: { $set: { url: result.url, fileName: result.fileName } } },
      });
    }
  } finally {
    // نكتب ما أعيدت تسميته حتى لو فشل ملف في المنتصف، حتى لا يظل الـDB يشير إلى أسماء قديمة
    if (dbUpdates.length) await Attachment.bulkWrite(dbUpdates, { ordered: false });
  }

  if (!dbUpdates.length) return { application, renamed: 0 };

  return { application: replaceUrlsInApplication(application, urlMap), renamed: dbUpdates.length };
};

module.exports = {
  ITEM_LABELS,
  RESEARCH_CATEGORY_LABELS,
  labelForField,
  sanitizeFileBaseName,
  buildReadableBaseName,
  resolveUniquePath,
  relativeUrl,
  renameStoredFile,
  renameUploadedFile,
  renameUploadedFiles,
  renameApplicationFiles,
  urlToDiskPath,
};