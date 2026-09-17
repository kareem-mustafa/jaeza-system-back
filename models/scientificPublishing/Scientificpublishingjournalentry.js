const journalEntrySchema = require("../../subschemas/journalEntry");
const financialDetailsSchema = require("./financialDetails");
const { ALLOWED_CATEGORIES } = require("../../models/global/Attachment");

const scientificPublishingJournalEntrySchema = journalEntrySchema.clone();

scientificPublishingJournalEntrySchema.add({
  status: {
    type: String,
    enum: ["pending", "approved", "rejected"],
    default: "pending",
  },
  rejectionReason: {
    type: String,
    default: null,
  },
  financialDetails: financialDetailsSchema,
  attachments: {
    type: Map,
    of: String,
    default: () => new Map(),
    validate: {
      validator(map) {
        if (!map) return true;
        for (const key of map.keys()) {
          if (!ALLOWED_CATEGORIES.includes(key)) return false;
        }
        return true;
      },
      message: "نوع المرفق غير صالح",
    },
  },
});

// البحث والمجلة مش إجباريين على مستوى الداتابيز أساسًا — التنفيذ بيتم في الكونترولر
// لما الطلب بيتحول لـ pending. عشان النموذج draft يقدر يتسجل والبيانات ناقصة.
scientificPublishingJournalEntrySchema.path("journalTitle").required(false);
scientificPublishingJournalEntrySchema.path("researchTitle").required(false);
scientificPublishingJournalEntrySchema.path("journalRole").required(false);

const isDraftApp = (parent) => {
  if (!parent) return false;
  if (parent.status === "draft") return true;
  return false;
};

scientificPublishingJournalEntrySchema.pre("validate", function () {
  const parent = this.parent && this.parent ? this.parent() : null;
  if (isDraftApp(parent)) return;

  if (!this.journalTitle || !String(this.journalTitle).trim()) {
    this.invalidate("journalTitle", "عنوان المجلة مطلوب عند تقديم الطلب");
  }
  if (!this.researchTitle || !String(this.researchTitle).trim()) {
    this.invalidate("researchTitle", "عنوان البحث مطلوب عند تقديم الطلب");
  }

  if (
    this.financialDetails &&
    this.financialDetails.isPaidByApplicant === false &&
    (!this.attachments || !this.attachments.get("declarationFile"))
  ) {
    this.invalidate(
      "attachments",
      "يجب رفع ملف الإقرار (declarationFile) عندما يكون المتقدم غير دافع للرسوم",
    );
  }
});

module.exports = scientificPublishingJournalEntrySchema;