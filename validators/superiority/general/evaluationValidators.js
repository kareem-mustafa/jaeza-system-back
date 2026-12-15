const { evaluationNotesSchema } = require("./researchEvaluationsSchema");
const { z } = require("zod");
const { numberField, enumOf } = require("../../zodMessages");
const config = require("../../../utils/superiority/general/scoring");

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

  const rowScoreField = (label, max) =>
    numberField(label, undefined, {
      min: 0,
      minMsg: `يُرجى إدخال ${label} بقيمة غير سالبة.`,
      max,
      maxMsg: `يُرجى ألا تزيد ${label} عن ${max}.`,
    }).nullish();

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

  // صفوف الأبحاث المرسلة من شاشة التحكيم (researchEvaluations) أو من شاشة
  // التعديل الاستثنائي (researchScores) — يُعاد حساب الدرجات منها في الخادم.
  const quartileMax =
    (cfg.researchItems || []).find((item) => item.key === "quartileScore")?.max ??
    cfg.limits.researchEvaluation;
  const roleMax =
    (cfg.researchItems || []).find((item) => item.key === "researchRoleScore")?.max ??
    cfg.limits.researchRole;

  const researchRowSchema = z.object({
    researchId: z
      .string()
      .trim()
      .regex(/^[0-9a-fA-F]{24}$/, {
        message: "يُرجى إرسال معرّف بحث صحيح.",
      })
      .nullish(),
    role: z.string().trim().max(100).nullish(),
    researcherRole: z.string().trim().max(100).nullish(),
    quartile: z.string().trim().max(100).nullish(),
    score: rowScoreField("درجة البحث", cfg.limits.researchEvaluation),
    researchScore: rowScoreField("درجة Quartile للبحث", quartileMax),
    researcherRoleScore: rowScoreField("درجة دور الباحث", roleMax),
    note: z.string().max(2000).nullish(),
    councilRating: z.string().max(100).nullish(),
    isSpecialized: z.boolean().nullish(),
    publishYear: rowScoreField("سنة النشر", 9999),
  });

  const scipScoreSchema = z.object(publicationShape).optional();
  const internationalResearchEvaluationScoreSchema = z.object(researchShape).optional();
  const scientificActivitySchema = z.object(activityShape).optional();

  const evaluationPayloadSchema = z
    .object({
      scipScore: scipScoreSchema,
      internationalResearchEvaluationScore: internationalResearchEvaluationScoreSchema,
      scientificActivity: scientificActivitySchema,
      researchScores: z.array(researchRowSchema).optional(),
      researchEvaluations: z.array(researchRowSchema).optional(),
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
        ) ||
        [payload?.researchScores, payload?.researchEvaluations].some(
          (rows) => Array.isArray(rows) && rows.length > 0,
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
