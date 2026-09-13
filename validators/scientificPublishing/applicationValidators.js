const { z } = require("zod");

const objectId = z.string().min(1, "المعرّف مطلوب").regex(/^[0-9a-fA-F]{24}$/, "المعرّف غير صالح (يجب أن يكون 16 هكساديسيمال)");

const paymentSchema = z
  .object({
    valueNumber: z.number({ invalid_type_error: "قيمة الدفع يجب أن تكون رقماً" }).min(0, "قيمة الدفع لا يمكن أن تكون سالبة").optional(),
    valueWords: z.string({ invalid_type_error: "قيمة الدفع بالحروف يجب أن تكون نصاً" }).optional(),
    currency: z.enum(["USD", "EUR", "CHF", "GBP", "JPY", "EGP", "SAR"], { errorMap: () => ({ message: "العملة غير صالحة (يجب أن تكون: USD, EUR, CHF, GBP, JPY, EGP, SAR)" }) }).optional(),
    date: z.coerce.date({ invalid_type_error: "تاريخ الدفع غير صالح" }).optional(),
    name: z.string({ invalid_type_error: "اسم المستلم يجب أن يكون نصاً" }).optional(),
    receiptNumber: z.string({ invalid_type_error: "رقم الإيصال يجب أن يكون نصاً" }).optional(),
    method: z.enum(["نقدي", "تحويل من حساب", "فيزا"], { errorMap: () => ({ message: "طريقة الدفع غير صالحة (يجب أن تكون: نقدي، تحويل من حساب، فيزا)" }) }).optional(),
  })
  .optional();

const financialDetailsSchema = z
  .object({
    isPaidByApplicant: z.boolean({ invalid_type_error: "قيمة 'هل دفع المتقدم الرسوم' يجب أن تكون صحيحة أو خاطئة" }).optional(),
    payment: paymentSchema,
  })
  .optional()
  .superRefine((val, ctx) => {
    if (val?.isPaidByApplicant) {
      const p = val.payment;
      const missing = [];
      if (!p || p.valueNumber === undefined || p.valueNumber === null) missing.push("قيمة الدفع");
      if (!p || !p.currency) missing.push("العملة");
      if (!p || !p.method) missing.push("طريقة الدفع");
      if (!p || !p.date) missing.push("التاريخ");
      if (missing.length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `بيانات الدفع ناقصة: ${missing.join("، ")} مطلوبة عند تحديد أن المتقدم دفع الرسوم`,
        });
      }
    }
  });

const wosClassificationSchema = z
  .object({
    active: z.boolean({ invalid_type_error: "قيمة 'نشط' يجب أن تكون صحيحة أو خاطئة" }).optional(),
    wosQuartile: z.enum(["q1", "q2", "q3", "q4", "other"], { errorMap: () => ({ message: "تصنيف WOS غير صالح (يجب أن تكون: q1, q2, q3, q4, other)" }) }).optional(),
  })
  .optional();

const scopusClassificationSchema = z
  .object({
    active: z.boolean({ invalid_type_error: "قيمة 'نشط' يجب أن تكون صحيحة أو خاطئة" }).optional(),
    scopusQuartile: z.enum(["q1", "q2", "q3", "q4", "other"], { errorMap: () => ({ message: "تصنيف Scopus غير صالح (يجب أن تكون: q1, q2, q3, q4, other)" }) }).optional(),
  })
  .optional();

const journalEntryCreateSchema = z.object({
  journalTitle: z.string({ invalid_type_error: "عنوان المجلة يجب أن يكون نصاً" }).trim().min(1, "عنوان المجلة مطلوب"),
  journalUrl: z.string({ invalid_type_error: "رابط المجلة يجب أن يكون نصاً" }).url("رابط المجلة غير صالح (يجب أن يبدأ بـ http:// أو https://)").optional().or(z.literal("")),
  isDrafted: z.boolean({ invalid_type_error: "قيمة 'مسودة' يجب أن تكون صحيحة أو خاطئة" }).optional(),
  wosClassification: wosClassificationSchema,
  scopusClassification: scopusClassificationSchema,
  journalRole: z.enum(["باحث اول", "باحث مراسل", "غير ذلك"], { errorMap: () => ({ message: "دور الباحث غير صالح (يجب أن يكون: باحث أول، باحث مراسل، غير ذلك)" }) }).optional(),
  impactFactor: z.number({ invalid_type_error: "معامل التأثير يجب أن يكون رقماً" }).min(0, "معامل التأثير لا يمكن أن يكون سالباً").max(10, "معامل التأثير لا يمكن أن يتجاوز 10").optional(),
  researchTitle: z.string({ invalid_type_error: "عنوان البحث يجب أن يكون نصاً" }).trim().min(1, "عنوان البحث مطلوب"),
  researchUrl: z.string({ invalid_type_error: "رابط البحث يجب أن يكون نصاً" }).url("رابط البحث غير صالح (يجب أن يبدأ بـ http:// أو https://)").optional().or(z.literal("")),
  researchAuthors: z.array(z.string({ invalid_type_error: "اسم المؤلف يجب أن يكون نصاً" })).optional(),
  publishDate: z.coerce.date({ invalid_type_error: "تاريخ النشر غير صالح" }).optional(),
  journalId: z.string({ invalid_type_error: "رقم المجلة يجب أن يكون نصاً" }).optional(),
  pageCountFrom: z.string({ invalid_type_error: "رقم الصفحة الابتدائية يجب أن يكون نصاً" }).optional(),
  pageCountTo: z.string({ invalid_type_error: "رقم الصفحة النهائية يجب أن يكون نصاً" }).optional(),
  DOIFactor: z.string({ invalid_type_error: "DOI يجب أن يكون نصاً" }).optional(),
  financialDetails: financialDetailsSchema,
});

const journalEntryUpdateSchema = z.object({
  _id: objectId.optional(),
  journalTitle: z.string({ invalid_type_error: "عنوان المجلة يجب أن يكون نصاً" }).optional(),
  journalUrl: z.string({ invalid_type_error: "رابط المجلة يجب أن يكون نصاً" }).url("رابط المجلة غير صالح (يجب أن يبدأ بـ http:// أو https://)").optional().or(z.literal("")),
  isDrafted: z.boolean({ invalid_type_error: "قيمة 'مسودة' يجب أن تكون صحيحة أو خاطئة" }).optional(),
  wosClassification: wosClassificationSchema,
  scopusClassification: scopusClassificationSchema,
  journalRole: z.enum(["باحث اول", "باحث مراسل", "غير ذلك"], { errorMap: () => ({ message: "دور الباحث غير صالح (يجب أن يكون: باحث أول، باحث مراسل، غير ذلك)" }) }).optional(),
  impactFactor: z.number({ invalid_type_error: "معامل التأثير يجب أن يكون رقماً" }).min(0, "معامل التأثير لا يمكن أن يكون سالباً").max(10, "معامل التأثير لا يمكن أن يتجاوز 10").optional(),
  researchTitle: z.string({ invalid_type_error: "عنوان البحث يجب أن يكون نصاً" }).optional(),
  researchUrl: z.string({ invalid_type_error: "رابط البحث يجب أن يكون نصاً" }).url("رابط البحث غير صالح (يجب أن يبدأ بـ http:// أو https://)").optional().or(z.literal("")),
  researchAuthors: z.array(z.string({ invalid_type_error: "اسم المؤلف يجب أن يكون نصاً" })).optional(),
  publishDate: z.coerce.date({ invalid_type_error: "تاريخ النشر غير صالح" }).optional(),
  journalId: z.string({ invalid_type_error: "رقم المجلة يجب أن يكون نصاً" }).optional(),
  pageCountFrom: z.string({ invalid_type_error: "رقم الصفحة الابتدائية يجب أن يكون نصاً" }).optional(),
  pageCountTo: z.string({ invalid_type_error: "رقم الصفحة النهائية يجب أن يكون نصاً" }).optional(),
  DOIFactor: z.string({ invalid_type_error: "DOI يجب أن يكون نصاً" }).optional(),
  financialDetails: financialDetailsSchema,
  attachments: z.record(z.string()).optional(),
});

const createApplicationSchema = z.object({
  awardId: objectId,
  status: z.enum(["draft", "pending"], { errorMap: () => ({ message: "حالة الطلب غير صالحة (يجب أن تكون: draft أو pending)" }) }).optional().default("pending"),
  internationalResearchEvaluation: z
    .array(journalEntryCreateSchema, { invalid_type_error: "الأبحاث العلمية يجب أن تكون مصفوفة" })
    .max(3, "لا يمكن إضافة أكثر من 3 أبحاث علمية")
    .optional()
    .default([]),
});

const updateApplicationSchema = z.object({
  status: z.enum(["draft", "pending"], { errorMap: () => ({ message: "حالة الطلب غير صالحة (يجب أن تكون: draft أو pending)" }) }).optional(),
  internationalResearchEvaluation: z
    .array(journalEntryUpdateSchema, { invalid_type_error: "الأبحاث العلمية يجب أن تكون مصفوفة" })
    .max(3, "لا يمكن إضافة أكثر من 3 أبحاث علمية")
    .optional(),
});

const assignJudgersSchema = z.object({
  judgeIds: z.array(objectId, { errorMap: () => ({ message: "معرف المحكم غير صالح" }) }),
});

const updateJournalEntryStatusSchema = z.object({
  status: z.enum(["pending", "approved", "rejected"], { errorMap: () => ({ message: "حالة البحث غير صالحة (يجب أن تكون: pending، approved، rejected)" }) }),
  reason: z.string({ invalid_type_error: "السبب يجب أن يكون نصاً" }).optional(),
});

const updateApplicationStatusSchema = z.object({
  status: z.enum(["draft", "pending", "under_review", "evaluated", "rejected", "accepted"], { errorMap: () => ({ message: "حالة الطلب غير صالحة (يجب أن تكون: draft، pending، under_review، evaluated، rejected، accepted)" }) }),
  reason: z.string({ invalid_type_error: "السبب يجب أن يكون نصاً" }).optional(),
});

module.exports = {
  createApplicationSchema,
  updateApplicationSchema,
  assignJudgersSchema,
  updateJournalEntryStatusSchema,
  updateApplicationStatusSchema,
};
