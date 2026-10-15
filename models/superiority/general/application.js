const { Schema, model, Types } = require("mongoose");
const internationalPublishingSchema = require("../../../subschemas/internationalPublishing");
const generalSectorResearchEntrySchema = require("./researchEntry");
const scientificActivitySchema = require("../../../subschemas/scientificActivity");
const {
  APPLICATION_STATUS_VALUES,
  STATUS,
  MAX_GENERAL_RESEARCH_ENTRIES,
} = require("../../../utils/applicationStatus");

/* ================================================================== */
/* سجل تغيّر الحالات                                                    */
/* ================================================================== */

/* كل عنصر = تغيير حالة واحد: من إيه، لإيه، امتى، وبواسطة مين */
const statusHistorySchema = new Schema(
  {
    changedBy: { type: Types.ObjectId, ref: "User" },
    from: { type: String, enum: APPLICATION_STATUS_VALUES, required: true },
    to: { type: String, enum: APPLICATION_STATUS_VALUES, required: true },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const applicationGeneralSectorSchema = new Schema(
  {
    _id: { type: Types.ObjectId, auto: true },

    // الرقم المرجعي (بيتحط null لحد ما الطلب يتقدّم)
    referenceCode: { type: String, default: null },

    awardId: { type: Types.ObjectId, ref: "Award" },
    applicantId: { type: Types.ObjectId, ref: "User" },
    judgmentIds: [{ type: Types.ObjectId, ref: "User" }],
    judgmentsBy: [{ type: Types.ObjectId, ref: "User" }],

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

    finalAvgScore: { type: Number, min: 0, max: 100 },

    // المدخلات (النشر الدولي + الأبحاث + الأنشطة العلمية)
    internationalPublishing: internationalPublishingSchema,
    internationalResearchEvaluation: {
      type: [generalSectorResearchEntrySchema],
      validate: {
        validator: (arr) => arr.length <= MAX_GENERAL_RESEARCH_ENTRIES,
        message: `لا يمكن إضافة أكثر من ${MAX_GENERAL_RESEARCH_ENTRIES} أبحاث علمية`,
      },
      default: [],
    },
    scientificActivity: scientificActivitySchema,
  },
  { timestamps: true },
);

/* ================================================================== */
/* الفهارس (للأداء)                                                     */
/* ================================================================== */

// قوائم الإدارة حسب الحالة
applicationGeneralSectorSchema.index({ status: 1 });

// طلبات المحكّم
applicationGeneralSectorSchema.index({ judgmentIds: 1, status: 1 });

// طلبات المتقدم (الأحدث أولاً)
applicationGeneralSectorSchema.index({ applicantId: 1, status: 1, createdAt: -1 });

// طلبات جائزة معيّنة
applicationGeneralSectorSchema.index({ awardId: 1, status: 1 });

// قائمة التظلمات (الأحدث أولاً)
applicationGeneralSectorSchema.index({ status: 1, grievanceAt: -1 });

// الرقم المرجعي فريد بس لما يكون موجود (المسودات بتفضل null)
applicationGeneralSectorSchema.index(
  { referenceCode: 1 },
  { unique: true, partialFilterExpression: { referenceCode: { $type: "string" } } },
);

module.exports = model(
  "SuperiorityApplicationGeneralSector",
  applicationGeneralSectorSchema,
);
