const { researchEvaluationsSchema } = require("../shared/researchEvaluationsSchema");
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

/* councilApprovedResearchScore: 0..40 */
const councilApprovedResearchScoreSchema = z
  .object({
    councilApprovedResearchScore: scoreField("درجة البحوث المعتمدة من المجلس", L.councilApprovedResearchScore.total),
  })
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

/* تقييم المحكّم كامل */
const evaluationPayloadSchema = z.object({
  councilApprovedResearchScore: councilApprovedResearchScoreSchema,
  internationalResearchEvaluationScore: internationalSchema,
  scientificActivity: scientificActivitySchema,
  researchEvaluations: researchEvaluationsSchema,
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