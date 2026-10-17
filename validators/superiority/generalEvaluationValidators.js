// Validators تقييم المحكّم لطلب القطاع العام (جائزة التفوق - العلوم).
// المحكّم بيبعت الدرجات الفرعية (leaves) بس، والسيرفر بيحسب الإجماليات.
// حالة الحكم ما بتبقاش من المحكّم — الـ supervisor هو اللي بيقررها بعد ما يشوف التقييمات.
const { z } = require("zod");
const { numberField, enumOf } = require("../zodMessages");
const { EVALUATION_LIMITS: L } = require("../../utils/superiority/general/generalSectorGrades");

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

/* النشر الدولي: h-index + الاقتباسات */
const scipScoreSchema = z
  .object({
    hindexScore: scoreField("درجة h-index", L.scipScore.hindexScore),
    citationsScore: scoreField("درجة الاقتباسات", L.scipScore.citationsScore),
  })
  .optional();

/* تقييم الأبحاث الدولية: دور الباحث + الربع */
const internationalSchema = z
  .object({
    researchRoleScore: scoreField(
      "درجة دور الباحث",
      L.internationalResearchEvaluationScore.researchRoleScore,
    ),
    quartileScore: scoreField(
      "درجة الربع (Quartile)",
      L.internationalResearchEvaluationScore.quartileScore,
    ),
  })
  .optional();

/* النشاط العلمي: كل عنصر بدرجته */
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
    communityActivities: scoreField(
      "درجة الأنشطة المجتمعية",
      L.scientificActivity.communityActivities,
    ),
  })
  .optional();

/* تقييم المحكّم كامل (الإجماليات بتتحسب في السيرفر ومش بتُقرأ من العميل) */
const evaluationPayloadSchema = z.object({
  scipScore: scipScoreSchema,
  internationalResearchEvaluationScore: internationalSchema,
  scientificActivity: scientificActivitySchema,
});

/* المحكّم ما بييبعتش حالة الحكم — بتتسجّل "قيد المراجعة" تلقائيًا لحد قرار الـ supervisor */
const createGeneralEvaluationSchema = z.object({
  evaluation: evaluationPayloadSchema,
});

const updateGeneralEvaluationSchema = createGeneralEvaluationSchema;

/* قرار الـ supervisor على تقييم محكّم: قبول / رفض / استبدال */
const updateJudgmentStatusSchema = z.object({
  statusOfJudgment: enumOf(JUDGMENT_STATUSES, "حالة الحكم"),
});

module.exports = {
  JUDGMENT_PENDING_STATUS,
  JUDGMENT_STATUSES,
  createGeneralEvaluationSchema,
  updateGeneralEvaluationSchema,
  updateJudgmentStatusSchema,
};
