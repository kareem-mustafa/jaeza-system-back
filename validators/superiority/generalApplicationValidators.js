// Validators طلب القطاع العام (جائزة التفوق - العلوم). نفس أسلوب النشر العلمي، بدون بيانات مالية.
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
  MAX_GENERAL_RESEARCH_ENTRIES,
  MAX_GENERAL_JUDGES,
} = require("../../utils/applicationStatus");
const { ENTRY_STATUS_VALUES } = require("../../utils/effectiveStatus");

/* ================================================================== */
/* الثوابت                                                              */
/* ================================================================== */

const APPLICANT_STATUSES = [STATUS.DRAFT, STATUS.PENDING];
const REVIEW_STATUSES = CHANGEABLE_STATUSES;

const QUARTILES = ["q1", "q2", "q3", "q4", "other"];
const JOURNAL_ROLES = ["باحث اول", "باحث مراسل", "غير ذلك"];

const DIGITS_ONLY = /^\d+$/;
const PAGE_RANGE_MESSAGE =
  "رقم الصفحة الابتدائية يجب أن يكون أصغر من أو يساوي رقم الصفحة النهائية";

/* ================================================================== */
/* دوال مساعدة                                                          */
/* ================================================================== */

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

const optionalDate = (label) =>
  z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.coerce
      .date({ error: `${label} غير صالح، الصيغة المطلوبة YYYY-MM-DD` })
      .optional(),
  );

const reasonSchema = textField("السبب", 1000).optional();

const withRejectionReason = (schema, message) =>
  schema.refine(
    (data) => data.status !== "rejected" || Boolean(data.reason?.trim?.()),
    { message, path: ["reason"] },
  );

const applicationStatusEnum = (values) => enumOf(values, "حالة الطلب", true);

/* ================================================================== */
/* عنصر البحث (أبحاث النشر الدولي) - بدون مالية                         */
/* ================================================================== */

const classificationSchema = (quartileField, label) =>
  z
    .object({
      active: boolField("قيمة 'نشط'").optional(),
      [quartileField]: enumOf(QUARTILES, `تصنيف ${label}`).optional(),
    })
    .optional();

/*
 * الـ base بدون refinements على الكائن، لأن Zod 4 مبيسمحش بـ .extend()
 * على schema عليها .refine/.superRefine. كل الحقول اختيارية (مسودة).
 */
const researchEntryBaseSchema = z.object({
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
    { max: 50, maxMsg: "عدد المؤلفين كبير جداً (الحد الأقصى 50 مؤلفاً)" },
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
});

const researchEntryCreateSchema =
  researchEntryBaseSchema.superRefine(validatePageRange);

const researchEntryUpdateSchema = researchEntryBaseSchema
  .extend({
    _id: objectIdField("معرّف البحث").optional(),
    attachments: z
      .record(z.string(), z.string(), {
        error: "المرفقات يجب أن تكون كائناً (اسم المرفق: رابط المرفق)",
      })
      .optional(),
  })
  .superRefine(validatePageRange);

/* مصفوفة أبحاث بحد أقصى MAX_GENERAL_RESEARCH_ENTRIES */
const entriesArray = (entrySchema) =>
  arrayField("قائمة الأبحاث العلمية", undefined, entrySchema, {
    max: MAX_GENERAL_RESEARCH_ENTRIES,
    maxMsg: `لا يمكن إضافة أكثر من ${MAX_GENERAL_RESEARCH_ENTRIES} أبحاث علمية في الطلب الواحد`,
  });

/* ================================================================== */
/* النشر الدولي + النشاط العلمي                                         */
/* ================================================================== */

const internationalPublishingSchema = z
  .object({
    hIndex: numberField("معامل h-index", undefined, {
      min: 0,
      minMsg: "h-index لا يمكن أن يكون سالباً",
    }).optional(),
    citations: numberField("عدد الاقتباسات", undefined, {
      min: 0,
      minMsg: "عدد الاقتباسات لا يمكن أن يكون سالباً",
    }).optional(),
  })
  .optional();

/* عنصر نشاط: active + count (الملفات بتتبني في الكنترولر من الـmultipart) */
const itemFlag = () =>
  z
    .object({
      _id: objectIdField("معرّف العنصر").optional(),
      active: boolField("قيمة 'نشط'").optional(),
      count: numberField("العدد", undefined, {
        min: 0,
        minMsg: "العدد لا يمكن أن يكون سالباً",
      }).optional(),
    })
    .optional();

const scopeSchema = (children) =>
  z.object({ active: boolField("قيمة 'نشط'").optional(), ...children }).optional();

const awardsGrantsPatentsSchema = z
  .object({
    isGlobal: scopeSchema({
      award: itemFlag(),
      grants: itemFlag(),
      patents: itemFlag(),
    }),
    isRegional: scopeSchema({ award: itemFlag(), grants: itemFlag() }),
    isLocal: scopeSchema({ award: itemFlag() }),
  })
  .optional();

const scientificBodyMembershipSchema = z
  .object({
    isInternational: itemFlag(),
    isSpecial: itemFlag(),
    isLocal: itemFlag(),
  })
  .optional();

const conferenceParticipationSchema = z
  .object({
    isInternationalConference: itemFlag(),
    isLocalConference: itemFlag(),
    isParticipatingConference: itemFlag(),
    isInternationalArtsExhibition: itemFlag(),
    isLocalArtsExhibition: itemFlag(),
  })
  .optional();

const thesisSupervisionSchema = z
  .object({ isSupervised: itemFlag() })
  .optional();

const reviewActivitiesSchema = z
  .object({
    isInternational: itemFlag(),
    isThesis: itemFlag(),
    isBook: itemFlag(),
  })
  .optional();

const fundedResearchSchema = z
  .object({
    isMain: itemFlag(),
    isParticipant: itemFlag(),
    isCenterOrLab: itemFlag(),
    isUni: itemFlag(),
  })
  .optional();

const publicationEntrySchema = z.object({
  _id: objectIdField("معرّف العنصر").optional(),
  scope: enumOf(
    ["international", "local", "chapter", "review"],
    "نوع النشر",
  ).optional(),
  link: optionalUrl("الرابط"),
  publishingHousesName: textField("اسم دار النشر", 255).optional(),
  publisherName: textField("اسم الناشر", 255).optional(),
  publishYear: numberField("سنة النشر", undefined, {
    min: 1900,
    max: 2100,
  }).optional(),
});

const communityActivityEntrySchema = z.object({
  _id: objectIdField("معرّف العنصر").optional(),
  title: arrayField("نوع النشاط", undefined, textField("عنوان النشاط", 255)).optional(),
  count: numberField("العدد", undefined, { min: 0 }).optional(),
});

const administrativePositionSchema = z.object({
  _id: objectIdField("معرّف العنصر").optional(),
  title: arrayField(
    "المنصب",
    undefined,
    textField("عنوان المنصب", 255),
  ).optional(),
});

const scientificActivitySchema = z
  .object({
    awardsGrantsPatents: awardsGrantsPatentsSchema,
    scientificBodyMembership: scientificBodyMembershipSchema,
    conferenceParticipation: conferenceParticipationSchema,
    thesisSupervision: thesisSupervisionSchema,
    publishedWorks: arrayField(
      "المؤلفات العلمية",
      undefined,
      publicationEntrySchema,
      { max: 100 },
    ).optional(),
    reviewActivities: reviewActivitiesSchema,
    fundedResearch: fundedResearchSchema,
    communityActivities: arrayField(
      "الأنشطة المجتمعية",
      undefined,
      communityActivityEntrySchema,
      { max: 100 },
    ).optional(),
    administrativePositions: arrayField(
      "المناصب الإدارية",
      undefined,
      administrativePositionSchema,
      { max: 100 },
    ).optional(),
  })
  .optional();

/* ================================================================== */
/* الـ schemas النهائية                                                 */
/* ================================================================== */

const createGeneralApplicationSchema = z.object({
  awardId: objectIdField("معرّف الجائزة"),
  status: applicationStatusEnum(APPLICANT_STATUSES).optional().default("draft"),
  internationalPublishing: internationalPublishingSchema,
  scientificActivity: scientificActivitySchema,
  internationalResearchEvaluation: entriesArray(
    researchEntryCreateSchema,
  )
    .optional()
    .default([]),
});

const updateGeneralApplicationSchema = z.object({
  status: applicationStatusEnum(APPLICANT_STATUSES).optional(),
  internationalPublishing: internationalPublishingSchema,
  scientificActivity: scientificActivitySchema,
  internationalResearchEvaluation: entriesArray(
    researchEntryUpdateSchema,
  ).optional(),
});

const assignGeneralJudgersSchema = z.object({
  judgeIds: arrayField(
    "قائمة المحكّمين",
    "قائمة المحكّمين مطلوبة",
    objectIdField("معرّف المحكّم"),
    {
      min: 0,
      max: MAX_GENERAL_JUDGES,
      maxMsg: `لا يمكن تعيين أكثر من ${MAX_GENERAL_JUDGES} محكّمين في المرة الواحدة`,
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

const updateResearchEntryStatusSchema = withRejectionReason(
  z.object({
    status: enumOf(ENTRY_STATUS_VALUES, "حالة البحث", true),
    reason: reasonSchema,
  }),
  "سبب رفض البحث مطلوب",
);

const updateGeneralApplicationStatusSchema = z.object({
  status: applicationStatusEnum(REVIEW_STATUSES),
  reason: reasonSchema,
});

const submitGeneralGrievanceSchema = z.object({
  reason: textField("سبب التظلم", 1000).min(10, {
    error: "سبب التظلم مطلوب ويجب ألا يقل عن 10 أحرف",
  }),
});

module.exports = {
  createGeneralApplicationSchema,
  updateGeneralApplicationSchema,
  assignGeneralJudgersSchema,
  updateResearchEntryStatusSchema,
  updateGeneralApplicationStatusSchema,
  submitGeneralGrievanceSchema,
  APPLICANT_STATUSES,
  REVIEW_STATUSES,
  QUARTILES,
  JOURNAL_ROLES,
  isInvalidPageRange,
  PAGE_RANGE_MESSAGE,
};
