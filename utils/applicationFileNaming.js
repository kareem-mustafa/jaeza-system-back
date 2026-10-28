// تسمية الملفات العربية المقروءة + إعادة التسمية عندما يحصل الطلب على رقم.
//
// صيغة الاسم: «الملف الخاص بـ {نوع الملف} للطلب رقم {رقم الطلب}»
//  - إذا لم يكن للطلب رقم بعد → الاسم بدون الجزء الأخير.
//  - إذا وُجد تعارض في الاسم → نضيف لاحقة قصيرة (1، 2، ...) عند التعارض فقط.
//  - تُحفظ الحروف العربية (NFC) من غير أي transliteration.
//
// يُستخدم في الواجهة الخلفية (superiority + scientific publishing). عندما يحصل الطلب على رقم مرجعي
// نعيد تسمية جميع ملفاته ونحدّث الروابط في قاعدة البيانات.

const fs = require("fs");
const path = require("path");

const { baseUploadsDir } = require("./multer");
const { encodeOnce, urlToDiskPath } = require("./files");

const FILE_NAME_PREFIX = "الملف الخاص بـ";
const DEFAULT_LABEL = "ملف";
const MAX_BASE_NAME_LENGTH = 150;
const UPLOADS_ROOT = path.resolve(baseUploadsDir);

// ───────── التسميات ─────────

// تسميات بنود النشاط العلمي (التفوق)
const ITEM_LABELS = {
  "scientificActivity.awardsGrantsPatents.isGlobal.award": "جوائز عالمية",
  "scientificActivity.awardsGrantsPatents.isGlobal.grants": "منح عالمية",
  "scientificActivity.awardsGrantsPatents.isGlobal.patents": "براءات اختراع عالمية",
  "scientificActivity.awardsGrantsPatents.isRegional.award": "جوائز إقليمية",
  "scientificActivity.awardsGrantsPatents.isRegional.grants": "منح إقليمية",
  "scientificActivity.awardsGrantsPatents.isLocal.award": "جوائز محلية",
  "scientificActivity.scientificBodyMembership.isInternational": "عضوية هيئة علمية دولية",
  "scientificActivity.scientificBodyMembership.isSpecial": "عضوية جمعية علمية متخصصة",
  "scientificActivity.scientificBodyMembership.isLocal": "عضوية هيئة علمية محلية",
  "scientificActivity.conferenceParticipation.isInternationalConference": "مؤتمر دولي",
  "scientificActivity.conferenceParticipation.isLocalConference": "مؤتمر محلي",
  "scientificActivity.conferenceParticipation.isParticipatingConference": "مشاركة في مؤتمر",
  "scientificActivity.conferenceParticipation.isInternationalArtsExhibition": "معرض فني دولي",
  "scientificActivity.conferenceParticipation.isLocalArtsExhibition": "معرض فني محلي",
  "scientificActivity.thesisSupervision.isSupervised": "الإشراف على رسائل علمية",
  "scientificActivity.publishedWorks": "مؤلف علمي",
  "scientificActivity.reviewActivities.isInternational": "تحكيم مجلات دولية",
  "scientificActivity.reviewActivities.isThesis": "تحكيم رسائل علمية",
  "scientificActivity.reviewActivities.isBook": "تحكيم كتب",
  /* جائزة الجامعة التشجيعية: الأنشطة الأكاديمية مجمّعة تحت academicActivities */
  "scientificActivity.academicActivities.thesisSupervision.isSupervised":
    "الإشراف على رسائل علمية",
  "scientificActivity.academicActivities.publishedWorks": "مؤلف علمي",
  "scientificActivity.academicActivities.reviewActivities.isInternational":
    "تحكيم مجلات دولية",
  "scientificActivity.fundedResearch.isMain": "باحث رئيسي في بحث ممول",
  "scientificActivity.fundedResearch.isParticipant": "مشارك في بحث ممول",
  "scientificActivity.fundedResearch.isCenterOrLab": "عمل في مركز أو معمل بحثي",
  "scientificActivity.fundedResearch.isUni": "بحث ممول من الجامعة",
  "scientificActivity.communityActivities": "نشاط مجتمعي",
  "scientificActivity.administrativePositions": "منصب إداري",
  internationalPublishing: "ملف النشر العلمي الدولي",
};

// تسميات فئات مرفقات الأبحاث (النشر العلمي + التفوق)
const RESEARCH_CATEGORY_LABELS = {
  journalFile: "ملف المجلة",
  certificateFile: "شهادة بحث",
  other: "ملف إضافي",
  invoiceFile: "ملف الفاتورة",
  confirmationFile: "ملف تأكيد الفاتورة",
  declarationFile: "ملف الإقرار",
};

const ITEM_FIELD_REGEX = /^(?:pdf|image)__(.+)$/;
const RESEARCH_FILE_REGEX = /^add(\d+)_([A-Za-z]+)$/;
const ENTRY_ATTACHMENT_FIELD_REGEX =
  /^internationalResearchEvaluation\[(\d+)\]\[attachments\]\[([^[\]]+)\]$/;

// يستبعد أرقام الـindex من المسار: a.0.b -> a.b
const stripIndexes = (itemPath) => itemPath.replace(/\.\d+(?=\.|$)/g, "");

const itemLabel = (itemPath) => ITEM_LABELS[stripIndexes(itemPath)] || DEFAULT_LABEL;

const researchFileLabel = (index, suffix) => `ملف بحث رقم ${Number(index) + 1} - ${suffix}`;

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
 * الاسم الأساسي المقروء:
 *  - مع رقم الطلب: «الملف الخاص بـ {label} للطلب رقم {code}»
 *  - من غير رقم:    «الملف الخاص بـ {label}»
 */
const buildReadableBaseName = (label, applicationCode) => {
  const safeLabel = sanitizeFileBaseName(label) || DEFAULT_LABEL;
  const codePart = applicationCode ? sanitizeFileBaseName(`للطلب رقم ${applicationCode}`) : "";
  return [FILE_NAME_PREFIX, safeLabel, codePart].filter(Boolean).join(" ");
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

/** مسار فريد على الـ disk: يضيف لاحقة (_1، _2، ...) عند التعارض فقط. */
const resolveUniquePath = async (dir, base, ext) => {
  let candidate = path.join(dir, `${base}${ext}`);
  for (let counter = 1; await fileExists(candidate); counter += 1) {
    candidate = path.join(dir, `${base}_${counter}${ext}`);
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
const renameStoredFile = async (currentPath, { label, applicationCode } = {}) => {
  if (!currentPath) return null;

  const absolute = path.resolve(currentPath);
  if (!absolute.startsWith(UPLOADS_ROOT + path.sep)) return null;

  const base = buildReadableBaseName(label, applicationCode);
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

  const result = await renameStoredFile(file.path, { label, applicationCode });
  if (!result) return;

  file.path = result.path;
  file.filename = result.fileName;
  file.originalName ||= file.originalname;
  file.attachmentLabel = label;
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
  FILE_NAME_PREFIX,
  ITEM_LABELS,
  RESEARCH_CATEGORY_LABELS,
  labelForField,
  sanitizeFileBaseName,
  buildReadableBaseName,
  resolveUniquePath,
  relativeUrl,
  renameStoredFile,
  renameUploadedFile,
  renameApplicationFiles,
  urlToDiskPath,
};