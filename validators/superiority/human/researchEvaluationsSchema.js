const { z } = require("zod");
const { RESEARCH_SCORE_MAX, RESEARCHER_ROLE_SCORE_MAX } = require("../../../config/formRules");

const researchScoreSchema = z.object({
  researchId: z
    .string()
    .regex(/^[0-9a-fA-F]{24}$/, { error: "معرّف البحث غير صالح." })
    .nullable()
    .optional(),
  researchScore: z.coerce.number().min(0).max(RESEARCH_SCORE_MAX).nullable().optional(),
  researcherRoleScore: z.coerce.number().min(0).max(RESEARCHER_ROLE_SCORE_MAX).nullable().optional(),
  // بيانات البحث كما يعرضها المحكّم (الدور، الربع/درجة المجلس، التخصص، درجة
  // الصف). تُقبل مع صف الدرجة وتُحفظ معه، وتعود كما أُدخلت عند إعادة الفتح.
  role: z.string().trim().max(100).nullable().optional(),
  quartile: z.string().trim().max(100).nullable().optional(),
  councilRating: z.string().trim().max(100).nullable().optional(),
  isSpecialized: z.boolean().nullable().optional(),
  score: z.coerce
    .number()
    .min(0)
    .max(RESEARCH_SCORE_MAX + RESEARCHER_ROLE_SCORE_MAX)
    .nullable()
    .optional(),
  note: z.string().max(2000).nullable().optional(),
});

const researchScoresSchema = z
  .array(researchScoreSchema, {
    error: "يُرجى إرسال درجات الأبحاث كقائمة.",
  })
  .optional();

// صفوف عرض الأبحاث كما ترسلها شاشة التحكيم: درجة الصف + الدور + الربع/درجة
// المجلس + التخصص + الملاحظة. لا تُجمَع درجاتها هنا؛ الدرجات تُجمع من
// councilApproved/researchScores، وهذه الصفوف تُحفظ للعرض وإعادة الفتح.
const researchEvaluationsSchema = z
  .array(researchScoreSchema, {
    error: "يُرجى إرسال صفوف تقييم الأبحاث كقائمة.",
  })
  .optional();

const evaluationNotesSchema = z
  .record(z.string(), z.string().max(1000))
  .optional();

const councilApprovedScoreSchema = z.object({
  researchId: z
    .string()
    .regex(/^[0-9a-fA-F]{24}$/, { error: "معرّف البحث غير صالح." })
    .nullable()
    .optional(),
  researchScore: z.coerce.number().min(0).max(RESEARCH_SCORE_MAX).nullable().optional(),
  researcherRoleScore: z.coerce.number().min(0).max(RESEARCHER_ROLE_SCORE_MAX).nullable().optional(),
  // بيانات البحث كما يعرضها المحكّم (الدور، الربع/درجة المجلس، التخصص، درجة
  // الصف). تُقبل مع صف الدرجة وتُحفظ معه، وتعود كما أُدخلت عند إعادة الفتح.
  role: z.string().trim().max(100).nullable().optional(),
  quartile: z.string().trim().max(100).nullable().optional(),
  councilRating: z.string().trim().max(100).nullable().optional(),
  isSpecialized: z.boolean().nullable().optional(),
  score: z.coerce
    .number()
    .min(0)
    .max(RESEARCH_SCORE_MAX + RESEARCHER_ROLE_SCORE_MAX)
    .nullable()
    .optional(),
  note: z.string().max(2000).nullable().optional(),
});

const councilApprovedScoresSchema = z
  .array(councilApprovedScoreSchema, {
    error: "يُرجى إرسال درجات أبحاث المجلس كقائمة.",
  })
  .optional();

module.exports = {
  researchScoreSchema,
  researchScoresSchema,
  researchEvaluationsSchema,
  evaluationNotesSchema,
  councilApprovedScoreSchema,
  councilApprovedScoresSchema,
};
