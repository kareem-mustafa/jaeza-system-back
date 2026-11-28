// بناء مخطط تقييم المحكّم من إعدادات الجائزة العلمية (كل السقوف من scoringConfig).

const { Schema } = require("mongoose");

const buildEvaluationSchema = (config) => {
  const L = config.limits;

  const publication = {
    total: { type: Number, min: 0, max: L.scipScore },
  };
  for (const item of config.publicationItems) {
    publication[item.key] = { type: Number, min: 0, max: item.max };
  }

  const research = {
    total: { type: Number, min: 0, max: L.researchEvaluation },
  };
  for (const item of config.researchItems) {
    research[item.key] = { type: Number, min: 0, max: item.max };
  }

  const activity = {
    total: { type: Number, min: 0, max: L.activity.total },
  };
  for (const item of config.activityItems) {
    activity[item.key] = { type: Number, min: 0, max: item.max };
  }

  const fields = {
    scipScore: publication,
    internationalResearchEvaluationScore: research,
    scientificActivity: activity,
    finalScore: { type: Number, min: 0, max: L.finalScore },
    // المتوسط النهائي بين المحكّمين — مخزّن في مستند الـevaluation ويتحدّث مع أي حفظ
    finalAvgScore: { type: Number, min: 0, max: L.finalScore, default: null },
    // بيانات المحكّم في تذييل الاستمارة
    reviewer: {
      name: { type: String, trim: true, maxlength: 500, default: "" },
      nationalId: { type: String, trim: true, maxlength: 500, default: "" },
      mobile: { type: String, trim: true, maxlength: 500, default: "" },
      specialization: { type: String, trim: true, maxlength: 500, default: "" },
      signature: { type: String, trim: true, maxlength: 500, default: "" },
    },
    // ملاحظات البنود: مفتاح البند → نص الملاحظة
    notes: { type: Schema.Types.Mixed, default: {} },
  };

  return new Schema(fields, { _id: false });
};

module.exports = { buildEvaluationSchema };
