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
          error: `يُرجى ألا تزيد درجة الربع للبحث الواحد عن ${paper.maxPaperScore}.`,
        })
        .refine((v) => allowedQuartilePoints.includes(v), {
          error: "يُرجى أن تكون درجة الربع إحدى القيم: 5 (Q1)، 4 (Q2)، 3 (Q3)، 2 (Q4).",
        })
        .optional(),
      researcherRoleScore: z
        .number({ error: "يُرجى إدخال درجة دور الباحث كرقم." })
        .min(0, { error: "يُرجى ألا تقل درجة دور الباحث عن 0." })
        .max(paper.maxRoleScore, {
          error: `يُرجى ألا تزيد درجة دور الباحث للبحث الواحد عن ${paper.maxRoleScore}.`,
        })
        .refine((v) => allowedRolePoints.includes(v), {
          error: "يُرجى أن تكون درجة دور الباحث إحدى القيم: 2 (وحيد)، 1 (مراسل)، 0.5 (مشارك).",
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
      error: `يُرجى ألا يزيد عدد الأبحاث عن ${paper.maxPapers}.`,
    })
    .optional();

  const evaluationPayloadSchema = z
    .object({
      scipScore: scipScoreSchema,
      internationalResearchEvaluationScore: internationalResearchEvaluationScoreSchema,
      scientificActivity: scientificActivitySchema,
      researchScores: researchScoresSchema,
      notes: evaluationNotesSchema,
    })
    .superRefine((payload, ctx) => {
      // اتساق الصفوف مع القيم المجمعة عند إرسال الصفوف.
      if (Array.isArray(payload.researchScores) && payload.researchScores.length > 0) {
        const qSum = Math.min(
          quartileMax,
          payload.researchScores.reduce((s, r) => s + (Number(r.researchScore) || 0), 0),
        );
        const rSum = Math.min(
          roleMax,
          payload.researchScores.reduce((s, r) => s + (Number(r.researcherRoleScore) || 0), 0),
        );
        const sentQ = payload.internationalResearchEvaluationScore?.quartileScore;
        const sentR = payload.internationalResearchEvaluationScore?.researchRoleScore;
        if (sentQ !== undefined && sentQ !== null && Math.abs(Number(sentQ) - qSum) > 1e-9) {
          ctx.addIssue({
            code: "custom",
            path: ["internationalResearchEvaluationScore", "quartileScore"],
            message: `يُرجى أن تساوي درجة الربع مجموع درجات الربع للصفوف بحد أقصى ${quartileMax} (${qSum}). سيتم حسابها من الصفوف عند الحفظ.`,
          });
        }
        if (sentR !== undefined && sentR !== null && Math.abs(Number(sentR) - rSum) > 1e-9) {
          ctx.addIssue({
            code: "custom",
            path: ["internationalResearchEvaluationScore", "researchRoleScore"],
            message: `يُرجى أن تساوي درجة دور الباحث مجموع درجات الدور للصفوف بحد أقصى ${roleMax} (${rSum}). سيتم حسابها من الصفوف عند الحفظ.`,
          });
        }
      }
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
        (Array.isArray(payload?.researchScores) && payload.researchScores.length > 0),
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
