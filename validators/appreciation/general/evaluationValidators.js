const { z } = require("zod");
const fieldScoresSchema = require("../../fieldScoresSchema");
const { numberField, enumOf } = require("../../zodMessages");
const { evaluationNotesSchema } = require("./evaluationMetaSchemas");
const config = require("../../../utils/appreciation/general/scoring");

const JUDGMENT_PENDING_STATUS = "قيد المراجعة";

const JUDGMENT_STATUSES = ["مقبول", "مرفوض", "مستبدل"];

const buildEvaluationValidators = (cfg) => {
  const L = cfg.limits;

  // السقف يُفحص عند الحفظ فقط، وبنفس رسالة مسار التعديلات الاستثنائية.
  // لا قصّ صامت في الخادم: الدرجة تُحفظ كما دخلت أو تُرفض.
  const scoreField = (label, max) =>
    numberField(label, undefined, {
      min: 0,
      minMsg: `درجة «${label}» لا يمكن أن تكون أقل من صفر`,
    })
      .refine((value) => value === undefined || max === undefined || Number(value) <= max, {
        error: (issue) =>
          `درجة «${label}» (${issue.input}) تتجاوز الحد الأقصى المسموح (${max})`,
      })
      .optional();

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
    fieldScores: fieldScoresSchema,
    })
    ;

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
