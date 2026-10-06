const { z } = require("zod");
const {
  enumOf,
  textField,
  boolField,
  numberField,
  arrayField,
  objectIdField,
} = require("../zodMessages");

const MAX_ENTRIES = 3;
const MAX_JUDGES = 20;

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

const DIGITS_ONLY = /^\d+$/;
const PAGE_RANGE_MESSAGE =
  "رقم الصفحة الابتدائية يجب أن يكون أصغر من أو يساوي رقم الصفحة النهائية";

/**
 * يرجّع true لو الصفحة الابتدائية أكبر من النهائية.
 * المقارنة بتتم بس لما القيمتين أرقام صريحة (digits فقط)،
 * أما لو أي واحدة فيها حروف (زي e1234 أو xii) بنتجاهل المقارنة.
 */
const isInvalidPageRange = (from, to) => {
  const fromValue = String(from ?? "").trim();
  const toValue = String(to ?? "").trim();
  return (
    DIGITS_ONLY.test(fromValue) &&
    DIGITS_ONLY.test(toValue) &&
    Number(fromValue) > Number(toValue)
  );
};

const validatePageRange = (data, ctx) => {
  if (isInvalidPageRange(data.pageCountFrom, data.pageCountTo)) {
    ctx.addIssue({
      code: "custom",
      message: PAGE_RANGE_MESSAGE,
      path: ["pageCountTo"],
    });
  }
};

const isHttpUrl = (value) => {
  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
};

const optionalUrl = (label) =>
  z
    .string({ error: `${label} يجب أن يكون نصاً` })
    .trim()
    .max(2048, { error: `${label} طويل جداً (الحد الأقصى 2048 حرفاً)` })
    .refine((value) => value === "" || isHttpUrl(value), {
      error: `${label} غير صالح، يجب أن يكون رابطاً كاملاً يبدأ بـ http:// أو https://`,
    })
    .optional();

const reasonSchema = textField("السبب", 1000).optional();

const withRejectionReason = (schema, message) =>
  schema.refine(
    (data) =>
      data.status !== "rejected" ||
      Boolean(data.reason?.trim?.() || data.reason),
    {
      message,
      path: ["reason"],
    },
  );

const paymentSchema = z
  .object({
    valueNumber: numberField("قيمة الدفع", undefined, {
      min: 0,
      minMsg: "قيمة الدفع لا يمكن أن تكون سالبة",
    }).optional(),
    valueWords: textField("قيمة الدفع بالحروف").optional(),
    currency: enumOf(CURRENCIES, "العملة", true).optional(),
    date: z.coerce
      .date({ error: "تاريخ الدفع غير صالح، الصيغة المطلوبة YYYY-MM-DD" })
      .optional(),
    name: textField("اسم المستلم").optional(),
    receiptNumber: textField("رقم الإيصال", 100).optional(),
    method: enumOf(PAYMENT_METHODS, "طريقة الدفع", true).optional(),
  })
  .optional();

const financialDetailsSchema = z
  .object({
    isPaidByApplicant: boolField("قيمة 'هل دفع المتقدم الرسوم'").optional(),
    payment: paymentSchema,
  })
  .optional();

const classificationSchema = (quartileField, label) =>
  z
    .object({
      active: boolField("قيمة 'نشط'").optional(),
      [quartileField]: enumOf(QUARTILES, `تصنيف ${label}`).optional(),
    })
    .optional();

// الـ base object بدون refinements، عشان Zod 4 مبيسمحش بـ .extend()
// على schema عليها .refine/.superRefine
const journalEntryBaseSchema = z.object({
  journalTitle: textField("عنوان المجلة", 500).optional(),
  journalUrl: optionalUrl("رابط المجلة"),
  isDrafted: boolField("قيمة 'مسودة'").optional(),
  wosClassification: classificationSchema("wosQuartile", "WOS"),
  scopusClassification: classificationSchema("scopusQuartile", "Scopus"),
  journalRole: enumOf(JOURNAL_ROLES, "دور الباحث").optional(),
  researchTitle: textField("عنوان البحث", 500).optional(),
  researchUrl: optionalUrl("رابط البحث"),
  researchAuthors: arrayField(
    "قائمة المؤلفين",
    undefined,
    objectIdField("معرّف المؤلف"),
    {
      max: 50,
      maxMsg: "عدد المؤلفين كبير جداً (الحد الأقصى 50 مؤلفاً)",
    },
  )
    .refine((ids) => new Set(ids).size === ids.length, {
      error: "قائمة المؤلفين فيها تكرار — كل مؤلف يتكتب مرة واحدة",
    })
    .optional(),
  publishDate: z.coerce
    .date({ error: "تاريخ النشر غير صالح، الصيغة المطلوبة YYYY-MM-DD" })
    .optional(),
  journal_ISSN: textField("رقم المجلة", 100).optional(),
  pageCountFrom: textField("رقم الصفحة الابتدائية", 20).optional(),
  pageCountTo: textField("رقم الصفحة النهائية", 20).optional(),
  DOIFactor: textField("DOI", 255).optional(),
  impactFactor: numberField("معامل التأثير", undefined, {
    min: 0,
    minMsg: "معامل التأثير لا يمكن أن يكون سالباً",
  }).optional(),
  financialDetails: financialDetailsSchema,
});

const journalEntryCreateSchema =
  journalEntryBaseSchema.superRefine(validatePageRange);

const journalEntryUpdateSchema = journalEntryBaseSchema
  .extend({
    _id: objectIdField("معرّف البحث").optional(),
    attachments: z
      .record(z.string(), z.string(), {
        error: "المرفقات يجب أن تكون كائناً (اسم المرفق: رابط المرفق)",
      })
      .optional(),
  })
  .superRefine(validatePageRange);

const applicationStatusEnum = (values) => enumOf(values, "حالة الطلب", true);

const entriesArray = (entrySchema) =>
  arrayField("قائمة الأبحاث العلمية", undefined, entrySchema, {
    max: MAX_ENTRIES,
    maxMsg: `لا يمكن إضافة أكثر من ${MAX_ENTRIES} أبحاث علمية في الطلب الواحد`,
  });

const createApplicationSchema = z.object({
  awardId: objectIdField("معرّف الجائزة"),
  status: applicationStatusEnum(APPLICANT_STATUSES).optional().default("draft"),
  internationalResearchEvaluation: entriesArray(journalEntryCreateSchema)
    .optional()
    .default([]),
});

const updateApplicationSchema = z.object({
  status: applicationStatusEnum(APPLICANT_STATUSES).optional(),
  internationalResearchEvaluation: entriesArray(
    journalEntryUpdateSchema,
  ).optional(),
});

const assignJudgersSchema = z.object({
  judgeIds: arrayField(
    "قائمة المحكّمين",
    "قائمة المحكّمين مطلوبة",
    objectIdField("معرّف المحكّم"),
    {
      min: 0,
      max: MAX_JUDGES,
      maxMsg: `لا يمكن تعيين أكثر من ${MAX_JUDGES} محكّماً في المرة الواحدة`,
    },
  ).refine(
    (ids) =>
      new Set(ids.map((id) => String(id).toLowerCase())).size === ids.length,
    {
      error:
        "قائمة المحكّمين تحتوي على معرّفات مكررة، تأكد من عدم اختيار نفس المحكّم أكثر من مرة",
    },
  ),
});

const updateJournalEntryStatusSchema = withRejectionReason(
  z.object({
    status: enumOf(ENTRY_STATUSES, "حالة البحث", true),
    reason: reasonSchema,
  }),
  "سبب رفض البحث مطلوب",
);

const updateApplicationStatusSchema = withRejectionReason(
  z.object({
    status: applicationStatusEnum(REVIEW_STATUSES),
    reason: reasonSchema,
  }),
  "سبب رفض الطلب مطلوب",
);

module.exports = {
  createApplicationSchema,
  updateApplicationSchema,
  assignJudgersSchema,
  updateJournalEntryStatusSchema,
  updateApplicationStatusSchema,
  APPLICATION_STATUSES,
  APPLICANT_STATUSES,
  ENTRY_STATUSES,
  MAX_ENTRIES,
  MAX_JUDGES,
  isInvalidPageRange,
  PAGE_RANGE_MESSAGE,
};