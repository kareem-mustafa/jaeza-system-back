const { z } = require("zod");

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
  reviewerSchema,
  evaluationNotesSchema,
};
