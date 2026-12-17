const {
  researchScoresSchema,
  councilApprovedScoresSchema,
  researchEvaluationsSchema,
  evaluationNotesSchema,
} = require("./researchEvaluationsSchema");

const { z } = require("zod");
const fieldScoresSchema = require("../../fieldScoresSchema");
const { numberField, enumOf } = require("../../zodMessages");

const JUDGMENT_PENDING_STATUS = "قيد المراجعة";

const JUDGMENT_STATUSES = ["مقبول", "مرفوض", "مستبدل"];

const buildEvaluationValidators = (config) => {
  const L = config.limits;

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

  const councilScoreSchema = scoreField(
    "أ-1 درجة أبحاث المجلس الأعلى للجامعات",
    L.councilCap ?? L.publishing,
  );

  const internationalScoreSchema = L.internationalCap
    ? scoreField("أ-2 درجة المجلات الدولية", L.internationalCap)
    : undefined;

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

  const maxOfItem = (key) => {
    if (key === "councilApprovedResearchScore") {
      return typeof L.publishing === "object" ? L.publishing.council : L.publishing;
    }
    if (key === "internationalResearchScore") {
      return typeof L.publishing === "object" ? L.publishing.international : L.publishing;
    }
    return undefined;
  };

  // مجموع صفوف الأبحاث لا يتجاوز حد البند — خرق حد يُرفض بنفس رسالة التعديلات.
  const capResearchRows = (payload, ctx) => {
    const limitOf = (key) => config.activityItems?.find?.((i) => i.key === key)?.max;
    void limitOf;
    const sums = new Map();
    // سقف كل مجموعة على حدة: أبحاث المجلس ثم الأبحاث الدولية (بحث + دوره)
    for (const [arrayKey, itemKey, groupCap, groupLabel] of [
      ["councilApproved", "councilApprovedResearchScore", (config.limits.councilCap ?? config.limits.publishing), "أبحاث المجلس"],
      ["researchScores", "internationalResearchScore", (config.limits.internationalCap ?? config.limits.publishing), "الأبحاث الدولية"],
    ]) {
      if (!itemKey || !Array.isArray(payload?.[arrayKey])) continue;
      // سقف المجموعة الصريح من الإعداد، وإن لم يكن رقمًا نرجع إلى حد البند
      const max = Number.isFinite(Number(groupCap)) ? groupCap : maxOfItem(itemKey);
      const total = payload[arrayKey].reduce(
        (sum, row) =>
          sum +
          (Number(row?.researchScore) || 0) +
          (arrayKey === "researchScores" ? Number(row?.researcherRoleScore) || 0 : 0),
        0,
      );
      if (Number.isFinite(max) && total > max) {
        ctx.addIssue({
          code: "custom",
          path: [arrayKey],
          message: `مجموع درجات ${groupLabel} (بحث + دور) ${Math.round(total * 100) / 100} يتجاوز الحد الأقصى المسموح (${max})`,
        });
      }
      sums.set(arrayKey, total);
    }
    return sums;
  };

  const evaluationPayloadSchema = z.object({
    councilApprovedResearchScore: councilScoreSchema,
    councilApproved: councilApprovedScoresSchema,
    researchScores: researchScoresSchema,
    ...(internationalScoreSchema
      ? { internationalResearchScore: internationalScoreSchema }
      : {}),
    ...(internationalSchema
      ? { internationalResearchEvaluationScore: internationalSchema }
      : {}),
    scientificActivity: scientificActivitySchema,
    ...(communitySchema ? { communityActivities: communitySchema } : {}),
    researchEvaluations: researchEvaluationsSchema,
    notes: evaluationNotesSchema,
    fieldScores: fieldScoresSchema,
  });

  const cappedPayload = evaluationPayloadSchema.superRefine(capResearchRows);

  const createEvaluationSchema = z.object({
    evaluation: cappedPayload,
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
