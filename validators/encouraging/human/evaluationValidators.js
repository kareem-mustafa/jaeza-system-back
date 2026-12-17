const {
  councilApprovedScoresSchema,
  researchScoresSchema,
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

  const publishing =
    L.publishing && typeof L.publishing === "object"
      ? L.publishing
      : { total: 60, council: 25, international: 35 };

  const councilScoreSchema = scoreField(
    "درجة أبحاث المجلس الأعلى للجامعات",
    publishing.council,
  );

  const internationalScoreSchema = scoreField(
    "درجة الأبحاث الدولية",
    publishing.international,
  );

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

  // مفاتيح ملاحظات البنود: قائمة مغلقة من الـconfig (نفس مفاتيح الـnotes
  // اللي بيقراها الـPDF بالحرف) — أي مفتاح تاني يُرفض بدل ما يتخزن صامتًا.
  const allowedNoteKeys = [];
  for (const item of config.activityItems) {
    allowedNoteKeys.push(`scientificActivity.${item.key}`);
  }
  if (L.community) {
    allowedNoteKeys.push(
      "communityActivities.communityActivitiesSub",
      "communityActivities.administrativePositions",
    );
  }
  const evaluationNotesSchema = allowedNoteKeys.length
    ? z.partialRecord(z.enum(allowedNoteKeys), z.string().max(1000)).optional()
    : z.record(z.string(), z.string().max(1000)).optional();

  // الصف بيعدّ "درجة" بس لو فيه درجة فعلية — صف بملاحظة فقط ما يكفيش.
  const rowHasScore = (row) =>
    row?.researchScore != null || row?.researcherRoleScore != null;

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
      ["councilApproved", "councilApprovedResearchScore", (typeof config.limits.publishing === "object" ? config.limits.publishing.council : config.limits.publishing), "أبحاث المجلس"],
      ["researchScores", "internationalResearchScore", (typeof config.limits.publishing === "object" ? config.limits.publishing.international : config.limits.publishing), "الأبحاث الدولية"],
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
    internationalResearchScore: internationalScoreSchema,
    councilApproved: councilApprovedScoresSchema,
    researchScores: researchScoresSchema,
    scientificActivity: scientificActivitySchema,
    ...(communitySchema ? { communityActivities: communitySchema } : {}),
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
