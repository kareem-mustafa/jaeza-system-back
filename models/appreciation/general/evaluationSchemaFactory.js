// بناء مخطط تقييم المحكّم من إعدادات القطاع (نفس السقوف ونفس البنود — مصدر واحد).

const { Schema } = require("mongoose");

const buildEvaluationSchema = (config) => {
  const L = config.limits;

  const scipScore = { total: { type: Number, min: 0, max: L.scipScore.total } };
  for (const item of config.scipItems) {
    scipScore[item.key] = { type: Number, min: 0, max: item.max };
  }

  const activity = {
    total: { type: Number, min: 0, max: L.scientificActivity.total },
  };
  for (const item of config.activityItems) {
    activity[item.key] = { type: Number, min: 0, max: item.max };
  }

  const community = {
    total: { type: Number, min: 0, max: L.communityActivity.total },
  };
  for (const item of config.communityItems) {
    community[item.key] = { type: Number, min: 0, max: item.max };
  }

  const fields = {
    scipScore,
    scientificActivity: activity,
    communityActivity: community,
    finalScore: { type: Number, min: 0, max: L.finalScore },
    // المتوسط النهائي بين المحكّمين — مخزّن في مستند الـevaluation نفسه ويتحدّث مع أي حفظ
    finalAvgScore: { type: Number, min: 0, max: L.finalScore, default: null },

    // بيانات المحكّم في تذييل الاستمارة (تُحفَظ مع التقييم).
    reviewer: {
      name: { type: String, trim: true, maxlength: 500, default: "" },
      nationalId: { type: String, trim: true, maxlength: 500, default: "" },
      mobile: { type: String, trim: true, maxlength: 500, default: "" },
      specialization: { type: String, trim: true, maxlength: 500, default: "" },
      signature: { type: String, trim: true, maxlength: 500, default: "" },
    },

    // ملاحظات البنود: مفتاح البند → نص الملاحظة.
    notes: { type: Schema.Types.Mixed, default: {} },
  };

  return new Schema(fields, { _id: false });
};

module.exports = { buildEvaluationSchema };
