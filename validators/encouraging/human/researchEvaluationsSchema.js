const { z } = require("zod");

// صف تقييم المحكّم لكل بحث (اختياري) — يُقبل ويُحفظ دون كسر التقييمات القديمة.
// الفرونت يرسل الحقول غير المستخدمة بقيمة null فتُقبل كأنها غير موجودة.
const nullableText = (max) => z.string().max(max).nullable().optional();
const researchEvaluationSchema = z.object({
  researchId: z
    .string()
    .regex(/^[0-9a-fA-F]{24}$/, { error: "معرّف البحث غير صالح." })
    .nullable()
    .optional(),
  role: nullableText(100),
  quartile: nullableText(20),
  councilRating: nullableText(20),
  isSpecialized: z.boolean().nullable().optional(),
  score: z.coerce.number().min(0).max(50).nullable().optional(),
  note: nullableText(2000),
});

const researchEvaluationsSchema = z
  .array(researchEvaluationSchema, {
    error: "يُرجى إرسال تقييم الأبحاث كقائمة.",
  })
  .optional();

/* بيانات المحكّم في تذييل الاستمارة (تُحفظ كما هي وتظهر في تقرير التقييم). */
const reviewerSchema = z
  .object({
    name: z.string().max(500).optional(),
    nationalId: z.string().max(500).optional(),
    mobile: z.string().max(500).optional(),
    specialization: z.string().max(500).optional(),
    signature: z.string().max(500).optional(),
  })
  .optional();

/* ملاحظات البنود: مفتاح البند → نص الملاحظة. */
const evaluationNotesSchema = z
  .record(z.string(), z.string().max(1000))
  .optional();

module.exports = {
  researchEvaluationSchema,
  researchEvaluationsSchema,
  reviewerSchema,
  evaluationNotesSchema,
};
