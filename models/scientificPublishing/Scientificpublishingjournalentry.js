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

scientificPublishingJournalEntrySchema.pre("validate", function () {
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