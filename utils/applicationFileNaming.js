// أدوات مشترك: ITEM_LABELS، RESEARCH_CATEGORY_LABELS، labelForField، sanitizeFileBaseName، draftNumber، labelFromStoredName، buildReadableBaseName، resolveUniquePath.
const fs = require("fs");
const path = require("path");
const log = require("./logger");

const { baseUploadsDir } = require("./multer");
const { encodeOnce, urlToDiskPath, safeUnlinkByUrl, diskPathToUrl } = require("./files");
const { collectEmbeddedFileUrls } = require("./generalSectorFiles");

const TEMP_PREFIX = "tmp";
const DEFAULT_LABEL = "ملف";
const MAX_BASE_NAME_LENGTH = 120;
const UPLOADS_ROOT = path.resolve(baseUploadsDir);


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
   
  "scientificActivity.academicActivities.thesisSupervision.isSupervised": "إشراف رسائل",
  "scientificActivity.academicActivities.publishedWorks": "مؤلف علمي",
  "scientificActivity.academicActivities.reviewActivities.isInternational": "تحكيم دولي",
  "scientificActivity.academicActivities.reviewActivities.isThesis": "تحكيم رسائل",
  "scientificActivity.academicActivities.reviewActivities.isBook": "تحكيم كتاب",
   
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


const RESEARCH_CATEGORY_LABELS = {
  journalFile: "المجلة",
  certificateFile: "الشهادة",
  other: "إضافي",
  invoiceFile: "الفاتورة",
  confirmationFile: "تأكيد الفاتورة",
  declarationFile: "الإقرار",
};

const ITEM_FIELD_REGEX = /^file__(.+)$/;
const RESEARCH_FILE_REGEX = /^add(\d+)_([A-Za-z]+)$/;
const ENTRY_ATTACHMENT_FIELD_REGEX =
  /^internationalResearchEvaluation\[(\d+)\]\[attachments\]\[([^[\]]+)\]$/;


const stripIndexes = (itemPath) => itemPath.replace(/\.\d+(?=\.|$)/g, "");

 
const itemLabel = (itemPath) => {
  let normalized = String(itemPath || "")
    .replace(/\[([^\]]+)\]/g, ".$1")
    .replace(/^\./, "")
    .replace(/\.$/, "");
  
  normalized = normalized.replace(/\.(?:file|proof)$/i, "");
  const label = ITEM_LABELS[stripIndexes(normalized)] || DEFAULT_LABEL;
  const indexes = normalized.match(/\.\d+(?=\.|$)/g) || [];
  return indexes.length
    ? `${label} ${indexes.map((part) => Number(part.slice(1)) + 1).join(" ")}`
    : label;
};

const researchFileLabel = (index, suffix) => `بحث ${Number(index) + 1} ${suffix}`;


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

 
const labelForField = (fieldname = "") => {
  const field = String(fieldname);
  for (const [regex, buildLabel] of FIELD_LABELERS) {
    const match = regex.exec(field);
    if (match) return buildLabel(match);
  }
  return DEFAULT_LABEL;
};

 
const sanitizeFileBaseName = (value) =>
  String(value || "")
    .normalize("NFC")
    .replace(/[/\\:*?"<>|]/g, "")
    .replace(/[^\p{L}\p{N}\p{M}_\-\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_BASE_NAME_LENGTH)
    .replace(/[_\-.]+$/, "");

 
const draftNumber = (value) => {
  const text = String(value || "").trim();
  if (!text) return "0000";
  const hex = text.replace(/[^0-9a-f]/gi, "").slice(-6);
  if (hex) return String(parseInt(hex, 16) % 10000).padStart(4, "0");
  const digits = text.replace(/\D/g, "").slice(-4);
  return digits ? digits.padStart(4, "0") : "0000";
};

 
const buildReadableBaseName = (label, applicationCode, draftId) => {
  const safeLabel = sanitizeFileBaseName(label) || DEFAULT_LABEL;
  const safeCode = sanitizeFileBaseName(applicationCode);
  if (safeCode) return `${safeCode}-${safeLabel}`;
  return `${TEMP_PREFIX}-${draftNumber(draftId)}-${safeLabel}`;
};

 
const labelFromStoredName = (fileName) => {
  let name = String(fileName || "");
  try {
    name = decodeURIComponent(name);
  } catch {
    
  }
  const base = path.basename(name, path.extname(name));
  const cleaned = base
    .replace(new RegExp(`^${TEMP_PREFIX}-[A-Za-z0-9]+-`), "")
    .replace(/^[A-Za-z]+-\d{4}-/, "")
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

 
const resolveUniquePath = async (dir, base, ext) => {
  let candidate = path.join(dir, `${base}${ext}`);
  for (let counter = 2; await fileExists(candidate); counter += 1) {
    candidate = path.join(dir, `${base}-${counter}${ext}`);
  }
  return candidate;
};

 
const relativeUrl = (absolutePath) => {
  const relative = path
    .relative(UPLOADS_ROOT, path.resolve(absolutePath))
    .split(path.sep)
    .map(encodeOnce)
    .join("/");
  return `/uploads/${relative}`;
};

 
const renameStoredFile = async (
  currentPath,
  { label, applicationCode, draftId, overwrite = false } = {},
) => {
  if (!currentPath) return null;

  const absolute = path.resolve(currentPath);
  if (!absolute.startsWith(UPLOADS_ROOT + path.sep)) return null;

  const base = buildReadableBaseName(label, applicationCode, draftId);
  const extension = safeExtension(absolute);
  const desired = path.join(path.dirname(absolute), `${base}${extension}`);
  
  if (desired === absolute) {
    return { path: absolute, fileName: path.basename(absolute), url: relativeUrl(absolute) };
  }
  
  const desiredPath = path.join(path.dirname(absolute), `${base}${extension}`);
  const target = overwrite ? desiredPath : await resolveUniquePath(path.dirname(absolute), base, extension);
  if (overwrite) await fs.promises.rm(target, { force: true });

  try {
    await fs.promises.rename(absolute, target);
  } catch (err) {
    if (err.code === "ENOENT") return null; 
    throw err;
  }

  return { path: target, fileName: path.basename(target), url: relativeUrl(target) };
};

 
const renameUploadedFile = async (file, { label, applicationCode, applicationId } = {}) => {
  if (!file?.path) return;
  
  const draftId = applicationId || file.filename || file.originalname;

  const result = await renameStoredFile(file.path, {
    label,
    applicationCode,
    draftId,
    overwrite: true,
  });
  if (!result) return;

  file.path = result.path;
  file.filename = result.fileName;
  file.originalName ||= file.originalname;
  file.attachmentLabel = label;
};

 
const renameUploadedFiles = async (files = [], options = {}) => {
  for (const file of files) {
    await renameUploadedFile(file, {
      label: labelForField(file?.fieldname),
      applicationCode: options.applicationCode,
      applicationId: options.applicationId,
    });
  }
};

 
const restoreCleanFileNames = async ({ files = [], applicationCode, applicationId, freedUrls = [] } = {}) => {
  const urlMap = new Map();
  if (!files.length) return urlMap;

  
  
  const ownedUrls = new Set(
    files.filter((file) => file?.path).map((file) => diskPathToUrl(path.resolve(file.path))),
  );
  const freed = freedUrls.filter((url) => !ownedUrls.has(url));
  if (freed.length) {
    await Promise.allSettled(freed.map((url) => safeUnlinkByUrl(url)));
  }

  for (const file of files) {
    if (!file?.path || !file?.fieldname) continue;

    const label = labelForField(file.fieldname);
    if (!label || label === DEFAULT_LABEL) continue; 

    const currentPath = path.resolve(file.path);
    const ext = safeExtension(currentPath);
    const cleanBase = buildReadableBaseName(label, applicationCode, applicationId);
    const cleanPath = path.join(path.dirname(currentPath), `${cleanBase}${ext}`);
    if (cleanPath === currentPath) continue;

    
    const currentBase = path.basename(currentPath, ext);
    if (currentBase !== cleanBase && !currentBase.startsWith(`${cleanBase}-`)) continue;

    let isFree = false;
    try {
      isFree = !(await fileExists(cleanPath));
    } catch (err) {
      log.warn("files.cleanNames.exists", { path: cleanPath, code: err?.code, message: err?.message });
      isFree = false;
    }
    if (!isFree) continue;

    
    const oldUrl = diskPathToUrl(currentPath);
    try {
      await fs.promises.rename(currentPath, cleanPath);
    } catch (err) {
      
      log.warn("files.cleanNames.rename", {
        from: currentPath,
        to: cleanPath,
        code: err?.code,
        message: err?.message,
      });
      continue;
    }
    const newUrl = diskPathToUrl(cleanPath);
    const fileName = path.basename(cleanPath);

    file.path = cleanPath;
    file.filename = fileName;
    if (oldUrl !== newUrl) urlMap.set(oldUrl, { newUrl, fileName });
  }
  return urlMap;
};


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
  
  const embeddedUrls = collectEmbeddedFileUrls(data);
  const urls = [...new Set([...docs.map((doc) => doc.url), ...embeddedUrls].filter(Boolean))];
  if (!urls.length) return { application, renamed: 0 };

  const urlMap = new Map();
  const dbUpdates = [];

  
  
  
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
  replaceUrlsInApplication,
};