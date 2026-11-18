const { researchEvaluationsSchema } = require("../shared/researchEvaluationsSchema");
// مخططات Zod المشتركة لتقييم المحكّم في جائزتي التشجيعية والتقديرية
// (قطاع العلوم الإنسانية). السقوف تُقرأ من scoringConfig كل جائزة.

const { z } = require("zod");
const { numberField, enumOf, objectIdField } = require("../zodMessages");

/* الحالة اللي التقييم بيتسجّل بيها أول ما المحكّم يقدّمه */
const JUDGMENT_PENDING_STATUS = "قيد المراجعة";

/* قرارات الـ supervisor على تقييم المحكّم */
const JUDGMENT_STATUSES = ["مقبول", "مرفوض", "مستبدل"];

const buildEvaluationValidators = (config) => {
  const L = config.limits;

  const scoreField = (label, max) =>
    numberField(label, undefined, {
      min: 0,
      minMsg: `يُرجى إدخال ${label} بقيمة غير سالبة.`,
      max,
      maxMsg: `يُرجى ألا تزيد ${label} عن ${max}.`,
    }).optional();

  const councilScoreSchema = scoreField(
    "درجة النشر العلمي الدولي",
    L.publishing,
  );

  const internationalSchema = L.researchEvaluation
    ? z
        .object({
          researchTypeScore: scoreField(
            "درجة نوع البحث",
            L.researchEvaluation.researchTypeScore,
          ),
          researchRoleScore: scoreField(
            "درجة دور الباحث",
            L.researchEvaluation.researchRoleScore,
          ),
        })
        .optional()
    : undefined;

  const activityShape = {};
  for (const item of config.activityItems) {
    activityShape[item.key] = scoreField(
      config.scoreInfo?.[`scientificActivity.${item.key}`]?.label || item.key,
      item.max,
    );
  }

  const scientificActivitySchema = z.object(activityShape).optional();

  const communitySchema = L.community
    ? z
        .object({
          communityActivitiesSub: scoreField(
            "درجة الأنشطة المجتمعية",
            L.community.communityActivitiesSub,
          ),
          administrativePositions: scoreField(
            "درجة المناصب الإدارية",
            L.community.administrativePositions,
          ),
        })
        .optional()
    : undefined;

  /* تفصيل درجة كل بحث: اختياري، وحدوده القصوى لكل بحث على حدة */
  const researchScoreSchema = z.object({
    researchId: objectIdField("معرّف البحث"),
    researchScore: scoreField(
      "درجة البحث",
      config.researchDetail.maxResearchScore,
    ),
    researcherRoleScore: scoreField(
      "درجة دور الباحث في البحث",
      config.researchDetail.maxRoleScore,
    ),
  });

  const evaluationPayloadSchema = z.object({
    councilApprovedResearchScore: councilScoreSchema,
    ...(internationalSchema
      ? { internationalResearchEvaluationScore: internationalSchema }
      : {}),
    scientificActivity: scientificActivitySchema,
    ...(communitySchema ? { communityActivities: communitySchema } : {}),
    researchScores: z
      .array(researchScoreSchema, {
        error: "يُرجى إرسال درجات الأبحاث كقائمة.",
      })
      .max(50, { error: "يُرجى ألا يزيد عدد الأبحاث عن 50 بحثًا." })
      .optional(),
    researchEvaluations: researchEvaluationsSchema,
});

  /* المحكّم ما بيبعتش حالة الحكم — بتتسجّل "قيد المراجعة" تلقائيًا */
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
