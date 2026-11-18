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
  applicationStatusEnum,
  classificationSchema,
} = require("../zodMessages");
const {
  STATUS,
  SUPERIORITY_CHANGEABLE_STATUSES,
  MAX_GENERAL_RESEARCH_ENTRIES,
  JUDGES_COUNT,
} = require("../../utils/applicationStatus");
const {
  normalizeResearcherRole,
  normalizeJournalRole,
  normalizeQuartile,
  normalizeIsSpecialized,
} = require("../../utils/researchEnums");

const APPLICANT_STATUSES = [STATUS.DRAFT, STATUS.PENDING];
const REVIEW_STATUSES = SUPERIORITY_CHANGEABLE_STATUSES;

const COUNCIL_RATING_BANDS = ["7", "5-6", "3-4", "1-2"];
const HUMAN_QUARTILES = ["q1", "q2", "q3", "q4"];
const RESEARCHER_ROLES = ["وحيد", "مراسل", "مشارك"];

const humanCouncilEntrySchema = z.object({
  journalTitle: textField("عنوان المجلة", 500),
  journalUrl: optionalUrl("رابط المجلة").optional(),
  researchTitle: textField("عنوان البحث", 500),
  researchUrl: optionalUrl("رابط البحث").optional(),
  researchAuthors: arrayField(
    "قائمة المؤلفين",
    undefined,
    objectIdField("معرّف المؤلف"),
    { max: 50, maxMsg: "يُرجى ألا يزيد عدد المؤلفين عن 50 مؤلفًا." },
  )
    .refine((ids) => new Set(ids || []).size === (ids || []).length, {
      error: "يُرجى عدم تكرار المؤلف نفسه في القائمة.",
    })
    .optional(),
  publishDate: z.date({ required_error: "يُرجى إدخال تاريخ النشر." }),
  journal_ISSN: textField("رقم المجلة", 100).optional(),
  pageCountFrom: textField("رقم الصفحة الابتدائية", 20).optional(),
  pageCountTo: textField("رقم الصفحة النهائية", 20).optional(),
  DOIFactor: textField("DOI", 255).optional(),
  impactFactor: numberField("معامل التأثير", undefined, {
    min: 0,
    minMsg: "يُرجى إدخال معامل التأثير بقيمة غير سالبة.",
  }).optional(),
  isSpecialized: z.preprocess(normalizeIsSpecialized, boolField("متخصصة")),
  councilRatingBand: enumOf(COUNCIL_RATING_BANDS, "تقييم المجلس الأعلى"),
  researcherRole: z
    .preprocess(normalizeResearcherRole, enumOf(RESEARCHER_ROLES, "دور الباحث"))
    .optional(),
});

const humanInternationalEntrySchema = z.object({
  journalTitle: textField("عنوان المجلة", 500),
  journalUrl: optionalUrl("رابط المجلة").optional(),
  researchTitle: textField("عنوان البحث", 500),
  researchUrl: optionalUrl("رابط البحث").optional(),
  researchAuthors: arrayField(
    "قائمة المؤلفين",
    undefined,
    objectIdField("معرّف المؤلف"),
    { max: 50, maxMsg: "يُرجى ألا يزيد عدد المؤلفين عن 50 مؤلفًا." },
  )
    .refine((ids) => new Set(ids || []).size === (ids || []).length, {
      error: "يُرجى عدم تكرار المؤلف نفسه في القائمة.",
    })
    .optional(),
  publishDate: z.date({ required_error: "يُرجى إدخال تاريخ النشر." }),
  journal_ISSN: textField("رقم المجلة", 100).optional(),
  pageCountFrom: textField("رقم الصفحة الابتدائية", 20).optional(),
  pageCountTo: textField("رقم الصفحة النهائية", 20).optional(),
  DOIFactor: textField("DOI", 255).optional(),
  impactFactor: numberField("معامل التأثير", undefined, {
    min: 0,
    minMsg: "يُرجى إدخال معامل التأثير بقيمة غير سالبة.",
  }).optional(),
  isSpecialized: z.preprocess(normalizeIsSpecialized, boolField("متخصصة")),
  quartile: z.preprocess(normalizeQuartile, enumOf(HUMAN_QUARTILES, "الربع")),
  researcherRole: z.preprocess(
    normalizeResearcherRole,
    enumOf(RESEARCHER_ROLES, "دور الباحث"),
  ),
});

/*
 * الـ base بدون refinements على الكائن، لأن Zod 4 لا يسمح بـ .extend()
 * على schema عليها .refine/.superRefine. جميع الحقول اختيارية (مسودة).
 */
const researchEntryBaseSchema = z.object({
  journalTitle: textField("عنوان المجلة", 500).optional(),
  journalUrl: optionalUrl("رابط المجلة"),
  wosClassification: classificationSchema("wosQuartile", "WOS"),
  journalRole: z
    .preprocess(normalizeJournalRole, enumOf(JOURNAL_ROLES, "دور الباحث"))
    .optional(),
  researchTitle: textField("عنوان البحث", 500).optional(),
  researchUrl: optionalUrl("رابط البحث"),
  researchAuthors: arrayField(
    "قائمة المؤلفين",
    undefined,
    objectIdField("معرّف المؤلف"),
    { max: 50, maxMsg: "يُرجى ألا يزيد عدد المؤلفين عن 50 مؤلفًا." },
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
  quartile: z.preprocess(normalizeQuartile, enumOf(HUMAN_QUARTILES, "الربع")).optional(),
  researcherRole: z
    .preprocess(normalizeResearcherRole, enumOf(RESEARCHER_ROLES, "دور الباحث"))
    .optional(),
  councilRatingBand: enumOf(COUNCIL_RATING_BANDS, "تقييم المجلس الأعلى").optional(),
  isSpecialized: z
    .preprocess(normalizeIsSpecialized, boolField("متخصصة"))
    .optional(),
});

const researchEntryCreateSchema =
  researchEntryBaseSchema.superRefine(validatePageRange);

const researchEntryUpdateSchema = researchEntryBaseSchema
  .extend({
    _id: objectIdField("معرّف البحث").optional(),
    attachments: z
      .record(z.string(), z.string(), {
        error: "يُرجى إرسال المرفقات ككائن (اسم المرفق: رابط المرفق).",
      })
      .optional(),
  })
  .superRefine(validatePageRange);

/* مصفوفة أبحاث بحد أقصى MAX_GENERAL_RESEARCH_ENTRIES */
const entriesArray = (entrySchema) =>
  arrayField("قائمة الأبحاث العلمية", undefined, entrySchema, {
    max: MAX_GENERAL_RESEARCH_ENTRIES,
    maxMsg: `يُرجى ألا يزيد عدد الأبحاث العلمية في الطلب عن ${MAX_GENERAL_RESEARCH_ENTRIES}.`,
  });

const internationalPublishingSchema = z
  .object({
    hIndex: numberField("معامل h-index", undefined, {
      min: 0,
      minMsg: "يُرجى إدخال h-index بقيمة غير سالبة.",
    }).optional(),
    citations: numberField("عدد الاقتباسات", undefined, {
      min: 0,
      minMsg: "يُرجى إدخال عدد الاقتباسات بقيمة غير سالبة.",
    }).optional(),
  })
  .optional();

/* عنصر نشاط: active + count (الملفات تُبنى في الكنترولر من الـmultipart) */
const itemFlag = () =>
  z
    .object({
      _id: objectIdField("معرّف العنصر").optional(),
      active: boolField("قيمة 'نشط'").optional(),
      count: numberField("العدد", undefined, {
        min: 0,
        minMsg: "يُرجى إدخال العدد بقيمة غير سالبة.",
      }).optional(),
      // يرسلهما الكنترولر من الملفات المرفوعة؛ نسمح بمرورهما (والقيمة الفارغة تمسح المحفوظ).
      pdf: textField("ملف الإثبات", 500).optional(),
      image: textField("صورة الإثبات", 500).optional(),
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
  // المنصب الإداري: يجب حفظه هنا وإلا يحذفه Zod وترفض الواجهة الخلفية جميع «المناصب الإدارية»
  administrativePosition: textField("المنصب الإداري", 255).optional(),
  count: numberField("العدد", undefined, {
    min: 0,
    minMsg: "يُرجى إدخال العدد بقيمة غير سالبة.",
  }).optional(),
  pdf: textField("ملف النشاط", 500).optional(),
});

const legacyAdministrativePositionSchema = z.object({
  _id: objectIdField("معرّف العنصر").optional(),
  title: arrayField(
    "المنصب",
    undefined,
    textField("عنوان المنصب", 255),
  ).optional(),
  pdf: textField("ملف المنصب", 500).optional(),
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
      legacyAdministrativePositionSchema,
      { max: 100 },
    ).optional(),
  })
  .optional();

const createHumanApplicationSchema = z.object({
  awardId: objectIdField("معرّف الجائزة"),
  status: applicationStatusEnum(APPLICANT_STATUSES).optional().default("draft"),
  internationalPublishing: internationalPublishingSchema,
  scientificActivity: scientificActivitySchema,
  internationalResearchEvaluation: entriesArray(
    researchEntryCreateSchema,
  )
    .optional()
    .default([]),
  councilApprovedResearch: entriesArray(
    researchEntryCreateSchema,
  )
    .optional()
    .default([]),
});

const updateHumanApplicationSchema = z.object({
  status: applicationStatusEnum(APPLICANT_STATUSES).optional(),
  preciseSpecialization: z.string().optional(),
  scientificActivity: scientificActivitySchema,
  internationalResearchEvaluation: entriesArray(
    researchEntryUpdateSchema,
  ).optional(),
  councilApprovedResearch: entriesArray(
    researchEntryUpdateSchema,
  ).optional(),
});

/* من محكّم واحد إلى JUDGES_COUNT محكّمين */
const assignHumanJudgersSchema = z.object({
  judgeIds: arrayField(
    "قائمة المحكّمين",
    "قائمة المحكّمين مطلوبة",
    objectIdField("معرّف المحكّم"),
    {
      min: 1,
      max: JUDGES_COUNT,
      minMsg: "يُرجى تعيين محكّم واحد على الأقل.",
      maxMsg: `يُرجى ألا يزيد عدد المحكّمين عن ${JUDGES_COUNT}.`,
    },
  ).refine(
    (ids) =>
      new Set(ids.map((id) => String(id).toLowerCase())).size === ids.length,
    {
      error: "يُرجى عدم اختيار المحكّم نفسه أكثر من مرة.",
    },
  ),
  /* سبب الاستبدال/الإزالة — مطلوب فقط إذا كان هناك محكّم تمت إزالته فعلًا (يُتحقق منه في الكنترولر) */
  reason: textField("سبب استبدال المحكّم", 500).optional(),
});

const updateHumanApplicationStatusSchema = z.object({
  status: applicationStatusEnum(REVIEW_STATUSES),
  reason: reasonSchema,
});

module.exports = {
  createHumanApplicationSchema,
  updateHumanApplicationSchema,
  assignHumanJudgersSchema,
  updateHumanApplicationStatusSchema,
  APPLICANT_STATUSES,
  REVIEW_STATUSES,
  QUARTILES,
  JOURNAL_ROLES,
  isInvalidPageRange,
  PAGE_RANGE_MESSAGE,
  humanCouncilEntrySchema,
  humanInternationalEntrySchema,
};