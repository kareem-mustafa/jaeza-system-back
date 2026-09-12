const journalEntrySchema = require("../../subschemas/journalEntry");

const scientificPublishingJournalEntrySchema = journalEntrySchema.clone();

scientificPublishingJournalEntrySchema.add({
  status: {
    type: String,
    enum: ["pending", "approved", "rejected"],
    default: "pending",
  },
});

scientificPublishingJournalEntrySchema.set("_id", true);

module.exports = scientificPublishingJournalEntrySchema;