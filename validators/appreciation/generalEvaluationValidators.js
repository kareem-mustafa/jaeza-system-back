const { z } = require("zod");
const { numberField, enumOf } = require("../zodMessages");
const { EVALUATION_LIMITS: L } = require("../../utils/appreciation/general/evaluationLimits");

/* نسخة التقديرية من validators/superiority/generalEvaluationValidators.js
 * الحدود من utils/appreciation/general/evaluationLimits.js:
 * أ) Scopus (40) = h-index (25) + اقتباسات (15)
 * ب) النشاط العلمي (40) = 5/5/5/5/5/5/10
 * ج) النشاط المجتمعي والمناصب (20) = أنشطة (15) + مناصب (5)
 * ومن غير درجات الأبحاث الدولية خالص. */

/* الحالة اللي التقييم بيتسجّل بيها أول ما المحكّم يقدّمه (لحد ما الـ supervisor يبتدي) */
const JUDGMENT_PENDING_STATUS = "قيد المراجعة";

/* قرارات الـ supervisor على تقييم المحكّم (نفس enum الموديل من غير "قيد المراجعة") */
const JUDGMENT_STATUSES = ["مقبول", "مرفوض", "مستبدل"];

/* حقل درجة فرعية: رقم اختياري بين 0 والحد الأقصى المسموح */
const scoreField = (label, max) =>
  numberField(label, undefined, {
    min: 0,
    minMsg: `${label} لا يمكن أن يكون سالباً`,
    max,
    maxMsg: `${label} أكبر من الحد الأقصى المسموح (${max})`,
  }).optional();

/* أ) النشر الدولي: h-index + الاقتباسات */
const scipScoreSchema = z
  .object({
    hindexScore: scoreField("درجة h-index", L.scipScore.hindexScore),
    citationsScore: scoreField("درجة الاقتباسات", L.scipScore.citationsScore),
  })
  .optional();

/* ب) النشاط العلمي: كل عنصر بدرجته */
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

/* تقييم المحكّم كامل (الإجماليات بتتحسب في السيرفر ومش بتُقرأ من العميل) */
const evaluationPayloadSchema = z.object({
  scipScore: scipScoreSchema,
  scientificActivity: scientificActivitySchema,
  communityActivity: communityActivitySchema,
});

/* المحكّم ما بييبعتش حالة الحكم — بتتسجّل "قيد المراجعة" تلقائيًا لحد قرار الـ supervisor */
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
