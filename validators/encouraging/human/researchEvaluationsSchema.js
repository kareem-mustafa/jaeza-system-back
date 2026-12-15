const { z } = require("zod");
const config = require("../../../utils/encouraging/human/scoring");

const L = config.limits;
const COUNCIL_RESEARCH_SCORE_MAX = L.councilResearchScoreMax ?? 5;
const INTERNATIONAL_RESEARCH_SCORE_MAX = L.internationalResearchScoreMax ?? 7;
const RESEARCHER_ROLE_SCORE_MAX = L.researcherRoleScoreMax ?? 2;
const ROLE_POINTS = L.rolePoints
  ? [L.rolePoints.sole, L.rolePoints.corresponding, L.rolePoints.coAuthor]
  : [2, 1, 0.5];
const COUNCIL_PAPERS_MAX = L.councilPapersMax ?? 5;
const INTERNATIONAL_PAPERS_MAX = L.internationalPapersMax ?? 5;

const roleScoreSchema = z.coerce
  .number()
  .min(0)
  .max(RESEARCHER_ROLE_SCORE_MAX)
  .refine((value) => ROLE_POINTS.includes(value), {
    error: "درجة دور الباحث يجب أن تكون 2 (وحيد) أو 1 (مراسل) أو 0.5 (مشارك).",
  })
  .nullable()
  .optional();

const researchScoreSchema = z.object({
  researchId: z
    .string()
    .regex(/^[0-9a-fA-F]{24}$/, { error: "معرّف البحث غير صالح." })
    .nullable()
    .optional(),
  researchScore: z.coerce
    .number()
    .min(0)
    .max(
      INTERNATIONAL_RESEARCH_SCORE_MAX,
      `درجة البحث لا تتجاوز ${INTERNATIONAL_RESEARCH_SCORE_MAX}.`,
    )
    .nullable()
    .optional(),
  researcherRoleScore: roleScoreSchema,
  note: z.string().max(2000).nullable().optional(),
});

const researchScoresSchema = z
  .array(researchScoreSchema, {
    error: "يُرجى إرسال درجات الأبحاث كقائمة.",
  })
  .max(
    INTERNATIONAL_PAPERS_MAX,
    `الأبحاث الدولية ${INTERNATIONAL_PAPERS_MAX} كحد أقصى في كل جدول.`,
  )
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
  researchScore: z.coerce
    .number()
    .min(0)
    .max(
      COUNCIL_RESEARCH_SCORE_MAX,
      `درجة بحث المجلس لا تتجاوز ${COUNCIL_RESEARCH_SCORE_MAX}.`,
    )
    .nullable()
    .optional(),
  // دور الباحث للأبحاث الدولية فقط؛ يُقبل الحقل اختياريًا للتوافق مع
  // الصفوف القديمة لكنه لا يُحتسب ولا يُطلب لصفوف المجلس.
  researcherRoleScore: z.coerce
    .number()
    .min(0)
    .max(RESEARCHER_ROLE_SCORE_MAX)
    .nullable()
    .optional(),
  note: z.string().max(2000).nullable().optional(),
});

const councilApprovedScoresSchema = z
  .array(councilApprovedScoreSchema, {
    error: "يُرجى إرسال درجات أبحاث المجلس كقائمة.",
  })
  .max(COUNCIL_PAPERS_MAX, `أبحاث المجلس ${COUNCIL_PAPERS_MAX} كحد أقصى في كل جدول.`)
  .optional();

module.exports = {
  researchScoreSchema,
  researchScoresSchema,
  evaluationNotesSchema,
  councilApprovedScoreSchema,
  councilApprovedScoresSchema,
};
