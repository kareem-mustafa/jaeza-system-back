const {
  councilApprovedScoresSchema,
  researchScoresSchema,
} = require("./researchEvaluationsSchema");

const { z } = require("zod");
const { numberField, enumOf } = require("../../zodMessages");

const JUDGMENT_PENDING_STATUS = "قيد المراجعة";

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

  const evaluationPayloadSchema = z.object({
    councilApprovedResearchScore: councilScoreSchema,
    internationalResearchScore: internationalScoreSchema,
    councilApproved: councilApprovedScoresSchema,
    researchScores: researchScoresSchema,
    scientificActivity: scientificActivitySchema,
    ...(communitySchema ? { communityActivities: communitySchema } : {}),
    notes: evaluationNotesSchema,
  }).refine(
    (payload) => {
      if (payload?.councilApprovedResearchScore !== undefined) return true;
      if (payload?.internationalResearchScore !== undefined) return true;
      if (Array.isArray(payload?.researchScores) && payload.researchScores.some(rowHasScore)) {
        return true;
      }
      if (Array.isArray(payload?.councilApproved) && payload.councilApproved.some(rowHasScore)) {
        return true;
      }
      if (
        Object.values(payload?.scientificActivity || {}).some(
          (value) => value !== undefined,
        )
      ) {
        return true;
      }
      return Object.values(payload?.communityActivities || {}).some(
        (value) => value !== undefined,
      );
    },
    {
      message: "يُرجى إدخال درجة واحدة على الأقل قبل حفظ التقييم.",
      path: ["evaluation"],
    },
  ).refine(
    (payload) => {
      const activityTotal = Object.values(payload?.scientificActivity || {}).reduce(
        (sum, value) => sum + (Number(value) || 0),
        0,
      );
      const total =
        (Number(payload?.councilApprovedResearchScore) || 0) +
        (Number(payload?.internationalResearchScore) || 0) +
        activityTotal;
      return total <= (L.finalScore ?? 100);
    },
    {
      message:
        "درجة النشر العلمي الدولي لا تتجاوز 60 — راجع جدولي أبحاث المجلس والأبحاث الدولية، والمجموع الكلي لا يتجاوز 100.",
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
