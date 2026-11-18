const { z } = require("zod");

// صف تقييم المحكّم لكل بحث (اختياري) — يُقبل ويُحفظ دون كسر التقييمات القديمة.
const researchEvaluationSchema = z.object({
  researchId: z
    .string()
    .regex(/^[0-9a-fA-F]{24}$/, { error: "معرّف البحث غير صالح." })
    .optional(),
  role: z.string().max(100).optional(),
  quartile: z.string().max(20).optional(),
  councilRating: z.string().max(20).optional(),
  isSpecialized: z.boolean().nullable().optional(),
  score: z.coerce.number().min(0).max(50).optional(),
  note: z.string().max(2000).optional(),
});

const researchEvaluationsSchema = z
  .array(researchEvaluationSchema, {
    error: "يُرجى إرسال تقييم الأبحاث كقائمة.",
  })
  .max(100, { error: "يُرجى ألا يزيد عدد الأبحاث عن 100 بحث." })
  .optional();

module.exports = { researchEvaluationSchema, researchEvaluationsSchema };
