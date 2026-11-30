// مخططات التحقق من طلبات المحكم الرابع (zod).

const { z } = require("zod");

const objectId = z
  .string({ error: "يُرجى إرسال معرّف صالح." })
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, { error: "معرّف المحكّم غير صالح." });

const activateFourthArbitratorSchema = z.object({
  judgeId: objectId,
  reason: z
    .string()
    .trim()
    .max(500, { error: "يُرجى ألا يزيد سبب التفعيل عن 500 حرف." })
    .optional(),
});

module.exports = { activateFourthArbitratorSchema };
