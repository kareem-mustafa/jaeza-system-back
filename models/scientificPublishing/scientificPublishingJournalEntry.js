// نموذج Mongoose لـجائزة النشر العلمي: مخطط البيانات.
const journalEntrySchema = require("../../subschemas/journalEntry");
const financialDetailsSchema = require("./financialDetails");
const { RESEARCH_FILE_CATEGORIES } = require("../global/Attachment");

const scientificPublishingJournalEntrySchema = journalEntrySchema.clone();

scientificPublishingJournalEntrySchema.add({
  status: {
    type: String,
    enum: ["pending", "approved", "rejected"],
    default: "pending",
  },
  statusAfterGrievance: {
    type: String,
    enum: ["approved", "rejected"],
    default: null,
  },
  rejectionReason: {
    type: String,
    default: null,
  },
  rejectionReasonAfterGrievance: {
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
          if (!RESEARCH_FILE_CATEGORIES.includes(key)) return false;
        }
        return true;
      },
      message: "نوع المرفق غير صالح",
    },
  },
});

scientificPublishingJournalEntrySchema.path("journalTitle").required(false);
scientificPublishingJournalEntrySchema.path("researchTitle").required(false);
scientificPublishingJournalEntrySchema.path("journalRole").required(false);

scientificPublishingJournalEntrySchema.pre("validate", function () {
  const rootDoc = this.ownerDocument();
  if (rootDoc?.status === "draft") return;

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
