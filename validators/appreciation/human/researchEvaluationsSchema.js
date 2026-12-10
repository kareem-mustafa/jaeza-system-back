// تحقق Zod لـالجائزة التقديرية للقطاع الإنساني: researchScoreSchema، researchScoresSchema، evaluationNotesSchema، councilApprovedScoreSchema، councilApprovedScoresSchema.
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
  note: z.string().max(2000).nullable().optional(),
});

const researchScoresSchema = z
  .array(researchScoreSchema, {
    error: "يُرجى إرسال درجات الأبحاث كقائمة.",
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
  evaluationNotesSchema,
  councilApprovedScoreSchema,
  councilApprovedScoresSchema,
};
