const { Schema, model, Types } = require("mongoose");
const journalEntrySchema = require("./scientificPublishingJournalEntry");
const {
  APPLICATION_STATUS_VALUES,
  STATUS,
  MAX_ENTRIES,
} = require("../../utils/applicationStatus");

/* ================================================================== */
/* سجل تغيّر الحالات                                                    */
/* ================================================================== */

/* كل عنصر = تغيير حالة واحد: من إيه، لإيه، امتى، وبواسطة مين */
const statusHistorySchema = new Schema(
  {
    from: { type: String, enum: APPLICATION_STATUS_VALUES, required: true },
    to: { type: String, enum: APPLICATION_STATUS_VALUES, required: true },
    changedAt: { type: Date, default: Date.now },
    changedBy: { type: Types.ObjectId, ref: "User" },
  },
  { _id: false },
);

/* ================================================================== */
/* الطلب                                                                */
/* ================================================================== */

/*
 * ملاحظة: المستخدم يقدر يقدّم أكتر من طلب على نفس الجائزة،
 * عشان كده مفيش unique index على (awardId + applicantId).
 */
const applicationSchema = new Schema(
  {
    // الجائزة والمتقدم
    awardId: { type: Types.ObjectId, ref: "Award", required: true },
    applicantId: { type: Types.ObjectId, ref: "User", required: true },

    // المحكّمين المعيّنين على الطلب
    judgmentIds: [{ type: Types.ObjectId, ref: "User" }],

    // الرقم المرجعي (SPA-0001) بيتولّد عند التقديم فقط
    referenceCode: { type: String, unique: true, sparse: true },

    // الحالة الحالية وسببها وسجل التغييرات
    status: {
      type: String,
      enum: APPLICATION_STATUS_VALUES,
      default: STATUS.DRAFT,
    },
    statusReason: { type: String, default: null },
    statusHistory: { type: [statusHistorySchema], default: [] },

    // بيانات التظلم (بتتمسح لما التظلم يتقفل)
    statusBeforeGrievance: {
      type: String,
      enum: APPLICATION_STATUS_VALUES,
      default: null,
    },
    grievanceReason: { type: String, default: null },
    grievanceAt: { type: Date, default: null },

    // الأبحاث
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

/* ================================================================== */
/* الفهارس (للأداء)                                                     */
/* ================================================================== */

// قوائم الإدارة حسب الحالة
applicationSchema.index({ status: 1 });

// طلبات المحكّم
applicationSchema.index({ judgmentIds: 1, status: 1 });

// طلبات المتقدم (الأحدث أولاً)
applicationSchema.index({ applicantId: 1, status: 1, createdAt: -1 });

// طلبات جائزة معيّنة
applicationSchema.index({ awardId: 1, status: 1 });

// قائمة التظلمات (الأحدث أولاً)
applicationSchema.index({ status: 1, grievanceAt: -1 });

module.exports = model("ScientificPublishingApplication", applicationSchema);