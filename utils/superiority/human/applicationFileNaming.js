// تسمية الملفات العربية القصيرة المرتبطة بالطلب + إعادة التسمية عند إسناد رقمه.
//
// صيغة الاسم: «{معرّف الطلب}-{تسمية قصيرة}.{الامتداد}»
//  - بعد التقديم:  «E-GA-0012-المجلة.pdf» (الرقم المرجعي للطلب).
//  - في المسودة:   «tmp-4821-المجلة.pdf» (رقم قصير مشتق من معرّف الطلب).
//  - التعارض: لاحقة رقمية بسيطة فقط (-2، -3، ...) عند الحاجة.
//  - تُحفظ الحروف العربية (NFC) من غير أي transliteration، وتُزال المحارف غير الآمنة.
//
// كل الجوائز تستخدم نفس الدالة، في كل ملف يظهر فورًا مرتبطًا بالطلب الذي رُفع له.

const fs = require("fs");
const path = require("path");

const { baseUploadsDir } = require("./multer");
const { encodeOnce, urlToDiskPath, safeUnlinkByUrl, diskPathToUrl } = require("./files");
const { collectEmbeddedFileUrls } = require("./generalSectorFiles");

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
  /* الأنشطة الأكاديمية مجمّعة تحت academicActivities */
  "scientificActivity.academicActivities.thesisSupervision.isSupervised": "إشراف رسائل",
  "scientificActivity.academicActivities.publishedWorks": "مؤلف علمي",
  "scientificActivity.academicActivities.reviewActivities.isInternational": "تحكيم دولي",
  "scientificActivity.academicActivities.reviewActivities.isThesis": "تحكيم رسائل",
  "scientificActivity.academicActivities.reviewActivities.isBook": "تحكيم كتاب",
  /* التفوق — العلوم الإنسانية: ترجمة/تحقيق كتاب لكل عنصر في القائمة */
  "scientificActivity.academicActivities.bookTranslations": "ترجمة كتاب",
  "scientificActivity.academicActivities.fundedResearch.isMain": "بحث ممول رئيسي",
  "scientificActivity.academicActivities.fundedResearch.isParticipant": "بحث ممول مشارك",
  "scientificActivity.academicActivities.fundedResearch.isCenterOrLab": "مركز بحثي",
  "scientificActivity.academicActivities.fundedResearch.isUni": "بحث ممول جامعي",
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

/*
 * يوحّد أقواس الفورم بنقط المسارات، ويحتفظ برقم العنصر داخل التسمية:
 * scientificActivity.academicActivities.bookTranslations[0] ← "ترجمة كتاب 1".
 * رقم العنصر جزء من التسمية (مش كلام زيادة) عشان ملفات نفس البند تتفرّق.
 */
const itemLabel = (itemPath) => {
  let normalized = String(itemPath || "")
    .replace(/\[([^\]]+)\]/g, ".$1")
    .replace(/^\./, "")
    .replace(/\.$/, "");
  // اسم الحقل قد ينتهي بـ .pdf/.image أو بـ [proof] — كلها مش جزء من مسار العنصر.
  normalized = normalized.replace(/\.(?:pdf|image|proof)$/i, "");
  const label = ITEM_LABELS[stripIndexes(normalized)] || DEFAULT_LABEL;
  const indexes = normalized.match(/\.\d+(?=\.|$)/g) || [];
  return indexes.length
    ? `${label} ${indexes.map((part) => Number(part.slice(1)) + 1).join(" ")}`
    : label;
};

const researchFileLabel = (index, suffix) => `بحث ${Number(index) + 1} ${suffix}`;

// كل عنصر = [regex لاسم الحقل، دالة تبني التسمية من نتيجة الـmatch]
const PROOF_FIELD_REGEX = /^(.+)\[proof\]$/i;
const FIELD_LABELERS = [
  [ITEM_FIELD_REGEX, ([, itemPath]) => itemLabel(itemPath)],
  [PROOF_FIELD_REGEX, ([, itemPath]) => itemLabel(itemPath)],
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
 * تقبل: pdf__<itemPath> | image__<itemPath> | <itemPath>[proof] |
 *        add<index>_<category> | internationalResearchEvaluation[i][attachments][key]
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

/* رقم بسيط (4 خانات) مشتق من معرّف الطلب — يبقى الاسم قصير ومميّز في المسودة. */
const draftNumber = (value) => {
  const text = String(value || "").trim();
  if (!text) return "0000";
  const hex = text.replace(/[^0-9a-f]/gi, "").slice(-6);
  if (hex) return String(parseInt(hex, 16) % 10000).padStart(4, "0");
  const digits = text.replace(/\D/g, "").slice(-4);
  return digits ? digits.padStart(4, "0") : "0000";
};

/**
 * الاسم الأساسي القصير:
 *  - مع رقم الطلب: «{code}-{label}»
 *  - في المسودة:   «tmp-{رقم بسيط}-{label}» (يُستبدل برقم الطلب عند التقديم)
 */
const buildReadableBaseName = (label, applicationCode, draftId) => {
  const safeLabel = sanitizeFileBaseName(label) || DEFAULT_LABEL;
  const safeCode = sanitizeFileBaseName(applicationCode);
  if (safeCode) {
    // الصيغة المطلوبة: «الملف الخاص بـ <البند> للطلب رقم <الرقم المرجعي>»
    const prefix = "الملف الخاص بـ ";
    const suffix = " للطلب رقم " + safeCode;
    const budget = Math.max(20, MAX_BASE_NAME_LENGTH - prefix.length - suffix.length);
    return prefix + safeLabel.slice(0, budget) + suffix;
  }
  return [TEMP_PREFIX, draftNumber(draftId), safeLabel].join("-");
};

/* يستخرج التسمية القصيرة من اسم ملف قديم (يستخدمه الفهرس عند إعادة التسمية). */
const labelFromStoredName = (fileName) => {
  let name = String(fileName || "");
  try {
    name = decodeURIComponent(name);
  } catch {
    // اسم غير مشفّر أو ترميز تالف — نستخدمه كما هو.
  }
  const base = path.basename(name, path.extname(name));
  // اسم بصيغة «الملف الخاص بـ <البند> للطلب رقم <الرقم>» — نستخرج البند مباشرة.
  const owned = base.match(/^الملف الخاص بـ (.+?) للطلب رقم /);
  if (owned) return sanitizeFileBaseName(owned[1]) || DEFAULT_LABEL;
  const cleaned = base
    .replace(new RegExp(`^${TEMP_PREFIX}-[A-Za-z0-9]+-`), "")
    // البادئة S-HA-0001 (أرقام وحروف)
    .replace(/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*-\d{4,}-/, "")
    .replace(/-(?:[2-9]|\d{2,})$/, "");
  return sanitizeFileBaseName(cleaned) || DEFAULT_LABEL;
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
  const extension = safeExtension(absolute);
  const desired = path.join(path.dirname(absolute), `${base}${extension}`);
  // الاسم مظبوط فعلًا (مثل استدعاء إعادة التسمية أكتر من مرة) — ما نضيفش لاحقة لنفس الملف.
  if (desired === absolute) {
    return { path: absolute, fileName: path.basename(absolute), url: relativeUrl(absolute) };
  }
  const target = await resolveUniquePath(path.dirname(absolute), base, extension);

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
const renameUploadedFile = async (file, { label, applicationCode, applicationId } = {}) => {
  if (!file?.path) return;
  // معرّف الطلب هو مصدر الرقم القصير في المسودة؛ filename يبقى fallback للنداءات القديمة.
  const draftId = applicationId || file.filename || file.originalname;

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
      applicationId: options.applicationId,
    });
  }
};

/*
 * إعادة الاسم النظيف لملفات رُفعت لخانة كان عليها ملف قديم:
 * وقت إعادة التسمية كان الملف القديم لسه موجودًا على الديسك فالملف الجديد
 * بياخد لاحقة تعارض (-2/-3). بعد حذف القديم، الملف الجديد ياخد الاسم النظيف
 * نفسه — الخانة تفضل بملف واحد باسم ثابت (overwrite حقيقي).
 *
 * @param {Array} files        ملفات multer بعد إعادة التسمية الأولى
 * @param {string} applicationCode  الرقم المرجعي (أو null للمسودات)
 * @param {string} applicationId    معرّف الطلب (مصدر رقم المسودة)
 * @param {Array} freedUrls    روابط الملفات القديمة المستبدلة (تُحذف أولًا لتحرير الأسماء)
 * @returns {Map<string,{newUrl:string, fileName:string}>} oldUrl → الرابط الجديد واسم الملف
 */
const restoreCleanFileNames = async ({ files = [], applicationCode, applicationId, freedUrls = [] } = {}) => {
  const urlMap = new Map();
  if (!files.length) return urlMap;

  // نضمن حذف الملفات القديمة المستبدلة قبل المطالبة بأسمائها النظيفة
  if (freedUrls.length) {
    await Promise.allSettled(freedUrls.map((url) => safeUnlinkByUrl(url)));
  }

  for (const file of files) {
    if (!file?.path || !file?.fieldname) continue;

    const label = labelForField(file.fieldname);
    if (!label || label === DEFAULT_LABEL) continue; // مش ملف خانة معروفة

    const currentPath = path.resolve(file.path);
    const ext = safeExtension(currentPath);
    const cleanBase = buildReadableBaseName(label, applicationCode, applicationId);
    const cleanPath = path.join(path.dirname(currentPath), `${cleanBase}${ext}`);
    if (cleanPath === currentPath) continue;

    // الاسم الحالي لازم يكون نسخة تعارض من الاسم النظيف (base-2، base-3، ...)
    const currentBase = path.basename(currentPath, ext);
    if (currentBase !== cleanBase && !currentBase.startsWith(`${cleanBase}-`)) continue;

    let isFree = false;
    try {
      isFree = !(await fileExists(cleanPath));
    } catch {
      isFree = false;
    }
    if (!isFree) continue;

    // نفس ترميز الروابط المخزّنة (fileToUrl/diskPathToUrl) عشان المطابقة في المستند وسجلات المرفقات تظبط
    const oldUrl = diskPathToUrl(currentPath);
    try {
      await fs.promises.rename(currentPath, cleanPath);
    } catch {
      continue; // ملف مفتوح (EBUSY/ويندوز) → نسيبه باسمه الحالي
    }
    const newUrl = diskPathToUrl(cleanPath);
    const fileName = path.basename(cleanPath);

    file.path = cleanPath;
    file.filename = fileName;
    if (oldUrl !== newUrl) urlMap.set(oldUrl, { newUrl, fileName });
  }
  return urlMap;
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
  if (!application || !applicationCode) return { application, renamed: 0 };

  const docs = Attachment
    ? await Attachment.find({ applicationId: applicationId || application._id })
        .select("url label category")
        .lean()
    : [];
  const docsByUrl = new Map(docs.map((doc) => [doc.url, doc]));
  const data = typeof application.toObject === "function"
    ? application.toObject({ flattenMaps: true })
    : application;
  // بعض الجوائز بتخزّن الروابط جوه المستند من غير مستند Attachment — لازم تتسمّى كمان.
  const embeddedUrls = collectEmbeddedFileUrls(data);
  const urls = [...new Set([...docs.map((doc) => doc.url), ...embeddedUrls].filter(Boolean))];
  if (!urls.length) return { application, renamed: 0 };

  const urlMap = new Map();
  const dbUpdates = [];

  // تُعاد تسمية الملفات واحدًا تلو الآخر عن قصد: إذا كان لملفين نفس الاسم وعملناهما بالتوازي
  // فقد يختاران المسار الخالي نفسه ويكتب الثاني فوق الأول.
  // تُجمَّع تحديثات الـDB في bulkWrite واحد بدل update لكل ملف.
  try {
    for (const url of urls) {
      const doc = docsByUrl.get(url);
      const label = doc?.label || doc?.category ||
        labelFromStoredName(String(url).split("/").pop()) || DEFAULT_LABEL;
      const result = await renameStoredFile(urlToDiskPath(url), { label, applicationCode });
      if (!result) continue;

      urlMap.set(url, result.url);
      if (doc) {
        dbUpdates.push({
          updateOne: { filter: { _id: doc._id }, update: { $set: { url: result.url, fileName: result.fileName } } },
        });
      }
    }
  } finally {
    // نكتب ما أعيدت تسميته حتى لو فشل ملف في المنتصف، حتى لا يظل الـDB يشير إلى أسماء قديمة
    if (dbUpdates.length && Attachment) await Attachment.bulkWrite(dbUpdates, { ordered: false });
  }

  if (!urlMap.size) return { application, renamed: 0 };

  return { application: replaceUrlsInApplication(application, urlMap), renamed: urlMap.size };
};

module.exports = {
  ITEM_LABELS,
  RESEARCH_CATEGORY_LABELS,
  labelForField,
  sanitizeFileBaseName,
  draftNumber,
  labelFromStoredName,
  buildReadableBaseName,
  resolveUniquePath,
  relativeUrl,
  restoreCleanFileNames,
  renameStoredFile,
  renameUploadedFile,
  renameUploadedFiles,
  renameApplicationFiles,
  urlToDiskPath,
};