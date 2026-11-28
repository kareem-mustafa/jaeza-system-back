// بناء مخطط تقييم المحكّم من إعدادات كل جائزة (نفس السقوف ونفس البنود).

const { Schema } = require("mongoose");

const buildEvaluationSchema = (config) => {
  const L = config.limits;

  const fields = {
    // أ-1 مجلات المجلس الأعلى للجامعات (20)
    councilApprovedResearchScore: {
      type: Number,
      min: 0,
      max: L.councilCap ?? L.publishing,
    },
  };

  // أ-2 المجلات الدولية (35) — حقل مستقل وفق الورقة
  fields.internationalResearchScore = {
    type: Number,
    min: 0,
    max: L.internationalCap ?? L.publishing,
  };

  if (L.researchEvaluation) {
    fields.internationalResearchEvaluationScore = {
      total: { type: Number, min: 0, max: L.researchEvaluation.total },
      researchTypeScore: {
        type: Number,
        min: 0,
        max: L.researchEvaluation.researchTypeScore,
      },
      researchRoleScore: {
        type: Number,
        min: 0,
        max: L.researchEvaluation.researchRoleScore,
      },
    };
  }

  const activity = {
    total: { type: Number, min: 0, max: L.activity.total },
  };
  for (const item of config.activityItems) {
    activity[item.key] = { type: Number, min: 0, max: item.max };
  }
  fields.scientificActivity = activity;

  if (L.community) {
    fields.communityActivities = {
      total: { type: Number, min: 0, max: L.community.total },
      communityActivitiesSub: {
        type: Number,
        min: 0,
        max: L.community.communityActivitiesSub,
      },
      administrativePositions: {
        type: Number,
        min: 0,
        max: L.community.administrativePositions,
      },
    };
  }

  fields.finalScore = { type: Number, min: 0, max: L.finalScore };
  // المتوسط النهائي بين المحكّمين — مخزّن في مستند الـevaluation نفسه ويتحدّث مع أي حفظ
  fields.finalAvgScore = { type: Number, min: 0, max: L.finalScore, default: null };

  // بيانات المحكّم في تذييل الاستمارة (تُحفَظ مع التقييم).
  fields.reviewer = {
    name: { type: String, trim: true, maxlength: 500, default: "" },
    nationalId: { type: String, trim: true, maxlength: 500, default: "" },
    mobile: { type: String, trim: true, maxlength: 500, default: "" },
    specialization: { type: String, trim: true, maxlength: 500, default: "" },
    signature: { type: String, trim: true, maxlength: 500, default: "" },
  };

  // ملاحظات البنود: مفتاح البند → نص الملاحظة.
  fields.notes = { type: Schema.Types.Mixed, default: {} };


  return new Schema(fields, { _id: false });
};

module.exports = { buildEvaluationSchema };
