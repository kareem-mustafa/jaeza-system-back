const { Schema, model, Types } = require("mongoose");
const internationalPublishingSchema = require("../../../subschemas/internationalPublishing");
const generalSectorResearchEntrySchema = require("./researchEntry");
const scientificActivitySchema = require("../../../subschemas/scientificActivity");
const {
  ENCOURAGING_STATUS_VALUES,
  STATUS,
  MAX_ENCOURAGING_RESEARCH_ENTRIES,
} = require("../../../utils/applicationStatus");
const {
  JUDGE_PROGRESS_STATUS,
  JUDGE_PROGRESS_STATUS_VALUES,
} = require("../../../utils/encouraging/general/judgeProgress");

/* ================================================================== */
/* سجل تغيّر الحالات                                                    */
/* ================================================================== */

/* كل عنصر = تغيير حالة واحد: من إيه، لإيه، امتى، وبواسطة مين */
const statusHistorySchema = new Schema(
  {
    changedBy: { type: Types.ObjectId, ref: "User" },
    from: { type: String, enum: ENCOURAGING_STATUS_VALUES, required: true },
    to: { type: String, enum: ENCOURAGING_STATUS_VALUES, required: true },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

/* تقدّم كل محكّم: لم يبدأ / بدأ / أنهى */
const judgeProgressSchema = new Schema(
  {
    judgeId: { type: Types.ObjectId, ref: "User", required: true },
    status: {
      type: String,
      enum: JUDGE_PROGRESS_STATUS_VALUES,
      default: JUDGE_PROGRESS_STATUS.NOT_STARTED,
    },
    startedAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
  },
  { _id: false },
);

/* كل محكّم اتستبدل: مين، امتى، مين استبدله، وليه */
const replacedJudgeSchema = new Schema(
  {
    judge: { type: Types.ObjectId, ref: "User", required: true },
    replacedAt: { type: Date, default: Date.now },
    replacedBy: { type: Types.ObjectId, ref: "User" },
    reason: { type: String, default: null },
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
    // المحكّمين النشطين بالظبط (JUDGES_COUNT)
    judgmentIds: [{ type: Types.ObjectId, ref: "User" }],
    // سجل المحكّمين اللي اتستبدلوا (الطلب يقدر يسجّل أكتر من 3 محكّمين إجمالاً)
    replacedJudges: { type: [replacedJudgeSchema], default: [] },
    judgmentsBy: [{ type: Types.ObjectId, ref: "User" }],
    judgeProgress: { type: [judgeProgressSchema], default: [] },

    // الحالة الحالية وسببها وسجل التغييرات
    status: {
      type: String,
      enum: ENCOURAGING_STATUS_VALUES,
      default: STATUS.DRAFT,
    },
    statusReason: { type: String, default: null },
    statusHistory: { type: [statusHistorySchema], default: [] },

    finalAvgScore: { type: Number, min: 0, max: 100 },

    // المدخلات (النشر الدولي + الأبحاث + الأنشطة العلمية)
    internationalPublishing: internationalPublishingSchema,
    internationalResearchEvaluation: {
      type: [generalSectorResearchEntrySchema],
      validate: {
        validator: (arr) => arr.length <= MAX_ENCOURAGING_RESEARCH_ENTRIES,
        message: `لا يمكن إضافة أكثر من ${MAX_ENCOURAGING_RESEARCH_ENTRIES} أبحاث علمية`,
      },
      default: [],
    },
    // نفس subschema المشترك (يدعم academicActivities المطلوبة في التشجيعية)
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

// الرقم المرجعي فريد بس لما يكون موجود (المسودات بتفضل null)
applicationGeneralSectorSchema.index(
  { referenceCode: 1 },
  { unique: true, partialFilterExpression: { referenceCode: { $type: "string" } } },
);
// application.js: قوائم الإدارة والمحكّم
applicationGeneralSectorSchema.index({ createdAt: -1 });
applicationGeneralSectorSchema.index({ judgmentIds: 1, createdAt: -1 });

module.exports = model(
  "EncouragingApplicationGeneralSector",
  applicationGeneralSectorSchema,
);
