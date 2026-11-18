// مخططات Zod المشتركة لطلبات جائزتي التشجيعية والتقديرية (العلوم الإنسانية).
// الاختلاف الوحيد بين الجائزتين هو الحد الأقصى لعدد الأبحاث، ويُمرَّر عند البناء.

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
  optionalUrl,
  optionalDate,
  reasonSchema,
  applicationStatusEnum,
  isInvalidPageRange,
  PAGE_RANGE_MESSAGE,
  validatePageRange,
} = require("../zodMessages");
const {
  STATUS,
  ENCOURAGING_CHANGEABLE_STATUSES,
  JUDGES_COUNT,
} = require("../../utils/applicationStatus");
const {
  ADMINISTRATIVE_POSITIONS,
} = require("../../utils/communityActivities");
const {
  normalizeResearcherRole,
  normalizeQuartile,
  normalizeIsSpecialized,
} = require("../../utils/researchEnums");

const APPLICANT_STATUSES = [STATUS.DRAFT, STATUS.PENDING];
const REVIEW_STATUSES = ENCOURAGING_CHANGEABLE_STATUSES;

const COUNCIL_RATING_BANDS = ["7", "5-6", "3-4", "1-2"];
const RESEARCHER_ROLES = ["وحيد", "مراسل", "مشارك"];

const buildApplicationValidators = ({ maxEntries = 5 } = {}) => {
  const attachmentsSchema = z
    .record(z.string(), z.string(), {
      error: "يُرجى إرسال المرفقات ككائن (اسم المرفق: رابط المرفق).",
    })
    .optional();

  const researchBase = {
    journalTitle: textField("عنوان المجلة", 500).optional(),
    journalUrl: optionalUrl("رابط المجلة"),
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
    isSpecialized: z
      .preprocess(normalizeIsSpecialized, boolField("متخصصة"))
      .optional(),
    isScopusIndexed: boolField("مفهرسة Scopus").optional(),
  };

  const councilEntryBase = z.object({
    ...researchBase,
    councilRatingBand: enumOf(COUNCIL_RATING_BANDS, "فئة المجلس الأعلى").optional(),
  });

  const internationalEntryBase = z.object({
    ...researchBase,
    quartile: z.preprocess(normalizeQuartile, enumOf(QUARTILES, "الربع")).optional(),
    researcherRole: z
      .preprocess(normalizeResearcherRole, enumOf(RESEARCHER_ROLES, "دور الباحث"))
      .optional(),
    researcherRoles: arrayField(
      "أدوار الباحث",
      undefined,
      enumOf(
        ["باحث اول", "باحث مراسل", "غير ذلك"],
        "دور الباحث",
      ),
      { max: 3, maxMsg: "يُرجى اختيار ثلاثة أدوار كحد أقصى." },
    ).optional(),
    isFirstAuthor: boolField("صفة الباحث الأول").optional(),
    isCorrespondingAuthor: boolField("صفة الباحث المراسل").optional(),
    councilRatingBand: enumOf(COUNCIL_RATING_BANDS, "فئة المجلس الأعلى").optional(),
  });

  const councilEntryCreateSchema = councilEntryBase.superRefine(validatePageRange);
  const councilEntryUpdateSchema = councilEntryBase
    .extend({
      _id: objectIdField("معرّف البحث").optional(),
      attachments: attachmentsSchema,
    })
    .superRefine(validatePageRange);

  const internationalEntryCreateSchema =
    internationalEntryBase.superRefine(validatePageRange);
  const internationalEntryUpdateSchema = internationalEntryBase
    .extend({
      _id: objectIdField("معرّف البحث").optional(),
      attachments: attachmentsSchema,
    })
    .superRefine(validatePageRange);

  const entriesArray = (entrySchema, label) =>
    arrayField(label, undefined, entrySchema, {
      max: maxEntries,
      maxMsg: `يُرجى ألا يزيد عدد الأبحاث في الطلب عن ${maxEntries}.`,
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

  const itemFlag = () =>
    z
      .object({
        _id: objectIdField("معرّف العنصر").optional(),
        active: boolField("قيمة 'نشط'").optional(),
        count: numberField("العدد", undefined, {
          min: 0,
          minMsg: "العدد لا يمكن أن يكون سالباً",
        }).optional(),
        pdf: textField("ملف العنصر", 500).optional(),
        image: textField("صورة العنصر", 500).optional(),
      })
      .optional();

  const scopeSchema = (children) =>
    z
      .object({ active: boolField("قيمة 'نشط'").optional(), ...children })
      .optional();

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
      isLocal: itemFlag(),
      isThesis: itemFlag(),
      isBook: itemFlag(),
      isPromotionCommittee: itemFlag(),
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
    pdf: textField("ملف المؤلف", 500).optional(),
    image: textField("صورة المؤلف", 500).optional(),
  });

  const communityActivityEntrySchema = z.object({
    _id: objectIdField("معرّف العنصر").optional(),
    title: arrayField("نوع النشاط", undefined, textField("عنوان النشاط", 255)).optional(),
    administrativePosition: enumOf(
      ADMINISTRATIVE_POSITIONS,
      "المنصب الإداري",
    ).optional(),
    count: numberField("العدد", undefined, {
      min: 0,
      minMsg: "يُرجى إدخال العدد بقيمة غير سالبة.",
    }).optional(),
    pdf: textField("ملف النشاط", 500).optional(),
    image: textField("صورة النشاط", 500).optional(),
  });

  const academicActivitiesSchema = z
    .object({
      thesisSupervision: thesisSupervisionSchema,
      publishedWorks: arrayField(
        "المؤلفات العلمية",
        undefined,
        publicationEntrySchema,
        { max: 100 },
      ).optional(),
      reviewActivities: reviewActivitiesSchema,
      bookTranslation: itemFlag(),
    })
    .optional();

  const scientificActivitySchema = z
    .object({
      awardsGrantsPatents: awardsGrantsPatentsSchema,
      scientificBodyMembership: scientificBodyMembershipSchema,
      conferenceParticipation: conferenceParticipationSchema,
      academicActivities: academicActivitiesSchema,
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
    })
    .optional();

  const createHumanApplicationSchema = z.object({
    awardId: objectIdField("معرّف الجائزة"),
    status: applicationStatusEnum(APPLICANT_STATUSES).optional().default("draft"),
    internationalPublishing: internationalPublishingSchema,
    scientificActivity: scientificActivitySchema,
    councilApprovedResearch: entriesArray(
      councilEntryCreateSchema,
      "أبحاث المجلس الأعلى",
    )
      .optional()
      .default([]),
    internationalResearchEvaluation: entriesArray(
      internationalEntryCreateSchema,
      "الأبحاث الدولية",
    )
      .optional()
      .default([]),
  });

  const updateHumanApplicationSchema = z.object({
    status: applicationStatusEnum(APPLICANT_STATUSES).optional(),
    internationalPublishing: internationalPublishingSchema,
    scientificActivity: scientificActivitySchema,
    councilApprovedResearch: entriesArray(
      councilEntryUpdateSchema,
      "أبحاث المجلس الأعلى",
    ).optional(),
    internationalResearchEvaluation: entriesArray(
      internationalEntryUpdateSchema,
      "الأبحاث الدولية",
    ).optional(),
  });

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
      { error: "يُرجى عدم اختيار المحكّم نفسه أكثر من مرة." },
    ),
    reason: textField("سبب استبدال المحكّم", 500).optional(),
  });

  const updateHumanApplicationStatusSchema = z.object({
    status: applicationStatusEnum(REVIEW_STATUSES),
    reason: reasonSchema,
  });

  return {
    createHumanApplicationSchema,
    updateHumanApplicationSchema,
    assignHumanJudgersSchema,
    updateHumanApplicationStatusSchema,
    APPLICANT_STATUSES,
    REVIEW_STATUSES,
    QUARTILES,
    JOURNAL_ROLES,
    COUNCIL_RATING_BANDS,
    RESEARCHER_ROLES,
    isInvalidPageRange,
    PAGE_RANGE_MESSAGE,
  };
};

module.exports = { buildApplicationValidators, COUNCIL_RATING_BANDS, RESEARCHER_ROLES };
