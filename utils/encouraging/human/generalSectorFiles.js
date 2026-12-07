// مساعدات ملفات الطلبات المشتركة بين الجوائز (القطاع العام + العلوم الإنسانية):
//  - ملفات الأبحاث: add{index}_{category} (نفس أسلوب النشر العلمي).
//  - ملفات عناصر الأنشطة المدمجة (pdf/image) تُجمَّع مباشرة كروابط في المستند،
//    وتُحفظ تفاصيلها في مجموعة Attachment (itemType + itemId).
// فئات ملفات البحث تختلف بين الجوائز، فتُمرَّر من موديل كل جائزة.

const { fileToUrl } = require("./files");

const RESEARCH_FILE_REGEX = /^add(\d+)_([A-Za-z]+)$/;

/*
 * صيغة المرفقات المباشرة من الواجهة الأمامية:
 *   internationalResearchEvaluation[{idx}][attachments][{اسم المرفق أو الملف}]
 * الاسم حر (مثل "2_scanned.pdf") — صورة أو ملف، ومفتاح المرفق هو نفسه.
 */
const ENTRY_ATTACHMENT_FIELD_REGEX = /^internationalResearchEvaluation\[(\d+)\]\[attachments\]\[([^\[\]]+)\]$/;

/* مقاطع خطرة ممنوعة كأسماء مرفقات (حماية من prototype pollution) */
const UNSAFE_KEY_SEGMENTS = new Set(["__proto__", "constructor", "prototype"]);

/*
 * تنظيف اسم المرفق:
 *  - خالٍ أو أطول من 255 → مرفوض
 *  - مقاطع خطرة → مرفوض
 *  - تُستبدل النقطة بـ "_" لأن Mongoose Map لا تقبل مفاتيح فيها "."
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

/* كائن يمكن التنقل داخله (ليس Date ولا ObjectId) */
const isTraversable = (value) =>
  !!value &&
  typeof value === "object" &&
  !(value instanceof Date) &&
  !value._bsontype;

/* تجميع ملفات الأبحاث: index البحث → (مفتاح مرفق → ملف).
 * يدعم صيغتين:
 *   add{index}_{category} (نفس أسلوب النشر العلمي، الفئة من القائمة المسموحة)
 *   internationalResearchEvaluation[{index}][attachments][{اسم حر}]
 */
const groupResearchFilesByIndex = (files = [], categories = []) => {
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
    if (!categories.includes(category)) continue;
    put(entryIndex, category, file);
  }
  return grouped;
};

/*
 * مسارات ملفات عناصر الأنشطة قد تصل بنقطتين (scientificActivity.a.b)
 * أو بأقواس مربعة (scientificActivity[a][b]) — نطبعها لنقاط قبل التقسيم.
 */
const normalizeItemFieldPath = (raw) =>
  String(raw || "")
    .replace(/\[([^\]]+)\]/g, ".$1")
    .replace(/^\./, "")
    .replace(/\.$/, "");

/* الجذور المسموح أن تحمل عناصر ملفات (نفس القائمة في applicationFactory) */
const ITEM_FILE_ROOTS = new Set(["scientificActivity", "internationalPublishing"]);

/*
 * مسارات عناصر اللي وصل ملف إثباتها باسم <مسار العنصر>[proof] في multipart.
 * القاعدة اللي بتشترط الإثبات عند التقديم بتتنادى في الـ validate middleware
 * قبل ما applyItemFiles يحوّل [proof] إلى pdf — فبنرجّع المسارات الجاهزة
 * عشان القاعدة تعتبر العنصر اللي عليه ملف مرفوع كمُوثَّق.
 */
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

/* حقول الملف المفرد التي يدعمها أي عنصر نشاط */
const ITEM_FILE_FIELDS = ["pdf", "image"];

/*
 * تجمع كل مراجع الملفات من شجرة عناصر الأنشطة:
 * يتحوّل كل عنصر (node) فيه pdf أو image إلى { itemType, itemId, category, url }
 *  - itemType = اسم الحقل الذي يقع العنصر تحته (مثل publishedWorks / award)
 *  - itemId   = معرّف العنصر الفرعي _id (ثابت لربط مرفقاته في Attachment)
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
 * تدمج الملفات القديمة (pdf/image) في العناصر الجديدة.
 * المطابقة بالـ _id أولًا، وإذا لم يكن للعنصر الجديد _id نرجع إلى الموقع (نفس الترتيب).
 * هذه الحقول لا تأتي من الفاليديشن، فيجب الحفاظ عليها من المستند القديم.
 */
const mergeItemFiles = (oldRoot, newRoot) => {
  if (!oldRoot || !newRoot) return;

  // فهرس كل عنصر قديم بالـ _id (للمطابقة الصريحة)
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
          oldItem = oldArr[idx] ?? null; // بدائل بالموقع عندما لا يوجد _id
        }
        // الواجهة لا ترسل _id لعناصر النشاط؛ نحافظ على الـ_id القديم حتى لا
        // تتغيّر هوية العنصر ويحذف syncItemAttachmentDocs ملفاته على أنها قديمة.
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