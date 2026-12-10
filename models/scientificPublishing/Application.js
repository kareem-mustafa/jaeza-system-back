// نموذج Mongoose لـجائزة النشر العلمي: model ScientificPublishingApplication، الحقول: _id، referenceCode، awardId، applicantId، judgmentIds، status، statusReason، statusHistory.
const { Schema, model, Types } = require("mongoose");
const journalEntrySchema = require("./scientificPublishingJournalEntry");
const {
  APPLICATION_STATUS_VALUES,
  STATUS,
  MAX_ENTRIES,
} = require("../../utils/applicationStatus");

 

 
const statusHistorySchema = new Schema(
  {
    changedBy: { type: Types.ObjectId, ref: "User" },
    from: { type: String, enum: APPLICATION_STATUS_VALUES, required: true },
    to: { type: String, enum: APPLICATION_STATUS_VALUES, required: true },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

 

 
const applicationSchema = new Schema(
  {
    _id: { type: Types.ObjectId, auto: true },

    
    referenceCode: { type: String, default: null },

    
    awardId: { type: Types.ObjectId, ref: "Award", required: true },
    applicantId: { type: Types.ObjectId, ref: "User", required: true },

    
    judgmentIds: [{ type: Types.ObjectId, ref: "User" }],

    
    status: {
      type: String,
      enum: APPLICATION_STATUS_VALUES,
      default: STATUS.DRAFT,
    },
    statusReason: { type: String, default: null },
    statusHistory: { type: [statusHistorySchema], default: [] },

    
    statusBeforeGrievance: {
      type: String,
      enum: APPLICATION_STATUS_VALUES,
      default: null,
    },
    grievanceReason: { type: String, default: null },
    grievanceAt: { type: Date, default: null },

    
    internationalResearchEvaluation: {
      type: [journalEntrySchema],
      validate: {
        validator: (arr) => arr.length <= MAX_ENTRIES,
        message: `لا يمكن إضافة أكثر من ${MAX_ENTRIES} أبحاث علمية`,
      },
      default: [],
    },
  },
  { timestamps: true },
);

 


applicationSchema.index({ status: 1 });


applicationSchema.index({ judgmentIds: 1, status: 1 });


applicationSchema.index({ applicantId: 1, status: 1, createdAt: -1 });


applicationSchema.index({ awardId: 1, status: 1 });


applicationSchema.index({ status: 1, grievanceAt: -1 });
applicationSchema.index({ createdAt: -1 });                       
applicationSchema.index({ judgmentIds: 1, createdAt: -1 });       
applicationSchema.index({ grievanceAt: -1, createdAt: -1 });      

applicationSchema.index(
  { referenceCode: 1 },
  { unique: true, partialFilterExpression: { referenceCode: { $type: "string" } } },
);

module.exports = model("ScientificPublishingApplication", applicationSchema);