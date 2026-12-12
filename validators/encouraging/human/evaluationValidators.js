// تحقق Zod لـالجائزة التشجيعية للقطاع الإنساني: buildEvaluationValidators، JUDGMENT_PENDING_STATUS، JUDGMENT_STATUSES.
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

  // مفاتيح ملاحظات البنود: قائمة مغلقة من الـconfig (نفس مفاتيح الـnotes
  // اللي بيقراها الـPDF بالحرف) — أي مفتاح تاني يُرفض بدل ما يتخزن صامتًا.
  const allowedNoteKeys = [];
  if (L.researchEvaluation) {
    allowedNoteKeys.push(
      "internationalResearchEvaluationScore.researchTypeScore",
      "internationalResearchEvaluationScore.researchRoleScore",
    );
  }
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
    councilApproved: councilApprovedScoresSchema,
    researchScores: researchScoresSchema,
    ...(internationalSchema
      ? { internationalResearchEvaluationScore: internationalSchema }
      : {}),
    scientificActivity: scientificActivitySchema,
    ...(communitySchema ? { communityActivities: communitySchema } : {}),
    notes: evaluationNotesSchema,
  }).refine(
    (payload) => {
      if (payload?.councilApprovedResearchScore !== undefined) return true;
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
