const {
  researchEvaluationsSchema,
  reviewerSchema,
  evaluationNotesSchema,
} = require("../shared/researchEvaluationsSchema");
const { z } = require("zod");
const { numberField, enumOf, objectIdField } = require("../zodMessages");
const { EVALUATION_LIMITS: L } = require("../../utils/superiority/general/generalSectorGrades");

/* الحالة اللي التقييم بيتسجّل بيها أول ما المحكّم يقدّمه (لحد ما الـ supervisor يبتدي) */
const JUDGMENT_PENDING_STATUS = "قيد المراجعة";

/* قرارات الـ supervisor على تقييم المحكّم (نفس enum الموديل من غير "قيد المراجعة") */
const JUDGMENT_STATUSES = ["مقبول", "مرفوض", "مستبدل"];

/* حقل درجة فرعية: رقم اختياري بين 0 والحد الأقصى المسموح */
const scoreField = (label, max) =>
  numberField(label, undefined, {
    min: 0,
    minMsg: `يُرجى إدخال ${label} بقيمة غير سالبة.`,
    max,
    maxMsg: `يُرجى ألا تزيد ${label} عن ${max}.`,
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

/* تفصيل درجة كل بحث: اختياري، وحدوده القصوى لكل بحث على حدة */
const researchScoreSchema = z.object({
  researchId: objectIdField("معرّف البحث"),
  quartileScore: scoreField("درجة الربع للبحث", 4),
  researcherRoleScore: scoreField("درجة دور الباحث في البحث", 0.5),
  note: z.string().max(1000).optional(),
});

/* تقييم المحكّم كامل (الإجماليات بتتحسب في السيرفر ومش بتُقرأ من العميل) */
const evaluationPayloadSchema = z.object({
  scipScore: scipScoreSchema,
  internationalResearchEvaluationScore: internationalSchema,
  scientificActivity: scientificActivitySchema,
  researchScores: z
    .array(researchScoreSchema, {
      error: "يُرجى إرسال درجات الأبحاث كقائمة.",
    })
    .max(50, { error: "يُرجى ألا يزيد عدد الأبحاث عن 50 بحثًا." })
    .optional(),
  researchEvaluations: researchEvaluationsSchema,
  reviewer: reviewerSchema,
  notes: evaluationNotesSchema,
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
