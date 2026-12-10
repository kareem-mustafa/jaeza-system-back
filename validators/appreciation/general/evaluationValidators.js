// تحقق Zod لـالجائزة التقديرية للقطاع العام: buildEvaluationValidators، createEvaluationSchema، updateEvaluationSchema، updateJudgmentStatusSchema، JUDGMENT_PENDING_STATUS، JUDGMENT_STATUSES.
const { z } = require("zod");
const { numberField, enumOf } = require("../../zodMessages");
const { evaluationNotesSchema } = require("./evaluationMetaSchemas");
const config = require("../../../utils/appreciation/general/scoring");

 
const JUDGMENT_PENDING_STATUS = "قيد المراجعة";

 
const JUDGMENT_STATUSES = ["مقبول", "مرفوض", "مستبدل"];

const buildEvaluationValidators = (cfg) => {
  const L = cfg.limits;

  const scoreField = (label, max) =>
    numberField(label, undefined, {
      min: 0,
      minMsg: `يُرجى إدخال ${label} بقيمة غير سالبة.`,
      max,
      maxMsg: `يُرجى ألا تزيد ${label} عن ${max}.`,
    }).optional();

  const scipShape = { total: scoreField("إجمالي النشر العلمي الدولي", L.scipScore.total) };
  for (const item of cfg.scipItems) {
    scipShape[item.key] = scoreField(
      cfg.scoreInfo?.[`scipScore.${item.key}`]?.label || item.key,
      item.max,
    );
  }

  const activityShape = { total: scoreField("إجمالي الأنشطة العلمية", L.scientificActivity.total) };
  for (const item of cfg.activityItems) {
    activityShape[item.key] = scoreField(
      cfg.scoreInfo?.[`scientificActivity.${item.key}`]?.label || item.key,
      item.max,
    );
  }

  const communityShape = { total: scoreField("إجمالي الأنشطة الإدارية والمجتمعية", L.communityActivity.total) };
  for (const item of cfg.communityItems) {
    communityShape[item.key] = scoreField(
      cfg.scoreInfo?.[`communityActivity.${item.key}`]?.label || item.key,
      item.max,
    );
  }

  const evaluationPayloadSchema = z
    .object({
      scipScore: z.object(scipShape).optional(),
      scientificActivity: z.object(activityShape).optional(),
      communityActivity: z.object(communityShape).optional(),
      notes: evaluationNotesSchema,
    })
    .refine(
      (payload) => {
        if (Object.values(payload?.scipScore || {}).some((value) => value !== undefined)) {
          return true;
        }
        if (Object.values(payload?.scientificActivity || {}).some((value) => value !== undefined)) {
          return true;
        }
        return Object.values(payload?.communityActivity || {}).some(
          (value) => value !== undefined,
        );
      },
      {
        message: "يُرجى إدخال درجة واحدة على الأقل قبل حفظ التقييم.",
        path: ["evaluation"],
      },
    );

   
  const createEvaluationSchema = z.object({
    evaluation: evaluationPayloadSchema,
  });

  return {
    createEvaluationSchema,
    updateEvaluationSchema: createEvaluationSchema,
    updateJudgmentStatusSchema: z.object({
      statusOfJudgment: enumOf(JUDGMENT_STATUSES, "حالة الحكم"),
    }),
    JUDGMENT_PENDING_STATUS,
    JUDGMENT_STATUSES,
  };
};

const validators = buildEvaluationValidators(config);

module.exports = {
  buildEvaluationValidators,
  createEvaluationSchema: validators.createEvaluationSchema,
  updateEvaluationSchema: validators.updateEvaluationSchema,
  updateJudgmentStatusSchema: validators.updateJudgmentStatusSchema,
  JUDGMENT_PENDING_STATUS,
  JUDGMENT_STATUSES,
};
