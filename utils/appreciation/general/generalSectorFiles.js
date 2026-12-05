// مساعدات ملفات الطلبات لجائزة التقديرية — القطاع العلمي (نسخة القطاع من الملف المشترك):
//  - ملفات عناصر الأنشطة المدمجة (pdf/image) تُجمَّع مباشرة كروابط في المستند،
//    وتُحفظ تفاصيلها في مجموعة Attachment (itemType + itemId).
// القطاع العلمي بلا قسم أبحاث — لا توجد ملفات add{index}_{category} هنا.

const { fileToUrl } = require("./files");

/*
 * تنظيف اسم المرفق (حماية من prototype pollution):
 *  - خالٍ أو أطول من 255 → مرفوض
 *  - تُستبدل النقطة بـ "_" لأن Mongoose Map لا تقبل مفاتيح فيها "."
 */
const UNSAFE_KEY_SEGMENTS = new Set(["__proto__", "constructor", "prototype"]);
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
 * مسارات العناصر اللي وصل ملف إثباتها باسم <مسار العنصر>[proof] في multipart.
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

/* حقول الملف المفرد التي يدعمها أي عنصر نشاط */
const ITEM_FILE_FIELDS = ["pdf", "image"];

/*
 * تجمع كل مراجع الملفات من شجرة عناصر الأنشطة:
 * يتحوّل كل عنصر (node) فيه pdf أو image إلى { itemType, itemId, category, url }
 *  - itemType = اسم الحقل الذي يقع العنصر تحته (مثل publishedWorks / awardsGrantsPatents)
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
 * الاستمارة تعرض إثباتًا واحدًا لكل صف (نطاق + نوع) مع عدّاد، لكن الباك
 * يستقبل عنصرًا مستقلًا لكل وحدة في العدّاد. ننسخ رابط الإثبات من العنصر
 * الذي يحمله إلى بقية عناصر الصف نفسه، حتى تجد قاعدة «ملف إثبات لكل عنصر»
 * ملفًا فعليًا مع إبقاء ملف واحد على القرص بدل تكراره بعدد العناصر.
 */
const COUNTED_ITEM_GROUP_KEYS = [
  ["awardsGrantsPatents", ["scope", "kind"]],
  ["scientificBodyMembership", ["type"]],
  ["conferenceParticipation", ["type"]],
  ["reviewActivities", ["type"]],
  ["fundedResearch", ["role"]],
];

const hasText = (value) => typeof value === "string" && value.trim() !== "";
const hasItemFile = (node) => ITEM_FILE_FIELDS.some((field) => hasText(node?.[field]));

const shareCountedGroupItemFiles = (scientificActivity) => {
  if (!isTraversable(scientificActivity)) return;

  for (const [group, keyFields] of COUNTED_ITEM_GROUP_KEYS) {
    const entries = scientificActivity[group];
    if (!Array.isArray(entries)) continue;

    const rows = new Map();
    for (const entry of entries) {
      if (!isTraversable(entry)) continue;
      const keyValues = keyFields.map((field) => String(entry[field] ?? "").trim());
      // عنصر قديم بلا هوية صف كاملة لا نشارك ملفه (قد يكون بقايا فهارس قديمة).
      if (keyValues.some((value) => !value)) continue;
      const signature = keyValues.join("\u0000");
      const row = rows.get(signature);
      if (row) row.push(entry);
      else rows.set(signature, [entry]);
    }

    for (const row of rows.values()) {
      const source = row.find(hasItemFile);
      if (!source) continue;
      for (const entry of row) {
        if (hasItemFile(entry)) continue;
        for (const field of ITEM_FILE_FIELDS) {
          if (hasText(source[field])) entry[field] = source[field];
        }
      }
    }
  }
};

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
  normalizeItemFieldPath,
  uploadedProofItemPaths,
  sanitizeAttachmentKey,
  ITEM_FILE_FIELDS,
  collectItemFileRefs,
  collectEmbeddedFileUrls,
  shareCountedGroupItemFiles,
  mergeItemFiles,
};
