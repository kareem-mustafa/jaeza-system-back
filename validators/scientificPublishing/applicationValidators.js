const { z } = require("zod");
const {
  enumOf,
  textField,
  boolField,
  numberField,
  arrayField,
  objectIdField,
} = require("../zodMessages");
const {
  STATUS,
  APPLICATION_STATUS_VALUES,
  CHANGEABLE_STATUSES,
  MAX_ENTRIES,
  MAX_JUDGES,
} = require("../../utils/applicationStatus");
const { ENTRY_STATUS_VALUES } = require("../../utils/effectiveStatus");

/* ================================================================== */
/* الثوابت                                                              */
/* ================================================================== */

/* كل حالات الطلب (محتفظ بيها لأن ملفات تانية ممكن تستوردها) */
const APPLICATION_STATUSES = APPLICATION_STATUS_VALUES;

/* الحالات اللي المتقدم يقدر يبعتها وقت الإنشاء: مسودة أو تقديم فقط */
const APPLICANT_STATUSES = [STATUS.DRAFT, STATUS.PENDING];

/*
 * الحالات اللي المتقدم يقدر يبعتها وقت التعديل:
 *  - draft / pending: حفظ مسودة أو تقديم.
 *  - grievance_editing: إرسال الحالة الحالية أثناء تعديله بعد الاعتراض (بتتجاهل في الكنترولر).
 *  - grievance: إشارة صريحة لإنهاء التعديل بعد الاعتراض (يرجع لحالة "قيد تظلم").
 */
const APPLICANT_UPDATE_STATUSES = [
  STATUS.DRAFT,
  STATUS.PENDING,
  STATUS.GRIEVANCE_EDITING,
  STATUS.GRIEVANCE,
];

/* الحالات اللي الإدارة/المحكّم يقدروا ينقلوا ليها الطلب */
const REVIEW_STATUSES = CHANGEABLE_STATUSES;

const ENTRY_STATUSES = ENTRY_STATUS_VALUES;

const CURRENCIES = ["USD", "EUR", "CHF", "GBP", "JPY", "EGP", "SAR"];
const PAYMENT_METHODS = ["نقدي", "تحويل من حساب", "فيزا"];
const QUARTILES = ["q1", "q2", "q3", "q4", "other"];
const JOURNAL_ROLES = ["باحث اول", "باحث مراسل", "غير ذلك"];

const DIGITS_ONLY = /^\d+$/;
const PAGE_RANGE_MESSAGE =
  "رقم الصفحة الابتدائية يجب أن يكون أصغر من أو يساوي رقم الصفحة النهائية";

/* ================================================================== */
/* دوال مساعدة                                                          */
/* ================================================================== */

/**
 * هل الصفحة الابتدائية أكبر من النهائية؟
 * المقارنة بتتم بس لو القيمتين أرقام صريحة،
 * ولو فيهم حروف (زي e1234 أو xii) بنتجاهل المقارنة.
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

/* فحص نطاق الصفحات كـ superRefine، والخطأ بيظهر على pageCountTo */
const validatePageRange = (data, ctx) => {
  if (isInvalidPageRange(data.pageCountFrom, data.pageCountTo)) {
    ctx.addIssue({
      code: "custom",
      message: PAGE_RANGE_MESSAGE,
      path: ["pageCountTo"],
    });
  }
};

/* هل النص رابط http/https صالح؟ */
const isHttpUrl = (value) => {
  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
};

/* ================================================================== */
/* حقول عامة قابلة لإعادة الاستخدام                                     */
/* ================================================================== */

/* رابط اختياري (يقبل نص فاضي أو رابط كامل) */
const optionalUrl = (label) =>
  z
    .string({ error: `${label} يجب أن يكون نصاً` })
    .trim()
    .max(2048, { error: `${label} طويل جداً (الحد الأقصى 2048 حرفاً)` })
    .refine((value) => value === "" || isHttpUrl(value), {
      error: `${label} غير صالح، يجب أن يكون رابطاً كاملاً يبدأ بـ http:// أو https://`,
    })
    .optional();

/* تاريخ اختياري (النص الفاضي بيتعامل كأنه مش مبعوت) */
const optionalDate = (label) =>
  z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.coerce
      .date({ error: `${label} غير صالح، الصيغة المطلوبة YYYY-MM-DD` })
      .optional(),
  );

/* سبب اختياري بحد أقصى 1000 حرف */
const reasonSchema = textField("السبب", 1000).optional();

/* لو الحالة "rejected" يبقى السبب إجباري */
const withRejectionReason = (schema, message) =>
  schema.refine(
    (data) => data.status !== "rejected" || Boolean(data.reason?.trim?.()),
    { message, path: ["reason"] },
  );

/* ================================================================== */
/* الأجزاء الفرعية من البحث (الدفع / التصنيفات)                         */
/* ================================================================== */

/* بيانات الدفع. اختيارية هنا، والإلزام بيحصل في الـ controller عند التقديم */
const paymentSchema = z
  .object({
    valueNumber: numberField("قيمة الدفع", undefined, {
      min: 0,
      minMsg: "قيمة الدفع لا يمكن أن تكون سالبة",
    }).optional(),
    valueWords: textField("قيمة الدفع بالحروف").optional(),
    currency: enumOf(CURRENCIES, "العملة", true).optional(),
    date: optionalDate("تاريخ الدفع"),
    name: textField("اسم المستلم").optional(),
    receiptNumber: textField("رقم الإيصال", 100).optional(),
    method: enumOf(PAYMENT_METHODS, "طريقة الدفع", true).optional(),
  })
  .optional();

/* التفاصيل المالية: مين دفع الرسوم + بيانات الدفع */
const financialDetailsSchema = z
  .object({
    isPaidByApplicant: boolField("قيمة 'هل دفع المتقدم الرسوم'").optional(),
    payment: paymentSchema,
  })
  .optional();

/* تصنيف WOS أو Scopus (مفعّل أو لا + الربع) */
const classificationSchema = (quartileField, label) =>
  z
    .object({
      active: boolField("قيمة 'نشط'").optional(),
      [quartileField]: enumOf(QUARTILES, `تصنيف ${label}`).optional(),
    })
    .optional();

/* ================================================================== */
/* البحث (Journal Entry)                                                */
/* ================================================================== */

/*
 * الـ base بدون refinements، لأن Zod 4 مبيسمحش بـ .extend()
 * على schema عليها .refine/.superRefine.
 * كل الحقول اختيارية عشان المسودة تقبل بيانات ناقصة.
 */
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
      error: "قائمة المؤلفين فيها تكرار — كل مؤلف يُكتب مرة واحدة",
    })
    .optional(),
  publishDate: optionalDate("تاريخ النشر"),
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

/* بحث عند إنشاء الطلب */
const journalEntryCreateSchema =
  journalEntryBaseSchema.superRefine(validatePageRange);

/* بحث عند تعديل الطلب: يقبل _id (بحث موجود) و attachments (مرفقات / "remove") */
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

/* ================================================================== */
/* أدوات بناء الـ schemas النهائية                                      */
/* ================================================================== */

/* enum لحالة الطلب من مجموعة قيم معيّنة */
const applicationStatusEnum = (values) => enumOf(values, "حالة الطلب", true);

/* مصفوفة أبحاث بحد أقصى MAX_ENTRIES */
const entriesArray = (entrySchema) =>
  arrayField("قائمة الأبحاث العلمية", undefined, entrySchema, {
    max: MAX_ENTRIES,
    maxMsg: `لا يمكن إضافة أكثر من ${MAX_ENTRIES} أبحاث علمية في الطلب الواحد`,
  });

/* ================================================================== */
/* الـ schemas النهائية (واحدة لكل endpoint)                            */
/* ================================================================== */

/* إنشاء طلب: الجائزة مطلوبة، والحالة الافتراضية مسودة */
const createApplicationSchema = z.object({
  awardId: objectIdField("معرّف الجائزة"),
  status: applicationStatusEnum(APPLICANT_STATUSES).optional().default("draft"),
  internationalResearchEvaluation: entriesArray(journalEntryCreateSchema)
    .optional()
    .default([]),
});

/* تعديل طلب: الحالة والأبحاث، الاتنين اختياريين */
const updateApplicationSchema = z.object({
  status: applicationStatusEnum(APPLICANT_UPDATE_STATUSES).optional(),
  internationalResearchEvaluation: entriesArray(
    journalEntryUpdateSchema,
  ).optional(),
});

/* تعيين محكّمين: قائمة (ممكن فاضية) من غير تكرار */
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

/* تغيير حالة بحث: السبب إجباري لو الحالة مرفوض */
const updateJournalEntryStatusSchema = withRejectionReason(
  z.object({
    status: enumOf(ENTRY_STATUSES, "حالة البحث", true),
    reason: reasonSchema,
  }),
  "سبب رفض البحث مطلوب",
);

/* تغيير حالة الطلب: أي حالة ماعدا المسودة */
const updateApplicationStatusSchema = z.object({
  status: applicationStatusEnum(REVIEW_STATUSES),
  reason: reasonSchema,
});

/* تقديم تظلم: سبب من 10 لـ 1000 حرف */
const submitGrievanceSchema = z.object({
  reason: textField("سبب التظلم", 1000).min(10, {
    error: "سبب التظلم مطلوب ويجب ألا يقل عن 10 أحرف",
  }),
});

module.exports = {
  createApplicationSchema,
  updateApplicationSchema,
  assignJudgersSchema,
  updateJournalEntryStatusSchema,
  updateApplicationStatusSchema,
  submitGrievanceSchema,
  APPLICATION_STATUSES,
  APPLICANT_STATUSES,
  APPLICANT_UPDATE_STATUSES,
  ENTRY_STATUSES,
  MAX_ENTRIES,
  MAX_JUDGES,
  isInvalidPageRange,
  PAGE_RANGE_MESSAGE,
};