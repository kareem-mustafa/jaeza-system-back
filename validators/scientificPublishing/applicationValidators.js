const { z } = require("zod");
const {
  enumOf,
  textField,
  boolField,
  numberField,
  arrayField,
  objectIdField,
  QUARTILES,
  JOURNAL_ROLES,
  PAGE_RANGE_MESSAGE,
  isInvalidPageRange,
  validatePageRange,
  optionalUrl,
  optionalDate,
  reasonSchema,
  withRejectionReason,
  applicationStatusEnum,
  classificationSchema,
} = require("../zodMessages");
const { normalizeJournalRole } = require("../../utils/researchEnums");
const {
  STATUS,
  APPLICATION_STATUS_VALUES,
  CHANGEABLE_STATUSES,
  MAX_ENTRIES,
  MAX_JUDGES,
} = require("../../utils/applicationStatus");
const { ENTRY_STATUS_VALUES } = require("../../utils/effectiveStatus");
const { CURRENCIES, PAYMENT_METHODS, judgesCountMessage } = require("../../config/formRules");

/* جميع حالات الطلب (تُحفظ لأن ملفات أخرى قد تستوردها) */
const APPLICATION_STATUSES = APPLICATION_STATUS_VALUES;

/* الحالات التي يمكن للمتقدم إرسالها وقت الإنشاء: مسودة أو تقديم فقط */
const APPLICANT_STATUSES = [STATUS.DRAFT, STATUS.PENDING];

/*
 * الحالات التي يمكن للمتقدم إرسالها وقت التعديل:
 *  - draft / pending: حفظ مسودة أو تقديم.
 *  - grievance_editing: إرسال الحالة الحالية أثناء التعديل بعد الاعتراض (تُتجاهل في الكنترولر).
 *  - grievance: إشارة صريحة لإنهاء التعديل بعد الاعتراض (يعود إلى حالة "قيد تظلم").
 */
const APPLICANT_UPDATE_STATUSES = [
  STATUS.DRAFT,
  STATUS.PENDING,
  STATUS.GRIEVANCE_EDITING,
  STATUS.GRIEVANCE,
];

/* الحالات التي تستطيع الإدارة/المحكّم نقل الطلب إليها */
const REVIEW_STATUSES = CHANGEABLE_STATUSES;

const ENTRY_STATUSES = ENTRY_STATUS_VALUES;

/* بيانات الدفع. اختيارية هنا، ويحدث الإلزام في الـcontroller عند التقديم */
const paymentSchema = z
  .object({
    valueNumber: numberField("قيمة الدفع", undefined, {
      min: 0,
      minMsg: "يُرجى إدخال قيمة الدفع بقيمة غير سالبة.",
    }).optional(),
    valueWords: textField("قيمة الدفع بالحروف").optional(),
    currency: enumOf(CURRENCIES, "العملة", true).optional(),
    date: optionalDate("تاريخ الدفع"),
    name: textField("اسم المستلم").optional(),
    receiptNumber: textField("رقم الإيصال", 100).optional(),
    method: enumOf(PAYMENT_METHODS, "طريقة الدفع", true).optional(),
  })
  .optional();

/* التفاصيل المالية: الجهة التي دفعت الرسوم + بيانات الدفع */
const financialDetailsSchema = z
  .object({
    isPaidByApplicant: boolField("قيمة 'هل دفع المتقدم الرسوم'").optional(),
    payment: paymentSchema,
  })
  .optional();

/*
 * الـ base بدون refinements، لأن Zod 4 لا يسمح بـ .extend()
 * على schema عليها .refine/.superRefine.
 * جميع الحقول اختيارية حتى تقبل مسودة بيانات ناقصة.
 */
const journalEntryBaseSchema = z.object({
  journalTitle: textField("عنوان المجلة", 500).optional(),
  journalUrl: optionalUrl("رابط المجلة"),
  isDrafted: boolField("قيمة 'مسودة'").optional(),
  wosClassification: classificationSchema("wosQuartile", "WOS"),
  scopusClassification: classificationSchema("scopusQuartile", "Scopus"),
  journalRole: z
    .preprocess(normalizeJournalRole, enumOf(JOURNAL_ROLES, "دور الباحث"))
    .optional(),
  researchTitle: textField("عنوان البحث", 500).optional(),
  researchUrl: optionalUrl("رابط البحث"),
  researchAuthors: arrayField(
    "قائمة المؤلفين",
    undefined,
    objectIdField("معرّف المؤلف"),
    {
      max: 50,
      maxMsg: "يُرجى ألا يزيد عدد المؤلفين عن 50 مؤلفًا.",
    },
  )
    .refine((ids) => new Set(ids).size === ids.length, {
      error: "يُرجى عدم تكرار المؤلف نفسه في القائمة.",
    })
    .optional(),
  publishDate: optionalDate("تاريخ النشر"),
  journal_ISSN: textField("رقم المجلة", 100).optional(),
  pageCountFrom: textField("رقم الصفحة الابتدائية", 20).optional(),
  pageCountTo: textField("رقم الصفحة النهائية", 20).optional(),
  DOIFactor: textField("DOI", 255).optional(),
  impactFactor: numberField("معامل التأثير", undefined, {
    min: 0,
    minMsg: "يُرجى إدخال معامل التأثير بقيمة غير سالبة.",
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
        error: "يُرجى إرسال المرفقات ككائن (اسم المرفق: رابط المرفق).",
      })
      .optional(),
  })
  .superRefine(validatePageRange);

/* مصفوفة أبحاث بحد أقصى MAX_ENTRIES */
const entriesArray = (entrySchema) =>
  arrayField("قائمة الأبحاث العلمية", undefined, entrySchema, {
    max: MAX_ENTRIES,
    maxMsg: `يُرجى ألا يزيد عدد الأبحاث العلمية في الطلب عن ${MAX_ENTRIES}.`,
  });

/* إنشاء طلب: الجائزة مطلوبة، والحالة الافتراضية مسودة */
const createApplicationSchema = z.object({
  awardId: objectIdField("معرّف الجائزة"),
  status: applicationStatusEnum(APPLICANT_STATUSES).optional().default("draft"),
  internationalResearchEvaluation: entriesArray(journalEntryCreateSchema)
    .optional()
    .default([]),
});

/* تعديل طلب: الحالة والأبحاث، كلاهما اختياري */
const updateApplicationSchema = z.object({
  status: applicationStatusEnum(APPLICANT_UPDATE_STATUSES).optional(),
  internationalResearchEvaluation: entriesArray(
    journalEntryUpdateSchema,
  ).optional(),
});

/* تعيين محكّمين: يجب أن يكون المحكّم واحدًا بالضبط (النشر العلمي) من غير تكرار */
const assignJudgersSchema = z.object({
  judgeIds: arrayField(
    "قائمة المحكّمين",
    "قائمة المحكّمين مطلوبة",
    objectIdField("معرّف المحكّم"),
    {
      min: MAX_JUDGES,
      max: MAX_JUDGES,
      minMsg: judgesCountMessage(MAX_JUDGES),
      maxMsg: judgesCountMessage(MAX_JUDGES),
    },
  ).refine(
    (ids) =>
      new Set(ids.map((id) => String(id).toLowerCase())).size === ids.length,
    {
      error: "يُرجى عدم اختيار المحكّم نفسه أكثر من مرة.",
    },
  ),
});

/* تغيير حالة بحث: السبب إجباري إذا كانت الحالة مرفوضًا */
const updateJournalEntryStatusSchema = withRejectionReason(
  z.object({
    status: enumOf(ENTRY_STATUSES, "حالة البحث", true),
    reason: reasonSchema,
  }),
  "يُرجى إدخال سبب رفض البحث.",
);

/* تغيير حالة الطلب: أي حالة عدا المسودة */
const updateApplicationStatusSchema = z.object({
  status: applicationStatusEnum(REVIEW_STATUSES),
  reason: reasonSchema,
});

/* تقديم تظلم: سبب من 10 إلى 1000 حرف */
const submitGrievanceSchema = z.object({
  reason: textField("سبب التظلم", 1000).min(10, {
    error: "يُرجى إدخال سبب التظلم بما لا يقل عن 10 أحرف.",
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