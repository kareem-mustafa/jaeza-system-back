// عنصر بحث القطاع العام (جائزة الجامعة التشجيعية): نفس حقول journalEntry
// مع حالة الاعتماد والمرفقات (بدون البيانات المالية).
const journalEntrySchema = require("../../../subschemas/journalEntry");

// القطاع العام من غير أي حاجات مالية، فالفئات المالية (invoice/confirmation/declaration) مستبعدة.
const GENERAL_RESEARCH_FILE_CATEGORIES = [
  "journalFile",
  "certificateFile",
  "other",
];

/* أسماء المرفقات حرة (فئة معروفة أو اسم ملف/photo) — ممنوع فقط المقاطع الخطرة */
const UNSAFE_ATTACHMENT_KEY_SEGMENTS = new Set([
  "__proto__",
  "constructor",
  "prototype",
]);

const isValidAttachmentKey = (rawKey) => {
  const key = String(rawKey).trim();
  if (!key || key.length > 255) return false;
  return !key
    .split(".")
    .some((segment) => UNSAFE_ATTACHMENT_KEY_SEGMENTS.has(segment));
};

// جائزة الجامعة التشجيعية: الأبحاث العلمية WOS فقط — بنستبعد تصنيف Scopus من المخطط المشترك.
const generalSectorResearchEntrySchema = journalEntrySchema
  .clone()
  .omit(["scopusClassification", "isDrafted"]);

generalSectorResearchEntrySchema.add({
  /*
   * دور الباحث التراكمي (0.5 أول + 0.5 مراسل لكل بحث) — حقول خاصة بالتشجيعية
   * فقط داخل الـ clone، فلا تتأثر جائزة التفوق.
   */
  isFirstAuthor: { type: Boolean },
  isCorrespondingAuthor: { type: Boolean },
  researcherRoles: {
    type: [{ type: String, enum: ["باحث اول", "باحث مراسل", "غير ذلك"] }],
    default: undefined,
  },
  attachments: {
    type: Map,
    of: String,
    default: () => new Map(),
    validate: {
      validator(map) {
        if (!map) return true;
        for (const key of map.keys()) {
          if (!isValidAttachmentKey(key)) return false;
        }
        return true;
      },
      message: "اسم المرفق غير صالح",
    },
  },
});

generalSectorResearchEntrySchema.path("journalTitle").required(false);
generalSectorResearchEntrySchema.path("researchTitle").required(false);
generalSectorResearchEntrySchema.path("journalRole").required(false);

generalSectorResearchEntrySchema.pre("validate", function () {
  const rootDoc = this.ownerDocument();
  if (rootDoc?.status === "draft") return;

  if (!this.journalTitle || !String(this.journalTitle).trim()) {
    this.invalidate("journalTitle", "عنوان المجلة مطلوب عند تقديم الطلب");
  }

  if (!this.researchTitle || !String(this.researchTitle).trim()) {
    this.invalidate("researchTitle", "عنوان البحث مطلوب عند تقديم الطلب");
  }
});

module.exports = generalSectorResearchEntrySchema;
module.exports.GENERAL_RESEARCH_FILE_CATEGORIES = GENERAL_RESEARCH_FILE_CATEGORIES;
module.exports.isValidAttachmentKey = isValidAttachmentKey;
