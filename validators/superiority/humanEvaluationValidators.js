const {
  researchEvaluationsSchema,
  reviewerSchema,
  evaluationNotesSchema,
} = require("../shared/researchEvaluationsSchema");
const { z } = require("zod");
const { numberField, enumOf } = require("../zodMessages");
const { EVALUATION_LIMITS: L } = require("../../utils/superiority/human/evaluationLimits");

/* حقل درجة فرعية: رقم اختياري بين 0 والحد الأقصى المسموح */
const scoreField = (label, max) =>
  numberField(label, undefined, {
    min: 0,
    minMsg: `يُرجى إدخال ${label} بقيمة غير سالبة.`,
    max,
    maxMsg: `يُرجى ألا تزيد ${label} عن ${max}.`,
  }).optional();

/* councilApprovedResearchScore: رقم مباشر (الشكل الموحد الجديد) أو الكائن المتداخل القديم.
 * القيمة تُتجاهل دائمًا لأن الدرجات تُحسب من السيرفر في هذه الجائزة. */
const councilApprovedResearchScoreSchema = z
  .union([
    scoreField("درجة الأبحاث المعتمدة من المجلس", 100),
    z.object({
      councilApprovedResearchScore: scoreField("درجة الأبحاث المعتمدة من المجلس", 100),
    }),
  ])
  .optional();

/* تقييم الأبحاث الدولية: دور الباحث + publication tier */
const internationalSchema = z
  .object({
    researchRoleScore: scoreField("درجة دور الباحث", L.internationalResearchEvaluationScore.researchRoleScore),
    publicationTierScore: scoreField("درجة publication tier", L.internationalResearchEvaluationScore.publicationTierScore),
  })
  .optional();

/* النشاط العلمي: كل عنصر بدرجته */
const scientificActivitySchema = z
  .object({
    awardsGrantsPatents: scoreField("درجة الجوائز والمنح وبراءات الاختراع", L.awardsGrantsPatents.total),
    scientificBodyMembership: scoreField("درجة العضوية في الهيئات العلمية", L.scientificBodyMembership.total),
    conferenceParticipation: scoreField("درجة المشاركة في المؤتمرات", L.conferenceParticipation.total),
    thesisSupervision: scoreField("درجة الإشراف على الرسائل", L.thesisSupervision.total),
    // بلوك 5: المؤلفات والتحكيم والترجمة والمشروعات الممولة تتجمع في combinedGroupScore فقط
    combinedGroupScore: scoreField("درجة المجموعة المجمعة", L.combinedGroupScore.total),
    // بلوك 6
    studyPrograms: scoreField("درجة إعداد البرامج الدراسية", L.studyPrograms.total),
    nationalProjects: scoreField("درجة المشاريع القومية", L.nationalProjects.total),
    caravansConsultations: scoreField("درجة القوافل والاستشارات", L.caravansConsultations.total),
    communityPrograms: scoreField("درجة البرامج ذات المردود المجتمعي", L.communityPrograms.total),
    charitableAssociations: scoreField("درجة الجمعيات الخيرية", L.charitableAssociations.total),
    publicServiceWorks: scoreField("درجة الخدمة العامة", L.publicServiceWorks.total),
    // من غير cap فردي: سقفها الجزء 2 كله (15)
    qualityActivities: scoreField("درجة أعمال الجودة", L.part2Total.total),
    studentCommunityActivities: scoreField("درجة الأنشطة الطلابية", L.part2Total.total),
    administrativePositions: scoreField("درجة المناصب الإدارية", L.part2Total.total),
    // universityActivities: بدون درجة (TODO) فمش بتتقبل من الـ client
  })
  .optional();

/* ملاحظة المحكّم لكل بحث (الدرجات نفسها محسوبة من السيرفر في هذه الجائزة) */
const researchScoreSchema = z.object({
  researchId: z
    .string()
    .regex(/^[0-9a-fA-F]{24}$/, { error: "معرّف البحث غير صالح." })
    .optional(),
  note: z.string().max(1000).optional(),
});

/* تقييم المحكّم كامل */
const evaluationPayloadSchema = z.object({
  councilApprovedResearchScore: councilApprovedResearchScoreSchema,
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

/* المحكّم ما بييبعتش حالة الحكم — بتتسجّل "قيد المراجعة" تلقائيًا */
const createHumanEvaluationSchema = z.object({
  evaluation: evaluationPayloadSchema,
});

const updateHumanEvaluationSchema = createHumanEvaluationSchema;

/* قرار الـ supervisor على تقييم محكّم: قبول / رفض / استبدال */
const JUDGMENT_PENDING_STATUS = "قيد المراجعة";
const JUDGMENT_STATUSES = ["مقبول", "مرفوض", "مستبدل"];

const updateJudgmentStatusSchema = z.object({
  statusOfJudgment: enumOf(JUDGMENT_STATUSES, "حالة الحكم"),
});

module.exports = {
  JUDGMENT_PENDING_STATUS,
  JUDGMENT_STATUSES,
  createHumanEvaluationSchema,
  updateHumanEvaluationSchema,
  updateJudgmentStatusSchema,
};