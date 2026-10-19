// مساعدات ملفات القطاع العام (جائزة التفوق - العلوم):
//  - ملفات الأبحاث: add{index}_{category} (نفس أسلوب النشر العلمي).
//  - ملفات عناصر الأنشطة المدمجة (pdf/image) بتتجمّع مباشرة كروابط في المستند،
//    وتفاصيلها بتتحفظ في مجموعة Attachment (itemType + itemId).

const { fileToUrl } = require("../../files");
const {
  GENERAL_RESEARCH_FILE_CATEGORIES,
} = require("../../../models/superiority/general/researchEntry");

const RESEARCH_FILE_REGEX = /^add(\d+)_([A-Za-z]+)$/;

/*
 * صيغة المرفقات المباشرة من الفرونت:
 *   internationalResearchEvaluation[{idx}][attachments][{اسم المرفق أو الملف}]
 * الاسم حر (زي "2_scanned.pdf") — صورة أو ملف، ومفتاح المرفق هو نفسه.
 */
const ENTRY_ATTACHMENT_FIELD_REGEX = /^internationalResearchEvaluation\[(\d+)\]\[attachments\]\[([^\[\]]+)\]$/;

/* مقاطع خطرة ممنوعة كأسماء مرفقات (حماية من prototype pollution) */
const UNSAFE_KEY_SEGMENTS = new Set(["__proto__", "constructor", "prototype"]);

/*
 * تنظيف اسم المرفق:
 *  - خالي أو أطول من 255 → مرفوض
 *  - مقاطع خطرة → مرفوض
 *  - النقطة مستبدلة بـ "_" لأن Mongoose Map مبيقبلش مفاتيح فيها "."
 *    ("2_scanned.pdf" → "2_scanned_pdf")
 */
const sanitizeAttachmentKey = (raw) => {
  const key = String(raw || "").trim();
  if (!key || key.length > 255) return null;
  if (key.split(".").some((segment) => UNSAFE_KEY_SEGMENTS.has(segment))) {
    return null;
  }
  return key.replace(/\./g, "_");
};

/* كائن نقدر ندخل جواه (مش Date ولا ObjectId) */
const isTraversable = (value) =>
  !!value &&
  typeof value === "object" &&
  !(value instanceof Date) &&
  !value._bsontype;

/* تجميع ملفات الأبحاث: index البحث → (مفتاح مرفق → ملف).
 * بيدعم صيغتين:
 *   add{index}_{category} (نفس أسلوب النشر العلمي، الفئة من القائمة المسموحة)
 *   internationalResearchEvaluation[{index}][attachments][{اسم حر}]
 */
const groupResearchFilesByIndex = (files = []) => {
  const grouped = new Map();

  const put = (entryIndex, category, file) => {
    if (!grouped.has(entryIndex)) grouped.set(entryIndex, new Map());
    const map = grouped.get(entryIndex);

    // تجنّب تعارض المفاتيح داخل نفس البحث (ملفين بنفس الاسم)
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
    if (!GENERAL_RESEARCH_FILE_CATEGORIES.includes(category)) continue;
    put(entryIndex, category, file);
  }
  return grouped;
};

/* ملفات بحث (فئة → ملف) → { فئة: رابط } */
const researchAttachmentsFromFiles = (entryFiles) => {
  const attachments = {};
  if (entryFiles) {
    for (const [category, file] of entryFiles) {
      attachments[category] = fileToUrl(file);
    }
  }
  return attachments;
};

/* حقول الملف المفرد اللي بيدعمها أي عنصر نشاط */
const ITEM_FILE_FIELDS = ["pdf", "image"];

/*
 * بتجمع كل مراجع الملفات من شجرة عناصر الأنشطة:
 * كل عنصر (node) فيه pdf أو image بيتحوّل لـ { itemType, itemId, category, url }
 *  - itemType = اسم الحقل اللي العنصر تحته (زي publishedWorks / award)
 *  - itemId   = _id العنصر الفرعي (ثابت لربط مرفقاته في Attachment)
 */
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

/* كل روابط الملفات المدمجة في المستند (للمسح من الـ disk) */
const collectEmbeddedFileUrls = (data) =>
  collectItemFileRefs(data?.scientificActivity, data?.internationalPublishing)
    .map((ref) => ref.url)
    .filter(Boolean);

/*
 * بتدمج الملفات القديمة (pdf/image) في العناصر الجديدة.
 * المطابقة بالـ _id الأول، ولو العنصر الجديد مفيهوش _id بنرجع للموقع (نفس الترتيب).
 * الحقول دي مش بتيجي من الفاليديشن فلازم نحافظ عليها من المستند القديم.
 */
const mergeItemFiles = (oldRoot, newRoot) => {
  if (!oldRoot || !newRoot) return;

  // فهرس كل عنصر قديم بالـ _id (عشان المطابقة الصريحة)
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
          oldItem = oldArr[idx] ?? null; // fallback بالموقع لما _id مش موجود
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
      if (newNode.pdf === undefined && oldTarget.pdf) {
        newNode.pdf = oldTarget.pdf;
      }
      if (newNode.image === undefined && oldTarget.image) {
        newNode.image = oldTarget.image;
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
  GENERAL_RESEARCH_FILE_CATEGORIES,
  groupResearchFilesByIndex,
  researchAttachmentsFromFiles,
  sanitizeAttachmentKey,
  ITEM_FILE_FIELDS,
  collectItemFileRefs,
  collectEmbeddedFileUrls,
  mergeItemFiles,
};