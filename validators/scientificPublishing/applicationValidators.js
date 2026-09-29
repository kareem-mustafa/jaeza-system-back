const { z } = require("zod");

/* ================================================================== */
/* Constants                                                            */
/* ================================================================== */

const MAX_ENTRIES = 3;

const APPLICATION_STATUSES = [
  "draft",
  "pending",
  "under_review",
  "evaluated",
  "rejected",
  "accepted",
];
const APPLICANT_STATUSES = ["draft", "pending"];
const REVIEW_STATUSES = APPLICATION_STATUSES.filter((s) => s !== "draft");
const ENTRY_STATUSES = ["pending", "approved", "rejected"];

const CURRENCIES = ["USD", "EUR", "CHF", "GBP", "JPY", "EGP", "SAR"];
const PAYMENT_METHODS = ["نقدي", "تحويل من حساب", "فيزا"];
const QUARTILES = ["q1", "q2", "q3", "q4", "other"];
const JOURNAL_ROLES = ["باحث اول", "باحث مراسل", "غير ذلك"];

/* ================================================================== */
/* Building blocks                                                      */
/* ================================================================== */

const enumOf = (values, message) =>
  z.enum(values, {
    errorMap: () => ({ message: `${message} (يجب أن تكون: ${values.join("، ")})` }),
  });

const text = (label, max = 255) =>
  z
    .string({ invalid_type_error: `${label} يجب أن يكون نصاً` })
    .trim()
    .max(max, `${label} طويل جداً (الحد الأقصى ${max} حرفاً)`);

const bool = (label) =>
  z.boolean({ invalid_type_error: `${label} يجب أن تكون صحيحة أو خاطئة` });

const optionalUrl = (label) =>
  z
    .string({ invalid_type_error: `${label} يجب أن يكون نصاً` })
    .trim()
    .url(`${label} غير صالح (يجب أن يبدأ بـ http:// أو https://)`)
    .max(2048, `${label} طويل جداً`)
    .optional()
    .or(z.literal(""));

const objectId = z
  .string({ invalid_type_error: "المعرّف يجب أن يكون نصاً" })
  .trim()
  .min(1, "المعرّف مطلوب")
  .regex(/^[0-9a-fA-F]{24}$/, "المعرّف غير صالح (يجب أن يكون 24 حرفاً هكساديسيمال)");

const reasonSchema = text("السبب", 1000).optional();

const requireReasonWhenRejected = (data) =>
  data.status !== "rejected" || Boolean(data.reason);

const rejectionReasonError = {
  message: "سبب الرفض مطلوب",
  path: ["reason"],
};

/* ================================================================== */
/* Journal entry                                                        */
/* ================================================================== */

const paymentSchema = z
  .object({
    valueNumber: z
      .number({ invalid_type_error: "قيمة الدفع يجب أن تكون رقماً" })
      .min(0, "قيمة الدفع لا يمكن أن تكون سالبة")
      .optional(),
    valueWords: text("قيمة الدفع بالحروف").optional(),
    currency: enumOf(CURRENCIES, "العملة غير صالحة").optional(),
    date: z.coerce.date({ invalid_type_error: "تاريخ الدفع غير صالح" }).optional(),
    name: text("اسم المستلم").optional(),
    receiptNumber: text("رقم الإيصال", 100).optional(),
    method: enumOf(PAYMENT_METHODS, "طريقة الدفع غير صالحة").optional(),
  })
  .optional();

const financialDetailsSchema = z
  .object({
    isPaidByApplicant: bool("قيمة 'هل دفع المتقدم الرسوم'").optional(),
    payment: paymentSchema,
  })
  .optional();

const classificationSchema = (quartileField, label) =>
  z
    .object({
      active: bool("قيمة 'نشط'").optional(),
      [quartileField]: enumOf(QUARTILES, `تصنيف ${label} غير صالح`).optional(),
    })
    .optional();

const journalEntryCreateSchema = z.object({
  journalTitle: text("عنوان المجلة", 500).optional(),
  journalUrl: optionalUrl("رابط المجلة"),
  isDrafted: bool("قيمة 'مسودة'").optional(),
  wosClassification: classificationSchema("wosQuartile", "WOS"),
  scopusClassification: classificationSchema("scopusQuartile", "Scopus"),
  journalRole: enumOf(JOURNAL_ROLES, "دور الباحث غير صالح").optional(),
  impactFactor: z
    .number({ invalid_type_error: "معامل التأثير يجب أن يكون رقماً" })
    .min(0, "معامل التأثير لا يمكن أن يكون سالباً")
    .max(100, "معامل التأثير لا يمكن أن يتجاوز 100")
    .optional(),
  researchTitle: text("عنوان البحث", 500).optional(),
  researchUrl: optionalUrl("رابط البحث"),
  researchAuthors: z
    .array(text("اسم المؤلف", 200), {
      invalid_type_error: "المؤلفون يجب أن يكونوا مصفوفة",
    })
    .max(50, "عدد المؤلفين كبير جداً")
    .optional(),
  publishDate: z.coerce.date({ invalid_type_error: "تاريخ النشر غير صالح" }).optional(),
  journalId: text("رقم المجلة", 100).optional(),
  pageCountFrom: text("رقم الصفحة الابتدائية", 20).optional(),
  pageCountTo: text("رقم الصفحة النهائية", 20).optional(),
  DOIFactor: text("DOI", 255).optional(),
  financialDetails: financialDetailsSchema,
});

const journalEntryUpdateSchema = journalEntryCreateSchema.extend({
  _id: objectId.optional(),
  attachments: z.record(z.string()).optional(),
});

/* ================================================================== */
/* Application                                                          */
/* ================================================================== */

const entriesArray = (entrySchema) =>
  z
    .array(entrySchema, {
      invalid_type_error: "الأبحاث العلمية يجب أن تكون مصفوفة",
    })
    .max(MAX_ENTRIES, `لا يمكن إضافة أكثر من ${MAX_ENTRIES} أبحاث علمية`);

const createApplicationSchema = z.object({
  awardId: objectId,
  status: enumOf(APPLICANT_STATUSES, "حالة الطلب غير صالحة").optional().default("draft"),
  internationalResearchEvaluation: entriesArray(journalEntryCreateSchema)
    .optional()
    .default([]),
});

const updateApplicationSchema = z.object({
  status: enumOf(APPLICANT_STATUSES, "حالة الطلب غير صالحة").optional(),
  internationalResearchEvaluation: entriesArray(journalEntryUpdateSchema).optional(),
});

const assignJudgersSchema = z.object({
  judgeIds: z
    .array(objectId, {
      invalid_type_error: "قائمة المحكّمين يجب أن تكون مصفوفة",
      required_error: "قائمة المحكّمين مطلوبة",
    })
    .min(1, "لازم تحدد محكّم واحد على الأقل")
    .max(20, "عدد المحكّمين كبير جداً"),
});

const updateJournalEntryStatusSchema = z
  .object({
    status: enumOf(ENTRY_STATUSES, "حالة البحث غير صالحة"),
    reason: reasonSchema,
  })
  .refine(requireReasonWhenRejected, rejectionReasonError);

const updateApplicationStatusSchema = z
  .object({
    status: enumOf(REVIEW_STATUSES, "حالة الطلب غير صالحة"),
    reason: reasonSchema,
  })
  .refine(requireReasonWhenRejected, rejectionReasonError);

module.exports = {
  createApplicationSchema,
  updateApplicationSchema,
  assignJudgersSchema,
  updateJournalEntryStatusSchema,
  updateApplicationStatusSchema,
};