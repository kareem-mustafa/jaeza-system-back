const {
  researchEvaluationsSchema,
  reviewerSchema,
  evaluationNotesSchema,
} = require("../shared/researchEvaluationsSchema");
const { z } = require("zod");
const { numberField, enumOf } = require("../zodMessages");
const { EVALUATION_LIMITS: L } = require("../../utils/appreciation/general/evaluationLimits");

/* نسخة التقديرية من validators/superiority/generalEvaluationValidators.js
 * الحدود من utils/appreciation/general/evaluationLimits.js:
 * أ) Scopus (40) = h-index (25) + اقتباسات (15)
 * ب) النشاط العلمي (40) = 5/5/5/5/5/5/10
 * ج) النشاط المجتمعي والمناصب (20) = أنشطة (15) + مناصب (5)
 * ولا توجد درجات للأبحاث الدولية إطلاقًا. */

/* الحالة التي يُسجّل بها التقييم أول ما يقدّمه المحكّم (حتى يبدأ الـsupervisor) */
const JUDGMENT_PENDING_STATUS = "قيد المراجعة";

/* قرارات الـ supervisor على تقييم المحكّم (نفس enum الموديل بدون "قيد المراجعة") */
const JUDGMENT_STATUSES = ["مقبول", "مرفوض", "مستبدل"];

/* حقل درجة فرعية: رقم اختياري بين 0 والحد الأقصى المسموح */
const scoreField = (label, max) =>
  numberField(label, undefined, {
    min: 0,
    minMsg: `يُرجى إدخال ${label} بقيمة غير سالبة.`,
    max,
    maxMsg: `يُرجى ألا تزيد ${label} عن ${max}.`,
  }).optional();

/* أ) النشر الدولي: h-index + الاقتباسات */
const scipScoreSchema = z
  .object({
    hindexScore: scoreField("درجة h-index", L.scipScore.hindexScore),
    citationsScore: scoreField("درجة الاقتباسات", L.scipScore.citationsScore),
  })
  .optional();

/* ب) النشاط العلمي: لكل عنصر درجته */
const scientificActivitySchema = z
  .object({
    awardsGrantsPatents: scoreField(
      "درجة الجوائز والمنح وبراءات الاختراع",
      L.scientificActivity.awardsGrantsPatents,
    ),
    scientificBodyMembership: scoreField(
      "درجة العضوية في الهيئات العلمية",
      L.scientificActivity.scientificBodyMembership,
    ),
    conferenceParticipation: scoreField(
      "درجة المشاركة في المؤتمرات",
      L.scientificActivity.conferenceParticipation,
    ),
    thesisSupervision: scoreField(
      "درجة الإشراف على الرسائل",
      L.scientificActivity.thesisSupervision,
    ),
    publishedWorks: scoreField(
      "درجة المؤلفات العلمية",
      L.scientificActivity.publishedWorks,
    ),
    reviewActivities: scoreField(
      "درجة أنشطة التحكيم والمراجعة",
      L.scientificActivity.reviewActivities,
    ),
    fundedResearch: scoreField(
      "درجة الأبحاث الممولة",
      L.scientificActivity.fundedResearch,
    ),
  })
  .optional();

/* ج) النشاط المجتمعي والمناصب الإدارية */
const communityActivitySchema = z
  .object({
    communityActivitySub: scoreField(
      "درجة الأنشطة المجتمعية",
      L.communityActivity.communityActivitySub,
    ),
    administrativePositions: scoreField(
      "درجة المناصب الإدارية",
      L.communityActivity.administrativePositions,
    ),
  })
  .optional();

/* تقييم المحكّم كاملًا (تُحسب الإجماليات في السيرفر ولا تُقرأ من العميل) */
const evaluationPayloadSchema = z.object({
  scipScore: scipScoreSchema,
  scientificActivity: scientificActivitySchema,
  communityActivity: communityActivitySchema,
  researchScores: z.array(z.object({
    researchId: z.any().optional(),
    note: z.string().max(1000).optional(),
  })).optional(),
  researchEvaluations: researchEvaluationsSchema,
  reviewer: reviewerSchema,
  notes: evaluationNotesSchema,
});

/* لا يُرسل المحكّم حالة الحكم — تُسجّل "قيد المراجعة" تلقائيًا حتى قرار الـsupervisor */
const createAppreciationEvaluationSchema = z.object({
  evaluation: evaluationPayloadSchema,
});

const updateAppreciationEvaluationSchema = createAppreciationEvaluationSchema;

/* قرار الـ supervisor على تقييم محكّم: قبول / رفض / استبدال */
const updateJudgmentStatusSchema = z.object({
  statusOfJudgment: enumOf(JUDGMENT_STATUSES, "حالة الحكم"),
});

module.exports = {
  JUDGMENT_PENDING_STATUS,
  JUDGMENT_STATUSES,
  createAppreciationEvaluationSchema,
  updateAppreciationEvaluationSchema,
  updateJudgmentStatusSchema,
};
