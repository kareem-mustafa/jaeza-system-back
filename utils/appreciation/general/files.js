// أدوات الجائزة التقديرية للقطاع العام: getRequestFiles، groupFilesByEntryIndex، fileToUrl، diskPathToUrl، urlToDiskPath، safeDecode، encodeOnce، encodeUrlSegment، contentDisposition، safeUnlink، safeUnlinkByUrl، deleteMulterFiles، normalizeItemFieldPath، uploadedProofItemPaths، sanitizeAttachmentKey، ITEM_FILE_FIELDS، collectItemFileRefs، collectEmbeddedFileUrls، mergeItemFiles، ITEM_LABELS، labelForField، sanitizeFileBaseName، draftNumber، labelFromStoredName، buildReadableBaseName، resolveUniquePath، relativeUrl، restoreCleanFileNames، renameStoredFile، renameUploadedFile، renameUploadedFiles، renameApplicationFiles، replaceUrlsInApplication.
const fs = require("fs");
const path = require("path");
const { baseUploadsDir } = require("./multer");
const { RESEARCH_FILE_CATEGORIES } = require("../../../models/global/Attachment");

const ENTRY_FILE_FIELD_REGEX = /^add(\d+)_([A-Za-z]+)$/;
const UPLOADS_URL_PREFIX = /^\/?uploads\//;
const UPLOADS_ROOT = path.resolve(baseUploadsDir);


 
const safeDecode = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

 
const encodeOnce = (value) => encodeURIComponent(safeDecode(String(value ?? "")));

 
const encodeUrlSegment = (value) =>
  safeDecode(String(value ?? "")).replace(/[%#?]/g, (char) => encodeURIComponent(char));


 
const diskPathToUrl = (absolutePath) => {
  const relative = path
    .relative(UPLOADS_ROOT, path.resolve(absolutePath))
    .split(path.sep)
    .map(encodeUrlSegment)
    .join("/");
  return `/uploads/${relative}`;
};

const fileToUrl = (file) => diskPathToUrl(file.path);

 
const urlToDiskPath = (url) => {
  const relative = safeDecode(String(url).replace(UPLOADS_URL_PREFIX, ""));
  const resolved = path.resolve(UPLOADS_ROOT, relative);
  if (!resolved.startsWith(UPLOADS_ROOT + path.sep)) throw new Error("Invalid upload path");
  return resolved;
};

 
const contentDisposition = (fileName, type = "attachment") => {
  const raw = String(fileName || "file");
  const asciiFallback = raw.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_").trim() || "file";
  return `${type}; filename="${asciiFallback}"; filename*=UTF-8''${encodeOnce(raw)}`;
};


const getRequestFiles = (req) => (Array.isArray(req.files) ? req.files : []);

 
const groupFilesByEntryIndex = (files) => {
  const grouped = new Map();

  for (const file of files) {
    const match = ENTRY_FILE_FIELD_REGEX.exec(file.fieldname);
    if (!match) continue;

    const [, index, category] = match;
    if (!RESEARCH_FILE_CATEGORIES.includes(category)) continue;

    const entryIndex = Number(index);
    if (!grouped.has(entryIndex)) grouped.set(entryIndex, new Map());
    grouped.get(entryIndex).set(category, file);
  }

  return grouped;
};


 
const safeUnlink = async (filePath) => {
  if (!filePath) return false;
  try {
    await fs.promises.unlink(filePath);
    return true;
  } catch (err) {
    if (err.code !== "ENOENT") console.error("unlink failed:", err.message);
    return false;
  }
};

const safeUnlinkByUrl = async (url) => {
  if (url) await safeUnlink(urlToDiskPath(url));
};

const deleteMulterFiles = async (files = []) => {
  await Promise.all(files.map((file) => safeUnlink(file.path)));
};

const UNSAFE_KEY_SEGMENTS = new Set(["__proto__", "constructor", "prototype"]);
const sanitizeAttachmentKey = (raw) => {
  const key = String(raw || "").trim();
  if (!key || key.length > 255) return null;
  if (key.split(".").some((segment) => UNSAFE_KEY_SEGMENTS.has(segment))) {
    return null;
  }
  return key.replace(/\./g, "_");
};

 
const isTraversable = (value) =>
  !!value &&
  typeof value === "object" &&
  !(value instanceof Date) &&
  !value._bsontype;

 
const normalizeItemFieldPath = (raw) =>
  String(raw || "")
    .replace(/\[([^\]]+)\]/g, ".$1")
    .replace(/^\./, "")
    .replace(/\.$/, "");

 
const ITEM_FILE_ROOTS = new Set(["scientificActivity", "internationalPublishing"]);

 
const PROOF_UPLOAD_FIELD_REGEX = /^(.+)\[proof\]$/i;
const ITEM_UPLOAD_FIELD_REGEX = /^(?:file|image|pdf)__(.+)$/i;

const uploadedProofItemPaths = (files = []) => {
  const flat = Array.isArray(files) ? files : Object.values(files || {}).flat();
  const paths = new Set();

  for (const file of flat) {
    const fieldname = file?.fieldname || "";
    // الواجهة ترسل الملف الجديد باسم file__<المسار> والقديم باسم <المسار>[proof].
    const match = ITEM_UPLOAD_FIELD_REGEX.exec(fieldname) || PROOF_UPLOAD_FIELD_REGEX.exec(fieldname);
    if (!match) continue;

    const segments = normalizeItemFieldPath(match[1]).split(".");
    if (!ITEM_FILE_ROOTS.has(segments[0])) continue;
    if (segments.some((segment) => UNSAFE_KEY_SEGMENTS.has(segment))) continue;
    paths.add(segments.join("."));
  }
  return paths;
};

 
const ITEM_FILE_FIELDS = ["file"];

 
const collectItemFileRefs = (scientificActivity, internationalPublishing) => {
  const refs = [];

  const visit = (node, itemType) => {
    if (!isTraversable(node)) return;

    if (Array.isArray(node)) {
      for (const item of node) visit(item, itemType);
      return;
    }

    for (const field of ITEM_FILE_FIELDS) {
      const url = node[field];
      if (typeof url === "string" && url) {
        refs.push({ itemType, itemId: node._id, category: field, url });
      }
    }

    for (const [key, child] of Object.entries(node)) {
      if (key === "_id" || ITEM_FILE_FIELDS.includes(key)) continue;
      if (isTraversable(child)) visit(child, key);
    }
  };

  if (scientificActivity) visit(scientificActivity, "scientificActivity");
  if (internationalPublishing) {
    visit(internationalPublishing, "internationalPublishing");
  }

  return refs;
};

 
const collectEmbeddedFileUrls = (data) =>
  collectItemFileRefs(data?.scientificActivity, data?.internationalPublishing)
    .map((ref) => ref.url)
    .filter(Boolean);

 
 
const mergeItemFiles = (oldRoot, newRoot) => {
  if (!oldRoot || !newRoot) return;

  
  const oldById = new Map();
  const collect = (node) => {
    if (!isTraversable(node)) return;
    if (Array.isArray(node)) {
      for (const item of node) collect(item);
      return;
    }
    if (node._id) oldById.set(String(node._id), node);
    for (const child of Object.values(node)) collect(child);
  };
  collect(oldRoot);

  const merge = (oldNode, newNode) => {
    if (!isTraversable(newNode)) return;

    if (Array.isArray(newNode)) {
      const oldArr = Array.isArray(oldNode) ? oldNode : [];
      newNode.forEach((item, idx) => {
        let oldItem = null;
        if (item && typeof item === "object" && item._id) {
          oldItem = oldById.get(String(item._id)) ?? null;
        } else {
          oldItem = oldArr[idx] ?? null; 
        }
        
        
        if (item && typeof item === "object" && !item._id && oldItem?._id) {
          item._id = oldItem._id;
        }
        merge(oldItem, item);
      });
      return;
    }

    const oldTarget =
      newNode._id && oldById.has(String(newNode._id))
        ? oldById.get(String(newNode._id))
        : oldNode;

    if (oldTarget && typeof oldTarget === "object") {
      if (!newNode._id && oldTarget._id) newNode._id = oldTarget._id;
      if (newNode.file === undefined && oldTarget.file) {
        newNode.file = oldTarget.file;
      }
    }

    for (const [key, child] of Object.entries(newNode)) {
      if (key === "_id" || ITEM_FILE_FIELDS.includes(key)) continue;
      if (isTraversable(child)) {
        merge(oldTarget ? oldTarget[key] : null, child);
      }
    }
  };

  merge(oldRoot, newRoot);
};

// «academicActivities» نسخة مرآة من (thesisSupervision / publishedWorks /
// reviewActivities) العلوية في التقديرية-عام: الواجهة تعرض العلوية وترفع
// ملفاتها عليها، فأي ملف لازم يتحفظ في النسختين بنفس الرابط — وإلا تضيع
// شواهد academicActivities من الداتا بيز ولا تُسترجع عند التعديل.
const ACADEMIC_COUNTED_RELS = [
  "thesisSupervision.isSupervised",
  "reviewActivities.isInternational",
  "reviewActivities.isThesis",
  "reviewActivities.isBook",
  "reviewActivities.isPromotionCommittee",
];

const academicMirrorPath = (raw) => {
  const itemPath = normalizeItemFieldPath(raw);
  const aaPrefix = "scientificActivity.academicActivities.";
  const topPrefix = "scientificActivity.";
  const relOf = (prefix) =>
    itemPath.startsWith(prefix) ? itemPath.slice(prefix.length) : null;
  const rel = relOf(aaPrefix) ?? relOf(topPrefix);
  if (!rel) return null;
  const isAcademicRel =
    ACADEMIC_COUNTED_RELS.includes(rel) || /^publishedWorks\.\d+$/.test(rel);
  if (!isAcademicRel) return null;
  return itemPath.startsWith(aaPrefix) ? `${topPrefix}${rel}` : `${aaPrefix}${rel}`;
};

const getPathValue = (root, path) =>
  String(path)
    .split(".")
    .reduce((acc, key) => (acc == null ? acc : acc[key]), root);

const ensurePathObject = (root, path) => {
  const parts = String(path).split(".");
  let current = root;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    if (!current[key] || typeof current[key] !== "object") {
      current[key] = /^\d+$/.test(parts[i + 1]) ? [] : {};
    }
    current = current[key];
  }
  const last = parts[parts.length - 1];
  if (!current[last] || typeof current[last] !== "object") current[last] = {};
  return current[last];
};

// يوحّد ملفات النسختين على رابط واحد (العلوية هي المعيارية في الواجهة وتكسب
// عند اختلاف الرابطين)، ويُنشئ صف/عنصر النسخة المقابلة لو غائب.
const mirrorAcademicActivityFiles = (scientificActivity) => {
  if (!scientificActivity || typeof scientificActivity !== "object") return;

  for (const rel of ACADEMIC_COUNTED_RELS) {
    const topItem = getPathValue(scientificActivity, rel);
    const aaItem = getPathValue(scientificActivity, `academicActivities.${rel}`);
    const file = topItem?.file || aaItem?.file;
    if (!file) continue;
    ensurePathObject(scientificActivity, rel).file = file;
    ensurePathObject(scientificActivity, `academicActivities.${rel}`).file = file;
  }

  const topWorks = Array.isArray(scientificActivity.publishedWorks)
    ? scientificActivity.publishedWorks
    : [];
  const aaWorks = Array.isArray(scientificActivity.academicActivities?.publishedWorks)
    ? scientificActivity.academicActivities.publishedWorks
    : [];
  const worksCount = Math.max(topWorks.length, aaWorks.length);
  for (let idx = 0; idx < worksCount; idx++) {
    const file = topWorks[idx]?.file || aaWorks[idx]?.file;
    if (!file) continue;
    if (!Array.isArray(scientificActivity.publishedWorks)) {
      scientificActivity.publishedWorks = [];
    }
    if (!scientificActivity.publishedWorks[idx] || typeof scientificActivity.publishedWorks[idx] !== "object") {
      scientificActivity.publishedWorks[idx] = {};
    }
    scientificActivity.publishedWorks[idx].file = file;

    scientificActivity.academicActivities ??= {};
    if (!Array.isArray(scientificActivity.academicActivities.publishedWorks)) {
      scientificActivity.academicActivities.publishedWorks = [];
    }
    const aaList = scientificActivity.academicActivities.publishedWorks;
    if (!aaList[idx] || typeof aaList[idx] !== "object") aaList[idx] = {};
    aaList[idx].file = file;
  }
};

const log = require("../../../utils/logger");

const TEMP_PREFIX = "tmp";
const DEFAULT_LABEL = "ملف";
const MAX_BASE_NAME_LENGTH = 120;


const ITEM_LABELS = {
  "internationalPublishing": "إثبات النشر العلمي",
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
  "scientificActivity.conferenceParticipation.isOrganizing": "تنظيم مؤتمر",
  "scientificActivity.thesisSupervision.isSupervised": "إشراف رسائل",
  "scientificActivity.publishedWorks": "مؤلف علمي",
  "scientificActivity.reviewActivities.isInternational": "تحكيم دولي",
  "scientificActivity.reviewActivities.isThesis": "تحكيم رسائل",
  "scientificActivity.reviewActivities.isBook": "تحكيم كتاب",
  "scientificActivity.reviewActivities.isPromotionCommittee": "تحكيم لجان ترقيات",
  "scientificActivity.academicActivities.thesisSupervision.isSupervised": "إشراف رسائل",
  "scientificActivity.academicActivities.publishedWorks": "مؤلف علمي",
  "scientificActivity.academicActivities.reviewActivities.isInternational": "تحكيم دولي",
  "scientificActivity.academicActivities.reviewActivities.isThesis": "تحكيم رسائل",
  "scientificActivity.academicActivities.reviewActivities.isBook": "تحكيم كتاب",
  "scientificActivity.academicActivities.reviewActivities.isPromotionCommittee": "تحكيم لجان ترقيات",
  "scientificActivity.fundedResearch.isMain": "بحث ممول رئيسي",
  "scientificActivity.fundedResearch.isParticipant": "بحث ممول مشارك",
  "scientificActivity.fundedResearch.isCenterOrLab": "مركز بحثي",
  "scientificActivity.fundedResearch.isUni": "بحث ممول جامعي",
  "scientificActivity.communityActivities": "نشاط مجتمعي",
  "scientificActivity.administrativePositions": "منصب إداري",
};

const ITEM_FIELD_REGEX = /^file__(.+)$/;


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


const PROOF_FIELD_REGEX = /^(.+)\[proof\]$/i;
const FIELD_LABELERS = [
  [ITEM_FIELD_REGEX, ([, itemPath]) => itemLabel(itemPath)],
  [PROOF_FIELD_REGEX, ([, itemPath]) => itemLabel(itemPath)],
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
  if (safeCode) {
    
    const prefix = "الملف الخاص بـ ";
    const suffix = " للطلب رقم " + safeCode;
    const budget = Math.max(20, MAX_BASE_NAME_LENGTH - prefix.length - suffix.length);
    return prefix + safeLabel.slice(0, budget) + suffix;
  }
  return [TEMP_PREFIX, draftNumber(draftId), safeLabel].join("-");
};

 
const labelFromStoredName = (fileName) => {
  let name = String(fileName || "");
  try {
    name = decodeURIComponent(name);
  } catch {
    
  }
  const base = path.basename(name, path.extname(name));
  
  const owned = base.match(/^الملف الخاص بـ (.+?) للطلب رقم /);
  if (owned) return sanitizeFileBaseName(owned[1]) || DEFAULT_LABEL;
  const cleaned = base
    .replace(new RegExp(`^${TEMP_PREFIX}-[A-Za-z0-9]+-`), "")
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

 
const resolveUniquePath = async (dir, base, ext) => {
  let candidate = path.join(dir, `${base}${ext}`);
  for (let counter = 2; await fileExists(candidate); counter += 1) {
    candidate = path.join(dir, `${base}-${counter}${ext}`);
  }
  return candidate;
};

 
const relativeUrl = (absolutePath) => diskPathToUrl(absolutePath);

 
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
  getRequestFiles,
  groupFilesByEntryIndex,
  fileToUrl,
  diskPathToUrl,
  urlToDiskPath,
  safeDecode,
  encodeOnce,
  encodeUrlSegment,
  contentDisposition,
  safeUnlink,
  safeUnlinkByUrl,
  deleteMulterFiles,
  normalizeItemFieldPath,
  uploadedProofItemPaths,
  sanitizeAttachmentKey,
  ITEM_FILE_FIELDS,
  collectItemFileRefs,
  collectEmbeddedFileUrls,
  mergeItemFiles,
  academicMirrorPath,
  mirrorAcademicActivityFiles,
  ITEM_LABELS,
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
  replaceUrlsInApplication,
};
