// عنصر بحث القطاع العام: نفس حقول journalEntry مع حالة الاعتماد والمرفقات (بدون البيانات المالية).
const journalEntrySchema = require("../../../subschemas/journalEntry");

// القطاع العام من غير أي حاجات مالية، فالفئات المالية (invoice/confirmation/declaration) مستبعدة.
const GENERAL_RESEARCH_FILE_CATEGORIES = [
  "journalFile",
  "certificateFile",
  "other",
];

// جائزة التفوق: الأبحاث العلمية WOS فقط — بنستبعد تصنيف Scopus من المخطط المشترك.
const generalSectorResearchEntrySchema = journalEntrySchema
  .clone()
  .omit(["scopusClassification"]);

generalSectorResearchEntrySchema.add({
  status: {
    type: String,
    enum: ["pending", "approved", "rejected"],
    default: "pending",
  },
  rejectionReason: {
    type: String,
    default: null,
  },
  attachments: {
    type: Map,
    of: String,
    default: () => new Map(),
    validate: {
      validator(map) {
        if (!map) return true;
        for (const key of map.keys()) {
          if (!GENERAL_RESEARCH_FILE_CATEGORIES.includes(key)) return false;
        }
        return true;
      },
      message: "نوع المرفق غير صالح",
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
