const { Schema, model, Types } = require("mongoose");
const internationalPublishingSchema = require("../../../subschemas/appreciation/general/internationalPublishing");
const scientificActivitySchema = require("../../../subschemas/appreciation/general/scientificActivity");
const {
  GENERAL_AWARD_STATUS_VALUES,
  STATUS,
} = require("../../../utils/appreciation/general/applicationStatus");
const {
  JUDGE_PROGRESS_STATUS,
  JUDGE_PROGRESS_STATUS_VALUES,
} = require("../../../utils/appreciation/general/judgeProgress");

const { applicationLifecyclePlugin } = require("../../global/applicationLifecyclePlugin");

const statusHistorySchema = new Schema(
  {
    changedBy: { type: Types.ObjectId, ref: "User" },
    from: { type: String, enum: GENERAL_AWARD_STATUS_VALUES, required: true },
    to: { type: String, enum: GENERAL_AWARD_STATUS_VALUES, required: true },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const judgeProgressSchema = new Schema(
  {
    judgeId: { type: Types.ObjectId, ref: "User", required: true },
    slot: { type: String, enum: ["primary", "fourth"], default: "primary" },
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

const replacedJudgeSchema = new Schema(
  {
    judge: { type: Types.ObjectId, ref: "User", required: true },
    replacedAt: { type: Date, default: Date.now },
    replacedBy: { type: Types.ObjectId, ref: "User" },
    reason: { type: String, default: null },
  },
  { _id: false },
);

// طلب جائزة التقديرية — القطاع العلمي (استمارة 21): النشر الدولي + الأنشطة، بلا أبحاث.
const applicationGeneralSectorSchema = new Schema(
  {
    _id: { type: Types.ObjectId, auto: true },

    referenceCode: { type: String, default: null },

    awardId: { type: Types.ObjectId, ref: "Award" },
    applicantId: { type: Types.ObjectId, ref: "User" },
    judgmentIds: [{ type: Types.ObjectId, ref: "User" }],
    replacedJudges: { type: [replacedJudgeSchema], default: [] },
    judgmentsBy: [{ type: Types.ObjectId, ref: "User" }],
    judgeProgress: { type: [judgeProgressSchema], default: [] },
    // المتوسط النهائي لدرجات المحكّمين المحتسبة — يُحدَّث مع كل حفظ/تعديل/حذف تقييم
    // أو تغيير لحالة التحكيم، ويُقرأ منه كل العرض في الواجهة.
    finalAvgScore: { type: Number, min: 0, default: null },

    status: {
      type: String,
      enum: GENERAL_AWARD_STATUS_VALUES,
      default: STATUS.DRAFT,
    },
    statusReason: { type: String, default: null },
    statusHistory: { type: [statusHistorySchema], default: [] },

    internationalPublishing: internationalPublishingSchema,
    scientificActivity: scientificActivitySchema,
  },
  { timestamps: true },
);

// الفهارس: تخدم استعلامات الكنترولر فقط ولا تغيّر السلوك.
applicationGeneralSectorSchema.index({ status: 1, createdAt: -1 });
applicationGeneralSectorSchema.index({ judgmentIds: 1, status: 1 });
applicationGeneralSectorSchema.index({ applicantId: 1, status: 1, createdAt: -1 });
applicationGeneralSectorSchema.index({ applicantId: 1, createdAt: -1 });
applicationGeneralSectorSchema.index({ awardId: 1, status: 1 });
applicationGeneralSectorSchema.index(
  { referenceCode: 1 },
  { unique: true, partialFilterExpression: { referenceCode: { $type: "string" } } },
);
applicationGeneralSectorSchema.index({ createdAt: -1 });
applicationGeneralSectorSchema.index({ judgmentIds: 1, createdAt: -1 });

applicationGeneralSectorSchema.plugin(applicationLifecyclePlugin, {
  evaluationModel: require("./evaluation"),
});

module.exports = model(
  "AppreciationApplicationGeneralSector",
  applicationGeneralSectorSchema,
);
