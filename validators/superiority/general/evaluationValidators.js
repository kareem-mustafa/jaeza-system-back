const { evaluationNotesSchema } = require("./researchEvaluationsSchema");
const fieldScoresSchema = require("../../fieldScoresSchema");
const { z } = require("zod");
const { numberField, enumOf } = require("../../zodMessages");
const config = require("../../../utils/superiority/general/scoring");

const JUDGMENT_PENDING_STATUS = "قيد المراجعة";
const JUDGMENT_STATUSES = ["مقبول", "مرفوض", "مستبدل"];

const buildEvaluationValidators = (cfg = config) => {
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

module.exports = {
  buildEvaluationValidators,
  JUDGMENT_PENDING_STATUS,
  JUDGMENT_STATUSES,
};
