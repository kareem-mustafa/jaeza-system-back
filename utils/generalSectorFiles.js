// أدوات مشترك: groupResearchFilesByIndex، researchAttachmentsFromFiles، normalizeItemFieldPath، uploadedProofItemPaths، sanitizeAttachmentKey، ITEM_FILE_FIELDS، collectItemFileRefs، collectEmbeddedFileUrls.
const { fileToUrl } = require("./files");

const RESEARCH_FILE_REGEX = /^add(\d+)_([A-Za-z]+)$/;

 
const ENTRY_ATTACHMENT_FIELD_REGEX = /^internationalResearchEvaluation\[(\d+)\]\[attachments\]\[([^\[\]]+)\]$/;

 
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

 
const groupResearchFilesByIndex = (files = [], categories = []) => {
  const grouped = new Map();

  const put = (entryIndex, category, file) => {
    if (!grouped.has(entryIndex)) grouped.set(entryIndex, new Map());
    const map = grouped.get(entryIndex);

    
    let key = category;
    if (map.has(key)) {
      let n = 1;
      while (map.has(`${key}_${n}`)) n++;
      key = `${key}_${n}`;
    }
    map.set(key, file);
  };

  for (const file of files) {
    const direct = ENTRY_ATTACHMENT_FIELD_REGEX.exec(file.fieldname);
    if (direct) {
      const key = sanitizeAttachmentKey(direct[2]);
      if (!key) continue;
      put(Number(direct[1]), key, file);
      continue;
    }

    const match = RESEARCH_FILE_REGEX.exec(file.fieldname);
    if (!match) continue;
    const entryIndex = Number(match[1]);
    const category = match[2];
    if (!categories.includes(category)) continue;
    put(entryIndex, category, file);
  }
  return grouped;
};

 
const normalizeItemFieldPath = (raw) =>
  String(raw || "")
    .replace(/\[([^\]]+)\]/g, ".$1")
    .replace(/^\./, "")
    .replace(/\.$/, "");

 
const ITEM_FILE_ROOTS = new Set(["scientificActivity", "internationalPublishing"]);

 
const uploadedProofItemPaths = (files = []) => {
  const flat = Array.isArray(files) ? files : Object.values(files || {}).flat();
  const paths = new Set();

  for (const file of flat) {
    const match = /^(.+)\[proof\]$/i.exec(file?.fieldname || "");
    if (!match) continue;

    const segments = normalizeItemFieldPath(match[1]).split(".");
    if (!ITEM_FILE_ROOTS.has(segments[0])) continue;
    if (segments.some((segment) => UNSAFE_KEY_SEGMENTS.has(segment))) continue;
    paths.add(segments.join("."));
  }
  return paths;
};

 
const researchAttachmentsFromFiles = (entryFiles) => {
  const attachments = {};
  if (entryFiles) {
    for (const [category, file] of entryFiles) {
      attachments[category] = fileToUrl(file);
    }
  }
  return attachments;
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
        merge(oldItem, item);
      });
      return;
    }

    const oldTarget =
      newNode._id && oldById.has(String(newNode._id))
        ? oldById.get(String(newNode._id))
        : oldNode;

    if (oldTarget && typeof oldTarget === "object") {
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

module.exports = {
  groupResearchFilesByIndex,
  researchAttachmentsFromFiles,
  normalizeItemFieldPath,
  uploadedProofItemPaths,
  sanitizeAttachmentKey,
  ITEM_FILE_FIELDS,
  collectItemFileRefs,
  collectEmbeddedFileUrls,
  mergeItemFiles,
};