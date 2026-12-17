const { evaluationNotesSchema } = require("./researchEvaluationsSchema");
const fieldScoresSchema = require("../../fieldScoresSchema");
const { z } = require("zod");
const { numberField, enumOf } = require("../../zodMessages");
const config = require("../../../utils/encouraging/general/scoring");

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

  const paper = cfg.paperLimits || { maxPaperScore: 5, maxRoleScore: 2, maxPapers: 5 };
  const quartileMax = cfg.researchItems.find((i) => i.key === "quartileScore")?.max ?? 25;
  const roleMax = cfg.researchItems.find((i) => i.key === "researchRoleScore")?.max ?? 10;
  const allowedQuartilePoints = [
    0,
    ...Object.values(paper.quartilePoints || { q1: 5, q2: 4, q3: 3, q4: 2 }),
  ];
  const allowedRolePoints = [0, 2, 1, 0.5];

  const researchScoreRowSchema = z
    .object({
      researchId: z.string().trim().optional(),
      researchScore: z
        .number({ error: "يُرجى إدخال درجة الربع كرقم." })
        .min(0, { error: "يُرجى ألا تقل درجة الربع عن 0." })
        .max(paper.maxPaperScore, {
          error: (issue) =>
            `درجة «درجة البحث» (${issue.input}) تتجاوز الحد الأقصى المسموح (${paper.maxPaperScore})`,
        })
        .optional(),
      researcherRoleScore: z
        .number({ error: "يُرجى إدخال درجة دور الباحث كرقم." })
        .min(0, { error: "يُرجى ألا تقل درجة دور الباحث عن 0." })
        .max(paper.maxRoleScore, {
          error: (issue) =>
            `درجة «درجة دور الباحث» (${issue.input}) تتجاوز الحد الأقصى المسموح (${paper.maxRoleScore})`,
        })
        .optional(),
      note: z.string().trim().max(2000).optional(),
      // إجمالي البحث الواحد المرسل من العميل للتحقق من الجدول المدمج (اختياري).
      total: z.number().min(0).max(7).optional(),
    })
    .refine(
      (row) => {
        if (row.total === undefined || row.total === null) return true;
        const q = Number(row.researchScore);
        const r = Number(row.researcherRoleScore);
        if (!Number.isFinite(q) || !Number.isFinite(r)) return true;
        // يجب أن يوجد ربع/دور يطابقان المجموع في الجدول المدمج الرسمي.
        const table = cfg.combinedPaperTable || {};
        return Object.values(table).some((cells) => cells.includes(row.total)) &&
          Math.abs(q + r - row.total) < 1e-9;
      },
      { error: "إجمالي درجة البحث الواحد لا يطابق الجدول الرسمي (درجة الربع + درجة دور الباحث).", path: ["total"] },
    );

  const researchScoresSchema = z
    .array(researchScoreRowSchema, {
      error: "يُرجى إرسال درجات الأبحاث كقائمة.",
    })
    .max(paper.maxPapers, {
      error: `عدد الأبحاث يتجاوز الحد الأقصى المسموح (${paper.maxPapers})`,
    })
    .optional();

  const evaluationPayloadSchema = z
    .object({
      scipScore: scipScoreSchema,
      internationalResearchEvaluationScore: internationalResearchEvaluationScoreSchema,
      scientificActivity: scientificActivitySchema,
      researchScores: researchScoresSchema,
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
