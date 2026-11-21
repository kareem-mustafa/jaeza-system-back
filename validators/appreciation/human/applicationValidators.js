// مخططات Zod المشتركة لطلبات جائزتي التشجيعية والتقديرية (العلوم الإنسانية).
// الاختلاف الوحيد بين الجائزتين هو الحد الأقصى لعدد الأبحاث، ويُمرَّر عند البناء.

const { z } = require("zod");
const {
  enumOf,
  textField,
  boolField,
  numberField,
  arrayField,
  dateField,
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
} = require("../../zodMessages");
const {
  STATUS,
  STATUS_LABELS,
  HUMAN_AWARD_CHANGEABLE_STATUSES,
  JUDGES_COUNT,
  humanStatusRoleOf,
  humanStatusValuesForRole,
  canTransitionHumanStatus,
} = require("../../../utils/appreciation/human/applicationStatus");
const {
  ADMINISTRATIVE_POSITIONS,
} = require("../../../utils/appreciation/human/communityActivities");
const {
  normalizeResearcherRole,
  normalizeQuartile,
  normalizeIsSpecialized,
} = require("../../../utils/appreciation/human/researchEnums");

const APPLICANT_STATUSES = [STATUS.DRAFT, STATUS.PENDING];
const REVIEW_STATUSES = HUMAN_AWARD_CHANGEABLE_STATUSES;

const COUNCIL_RATING_BANDS = ["7", "5-6", "3-4", "1-2"];
const RESEARCHER_ROLES = ["وحيد", "مراسل", "مشارك"];

const buildApplicationValidators = ({
  maxEntries = null,
  strictResearch = false,
  allowLegacyRoles = true,
  statusSchema = applicationStatusEnum(APPLICANT_STATUSES),
  normalizeFrontendInputs = false,
  maxListItems = 100,
} = {}) => {
  const hasMaxEntries = Number.isFinite(maxEntries) && maxEntries > 0;
  const listOpts = (maxItems) =>
    Number.isFinite(maxItems) && maxItems > 0 ? { max: maxItems } : undefined;
  // التقديرية فقط: كل حقول بطاقة البحث إلزامية وغير فارغة (التشجيعية تستخدم النسخة المخفّفة).
  const reqText = (label, max) =>
    strictResearch
      ? textField(label, max).min(1, { error: `يُرجى إدخال ${label}.`, abort: true })
      : textField(label, max).optional();

  const reqUrl = (label) =>
    strictResearch
      ? z
          .string({ error: `يُرجى إدخال ${label}.` })
          .trim()
          .min(1, { error: `يُرجى إدخال ${label}.`, abort: true })
          .refine((value) => /^https?:\/\/\S+$/i.test(value), {
            error: `يُرجى إدخال ${label} كرابط كامل يبدأ بـ http:// أو https://.`,
          })
      : optionalUrl(label);

  const reqDate = (label) =>
    strictResearch
      ? z.preprocess((value) => (value === "" ? undefined : value), dateField(label))
      : optionalDate(label);

  const reqNumber = (label, opts) =>
    strictResearch
      ? numberField(label, `يُرجى إدخال ${label}.`, opts)
      : numberField(label, undefined, opts).optional();

  const reqBool = (label, message) =>
    strictResearch ? boolField(label, message) : boolField(label).optional();

  const attachmentsSchema = z
    .record(z.string(), z.string(), {
      error: "يُرجى إرسال المرفقات مع تحديد اسم كل مرفق ورابطه.",
    })
    .optional();

  const authorsField = arrayField(
    "قائمة المؤلفين",
    undefined,
    objectIdField("معرّف المؤلف"),
    {
      // القائمة نفسها قد تكون فارغة؛ قاعدة «مؤلف واحد على الأقل» تُطبَّق عند التقديم
      // حسب دور الباحث في validateResearchSection، لا على شكل الحقل.
      ...(strictResearch && !normalizeFrontendInputs
        ? { min: 1, minMsg: "يُرجى إضافة مؤلف واحد على الأقل إلى قائمة المؤلفين." }
        : {}),
    },
  )
    .refine((ids) => new Set(ids).size === ids.length, {
      error: "يُرجى عدم تكرار المؤلف نفسه في القائمة.",
    });

  // التقديرية فقط: الواجهة ترسل null/نصوص فارغة/أرقام كنصوص للحقول غير المملوءة بعد.
  // نُطبّع الشكل قبل الفحص الصارم حتى لا تظهر أخطاء INVALID_TYPE بدل رسائل الحقول الناقصة.
  const normalizeResearchEntryShape = (entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return entry;
    const out = { ...entry };
    const authors = out.researchAuthors;
    if (authors === null || authors === undefined || authors === "") out.researchAuthors = [];
    else if (Array.isArray(authors)) {
      out.researchAuthors = authors.map((item) =>
        item && typeof item === "object" && Object.prototype.hasOwnProperty.call(item, "_id")
          ? item._id
          : item,
      );
    }
    for (const [key, value] of Object.entries(out)) {
      if (value === null || (typeof value === "string" && value.trim() === "")) {
        out[key] = undefined;
      }
    }
    if (out.isSpecialized !== undefined) {
      out.isSpecialized = normalizeIsSpecialized(out.isSpecialized);
    }
    // Scopus يُرسَل أحيانًا كـ "true"/"false"/"1"/"0"؛ النصوص غير المفهومة تظل خطأً.
    if (out.isScopusIndexed !== undefined) {
      const flag = String(out.isScopusIndexed).trim().toLowerCase();
      if (["true", "1"].includes(flag)) out.isScopusIndexed = true;
      else if (["false", "0"].includes(flag)) out.isScopusIndexed = false;
    }
    return out;
  };
  const entrySchemaFor = (schema) =>
    normalizeFrontendInputs ? z.preprocess(normalizeResearchEntryShape, schema) : schema;

  // دور «مراسل»/«مشارك» يحتاج مؤلفًا واحدًا عند التقديم فقط؛ «وحيد» تقبل القائمة الفارغة.
  const withAuthorRoleRule = (schema) =>
    strictResearch && normalizeFrontendInputs
      ? schema.superRefine((entry, ctx) => {
          const role = normalizeResearcherRole(entry?.researcherRole);
          if (role && role !== "وحيد" && (entry?.researchAuthors?.length || 0) === 0) {
            ctx.addIssue({
              code: "custom",
              path: ["researchAuthors"],
              message: "يُرجى إضافة مؤلف واحد على الأقل إلى قائمة المؤلفين.",
            });
          }
        })
      : schema;

  const researchBase = {
    journalTitle: reqText("عنوان المجلة", 500),
    journalUrl: reqUrl("رابط المجلة"),
    researchTitle: reqText("عنوان البحث", 500),
    researchUrl: reqUrl("رابط البحث"),
    researchAuthors: strictResearch ? authorsField : authorsField.optional(),
    publishDate: reqDate("تاريخ النشر"),
    journal_ISSN: reqText("رقم المجلة", 100),
    pageCountFrom: reqText("رقم الصفحة الابتدائية", 20),
    pageCountTo: reqText("رقم الصفحة النهائية", 20),
    DOIFactor: reqText("DOI", 255),
    impactFactor: reqNumber("معامل التأثير", {
      min: 0,
      minMsg: "يُرجى إدخال معامل التأثير بقيمة غير سالبة.",
    }),
    isSpecialized: z.preprocess(
      normalizeIsSpecialized,
      boolField(
        "متخصصة",
        "يُرجى تحديد ما إذا كانت المجلة متخصصة.",
      ),
    ),
    isScopusIndexed: reqBool(
      "مفهرسة Scopus",
      "يُرجى تحديد ما إذا كان البحث مفهرسًا في Scopus.",
    ),
  };
  if (!strictResearch) {
    researchBase.isSpecialized = researchBase.isSpecialized.optional();
  }

  const councilEntryBase = z.object({
    ...researchBase,
    councilRatingBand: strictResearch
      ? enumOf(COUNCIL_RATING_BANDS, "فئة المجلس الأعلى")
      : enumOf(COUNCIL_RATING_BANDS, "فئة المجلس الأعلى").optional(),
  });

  // شكل قديم مقبول للقراءة فقط: researcherRole هو المصدر الوحيد للدور في التقديرية.
  const researcherRolesField = arrayField(
    "أدوار الباحث",
    undefined,
    enumOf(["باحث اول", "باحث مراسل", "غير ذلك"], "دور الباحث"),
    { max: 3, maxMsg: "يُرجى اختيار ثلاثة أدوار كحد أقصى." },
  );

  const internationalEntryBase = z.object({
    ...researchBase,
    // الربع مطلوب فقط للأبحاث المفهرسة في Scopus (يفرضه superRefine أدناه)،
    // مطابق لمنطق الفرونت؛ والنقاط تُحتسب من جدول الأرباع عند وجوده.
    quartile: z.preprocess(normalizeQuartile, enumOf(QUARTILES, "الربع").optional()),
    researcherRole: z.preprocess(
      normalizeResearcherRole,
      strictResearch
        ? enumOf(RESEARCHER_ROLES, "دور الباحث")
        : enumOf(RESEARCHER_ROLES, "دور الباحث").optional(),
    ),
    // الحقول القديمة محذوفة تمامًا من التقديرية؛ Zod يتجاهل مفاتيحها لو أرسلها عميل قديم.
    ...(strictResearch || !allowLegacyRoles
      ? {}
      : {
          researcherRoles: researcherRolesField.optional(),
          isFirstAuthor: boolField("صفة الباحث الأول").optional(),
          isCorrespondingAuthor: boolField("صفة الباحث المراسل").optional(),
        }),
    // فئة المجلس الأعلى خاصة بنوع أبحاث المجلس — لا تُلزم هنا حتى في الوضع الصارم.
    councilRatingBand: enumOf(COUNCIL_RATING_BANDS, "فئة المجلس الأعلى").optional(),
  });

  const councilEntryCreateSchema = entrySchemaFor(
    councilEntryBase.superRefine(validatePageRange),
  );
  const councilEntryUpdateSchema = entrySchemaFor(
    councilEntryBase
      .extend({
        _id: objectIdField("معرّف البحث").optional(),
        attachments: attachmentsSchema,
      })
      .superRefine(validatePageRange),
  );

  // الربع إلزامي عند التقديم للأبحاث المفهرسة في Scopus فقط.
  const requireQuartileForScopus = (schema) =>
    strictResearch
      ? schema.superRefine((entry, ctx) => {
          if (entry?.isScopusIndexed === true && !entry?.quartile) {
            ctx.addIssue({
              code: "custom",
              path: ["quartile"],
              message: "يُرجى اختيار الربع (Quartile) للبحث المفهرس في Scopus.",
            });
          }
        })
      : schema;

  const internationalEntryCreateSchema = entrySchemaFor(
    withAuthorRoleRule(
      requireQuartileForScopus(internationalEntryBase.superRefine(validatePageRange)),
    ),
  );
  const internationalEntryUpdateSchema = entrySchemaFor(
    withAuthorRoleRule(
      requireQuartileForScopus(
        internationalEntryBase
          .extend({
            _id: objectIdField("معرّف البحث").optional(),
            attachments: attachmentsSchema,
          })
          .superRefine(validatePageRange),
      ),
    ),
  );

  const entriesArray = (entrySchema, label) =>
    arrayField(
      label,
      undefined,
      entrySchema,
      hasMaxEntries
        ? {
            max: maxEntries,
            maxMsg: `يُرجى ألا يزيد عدد الأبحاث في الطلب عن ${maxEntries}.`,
          }
        : undefined,
    );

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
        active: boolField("حالة التفعيل").optional(),
        count: numberField("العدد", undefined, {
          min: 0,
          minMsg: "يُرجى إدخال العدد بقيمة غير سالبة.",
        }).optional(),
        pdf: textField("ملف العنصر", 500).optional(),
        image: textField("صورة العنصر", 500).optional(),
      })
      .optional();

  const scopeSchema = (children) =>
    z
      .object({ active: boolField("حالة التفعيل").optional(), ...children })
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

  /* عنصر ترجمة واحدة: عنوان الكتاب + مستند إثباتها (الملفات تُبنى في الكنترولر من الـmultipart) */
  const bookTranslationEntrySchema = z.object({
    _id: objectIdField("معرّف العنصر").optional(),
    title: textField("عنوان الكتاب المترجم", 255).optional(),
    pdf: textField("ملف الإثبات", 500).optional(),
    image: textField("صورة الإثبات", 500).optional(),
  });

  const academicActivitiesSchema = z
    .object({
      thesisSupervision: thesisSupervisionSchema,
      publishedWorks: arrayField(
        "المؤلفات العلمية",
        undefined,
        publicationEntrySchema,
        listOpts(maxListItems),
      ).optional(),
      reviewActivities: reviewActivitiesSchema,
      bookTranslation: itemFlag(),
      /* قائمة الترجمات (التقديرية — العلوم الإنسانية): كل ترجمة بعنوان وإثباتها */
      bookTranslations: arrayField(
        "تحقيق وترجمة الكتب",
        undefined,
        bookTranslationEntrySchema,
        listOpts(maxListItems),
      ).optional(),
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
        listOpts(maxListItems),
      ).optional(),
      reviewActivities: reviewActivitiesSchema,
      fundedResearch: fundedResearchSchema,
      communityActivities: arrayField(
        "الأنشطة المجتمعية",
        undefined,
        communityActivityEntrySchema,
        listOpts(maxListItems),
      ).optional(),
    })
    .optional();

  const createHumanApplicationSchema = z.object({
    awardId: objectIdField("معرّف الجائزة"),
    status: statusSchema.optional().default("draft"),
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
    status: statusSchema.optional(),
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

/**
 * التقديرية only: المسودة حرة بالكامل، والتقديم (status = pending) هو الذي يطبّق كل القواعد.
 * الحالة تُفحَص هنا حسب دور المتصل (من req.user لا من body)، وكذلك الانتقال من حالة لأخرى.
 * التشجيعية لا تستخدم هذه الدالة فتبقى سلوكيتها كما هي.
 */
const buildStatusAwareValidators = ({
  maxEntries = null,
  role = "applicant",
  maxListItems = 100,
} = {}) => {
  const roleKey = humanStatusRoleOf(role);
  const statusValues = humanStatusValuesForRole(role);
  // الحالة تُفحَص في الغلاف حسب الدور، فلا تُكرَّر في مخططات الحقول.
  const roleStatusSchema = z.any().optional();

  const strict = buildApplicationValidators({
    maxEntries,
    strictResearch: true,
    allowLegacyRoles: false,
    statusSchema: roleStatusSchema,
    normalizeFrontendInputs: true,
    maxListItems,
  });
  const lenient = buildApplicationValidators({
    maxEntries,
    strictResearch: false,
    allowLegacyRoles: false,
    statusSchema: roleStatusSchema,
    normalizeFrontendInputs: true,
    maxListItems,
  });

  const isRecord = (value) =>
    Boolean(value) && typeof value === "object" && !Array.isArray(value);
  const requestedStatus = (value) => (isRecord(value) ? value.status : undefined);
  // حالة الطلب المحمّلة تُمرَّر كخاصية غير قابلة للعدّ من الـ route قبل الفاليديشن.
  const existingStatus = (value) => (isRecord(value) ? value.__existingStatus : undefined);
  const targetStatus = (value, creating) =>
    requestedStatus(value) ?? (creating ? STATUS.DRAFT : undefined);

  const statusWords = statusValues.map((value) => STATUS_LABELS[value] || value).join("، ");
  const statusMessage = `يُرجى اختيار حالة الطلب من القيم المتاحة: ${statusWords}.`;
  const statusHint = `الحالات المسموحة لدوركم: ${statusWords}.`;

  const touchesResearch = (value) =>
    isRecord(value) &&
    (Array.isArray(value.councilApprovedResearch) ||
      Array.isArray(value.internationalResearchEvaluation));

  // التقديم صارم للمتقدّم، وللحكّم/الإدارة فقط لو غيّروا بيانات الأبحاث فعلًا.
  const needsStrictResearch = (value, creating) => {
    const finalStatus =
      targetStatus(value, creating) ??
      existingStatus(value) ??
      (creating ? STATUS.DRAFT : undefined);
    if (roleKey === "applicant") return finalStatus === STATUS.PENDING;
    // الحكّم/الإدارة: لا صرامة على تعديلاتهم المعتادة، لكن تعديل الأبحاث يُفحص بالكامل.
    return touchesResearch(value) && finalStatus !== STATUS.DRAFT;
  };

  const checkStatus = (value, ctx) => {
    const status = requestedStatus(value);
    if (status === undefined) return;
    if (!statusValues.includes(status)) {
      ctx.addIssue({ code: "custom", path: ["status"], message: statusMessage, hint: statusHint });
      return;
    }
    const from = existingStatus(value);
    if (from !== undefined && status !== from && !canTransitionHumanStatus(role, from, status)) {
      ctx.addIssue({
        code: "custom",
        path: ["status"],
        message: `لا يمكن تغيير حالة الطلب من «${STATUS_LABELS[from] || from}» إلى «${
          STATUS_LABELS[status] || status
        }». ${statusHint}`,
        hint: statusHint,
      });
    }
  };

  // المسودة تقبل النصوص الفارغة في أي حقل (حقل لم يُملأ بعد)؛ التقديم لا يفعل ذلك.
  const blankToUndefined = (value) => {
    // القيم الفارغة (بما فيها null) تعني «لم يُدخل بعد» في المسودة، لا قيمة خاطئة.
    if (value === null || value === undefined) return undefined;
    if (typeof value === "string") return value.trim() === "" ? undefined : value;
    if (Array.isArray(value)) return value.map(blankToUndefined).filter((v) => v !== undefined);
    if (isRecord(value)) {
      const proto = Object.getPrototypeOf(value);
      if (proto !== Object.prototype && proto !== null) return value;
      const out = {};
      for (const [key, item] of Object.entries(value)) {
        const cleaned = blankToUndefined(item);
        if (cleaned !== undefined) out[key] = cleaned;
      }
      return out;
    }
    return value;
  };

  const withDefaultStatus = (value, creating) =>
    creating && isRecord(value) && value.status === undefined
      ? { ...value, status: STATUS.DRAFT }
      : value;

  const schemaInput = (value, creating, strictMode) => {
    const input = withDefaultStatus(value, creating);
    return strictMode ? input : blankToUndefined(input);
  };

  const statusAware = (draftSchema, submitSchema, { creating = false } = {}) =>
    z
      .any()
      .superRefine((value, ctx) => {
        checkStatus(value, ctx);
        const strictMode = needsStrictResearch(value, creating);
        const result = (strictMode ? submitSchema : draftSchema).safeParse(
          schemaInput(value, creating, strictMode),
        );
        if (!result.success) {
          for (const issue of result.error.issues) ctx.addIssue(issue);
        }
      })
      .transform((value) => {
        const strictMode = needsStrictResearch(value, creating);
        const input = schemaInput(value, creating, strictMode);
        const result = (strictMode ? submitSchema : draftSchema).safeParse(input);
        return result.success ? result.data : input;
      });

  return {
    ...strict,
    createHumanApplicationSchema: statusAware(
      lenient.createHumanApplicationSchema,
      strict.createHumanApplicationSchema,
      { creating: true },
    ),
    updateHumanApplicationSchema: statusAware(
      lenient.updateHumanApplicationSchema,
      strict.updateHumanApplicationSchema,
    ),
  };
};

module.exports = {
  buildApplicationValidators,
  buildStatusAwareValidators,
  COUNCIL_RATING_BANDS,
  RESEARCHER_ROLES,
};
