// تحقق Zod لـالجائزة التشجيعية للقطاع العام: buildEvaluationValidators، JUDGMENT_PENDING_STATUS، JUDGMENT_STATUSES.
const { evaluationNotesSchema } = require("./researchEvaluationsSchema");
const { z } = require("zod");
const { numberField, enumOf } = require("../../zodMessages");
const config = require("../../../utils/encouraging/general/scoring");

const JUDGMENT_PENDING_STATUS = "قيد المراجعة";
const JUDGMENT_STATUSES = ["مقبول", "مرفوض", "مستبدل"];

const buildEvaluationValidators = (cfg = config) => {
  const scoreField = (label, max) =>
    numberField(label, undefined, {
      min: 0,
      minMsg: `يُرجى إدخال ${label} بقيمة غير سالبة.`,
      max,
      maxMsg: `يُرجى ألا تزيد ${label} عن ${max}.`,
    }).optional();

  const publicationShape = {};
  for (const item of cfg.publicationItems) {
    publicationShape[item.key] = scoreField(item.label, item.max);
  }

  const researchShape = {};
  for (const item of cfg.researchItems) {
    researchShape[item.key] = scoreField(item.label, item.max);
  }

  const activityShape = {};
  for (const item of cfg.activityItems) {
    activityShape[item.key] = scoreField(item.label, item.max);
  }

  const scipScoreSchema = z.object(publicationShape).optional();
  const internationalResearchEvaluationScoreSchema = z.object(researchShape).optional();
  const scientificActivitySchema = z.object(activityShape).optional();

  const evaluationPayloadSchema = z
    .object({
      scipScore: scipScoreSchema,
      internationalResearchEvaluationScore: internationalResearchEvaluationScoreSchema,
      scientificActivity: scientificActivitySchema,
      notes: evaluationNotesSchema,
    })
    .refine(
      (payload) =>
        [
          payload?.scipScore,
          payload?.internationalResearchEvaluationScore,
          payload?.scientificActivity,
        ].some((section) =>
          Object.values(section || {}).some((value) => value !== undefined),
        ),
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

module.exports = {
  buildEvaluationValidators,
  JUDGMENT_PENDING_STATUS,
  JUDGMENT_STATUSES,
};
