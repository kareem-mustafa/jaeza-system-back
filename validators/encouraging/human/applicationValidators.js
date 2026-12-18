const Application = require("../../../models/encouraging/human/application");
const { maxJudgesFor } = require("../../../services/fourthJudge");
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
} = require("../../../utils/encouraging/human/status");
const {
  ADMINISTRATIVE_POSITIONS,
  COMMUNITY_ACTIVITY_TITLE_ENUM,
} = require("../../../utils/encouraging/human/references");
const {
  normalizeResearcherRole,
  normalizeQuartile,
  normalizeIsSpecialized,
} = require("../../../utils/encouraging/human/research");

const APPLICANT_STATUSES = [STATUS.DRAFT, STATUS.PENDING];
const REVIEW_STATUSES = HUMAN_AWARD_CHANGEABLE_STATUSES;

const COUNCIL_RATING_BANDS = ["7", "5-6", "3-4", "1-2"];
const SCIENTIFIC_COUNCIL_RATING_BANDS = ["1-3", "4-7"];
const SCIENTIFIC_CLASSIFICATIONS = ["scopusWos", "council"];
const RESEARCHER_ROLES = ["وحيد", "مراسل", "مشارك"];

const buildApplicationValidators = ({
  maxEntries = null,
  strictResearch = false,
  statusSchema = applicationStatusEnum(APPLICANT_STATUSES),
  normalizeFrontendInputs = false,
  maxListItems = 100,
} = {}) => {
  const hasMaxEntries = Number.isFinite(maxEntries) && maxEntries > 0;
  const listOpts = (maxItems) =>
    Number.isFinite(maxItems) && maxItems > 0 ? { max: maxItems } : undefined;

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

  const normalizeResearchEntryShape = (entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return entry;
    const out = { ...entry };
    for (const [key, value] of Object.entries(out)) {
      if (value === null || (typeof value === "string" && value.trim() === "")) {
        out[key] = undefined;
      }
    }
    if (out.isSpecialized !== undefined) {
      out.isSpecialized = normalizeIsSpecialized(out.isSpecialized);
    }

    if (out.isScopusIndexed !== undefined) {
      const flag = String(out.isScopusIndexed).trim().toLowerCase();
      if (["true", "1"].includes(flag)) out.isScopusIndexed = true;
      else if (["false", "0"].includes(flag)) out.isScopusIndexed = false;
    }
    return out;
  };
  const entrySchemaFor = (schema) =>
    normalizeFrontendInputs ? z.preprocess(normalizeResearchEntryShape, schema) : schema;

  const researchBase = {
    journalTitle: reqText("عنوان المجلة", 500),
    journalUrl: reqUrl("رابط المجلة"),
    researchTitle: reqText("عنوان البحث", 500),
    researchUrl: reqUrl("رابط البحث"),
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
  const internationalEntryBase = z.object({
    ...researchBase,
    isScopusIndexed: reqBool(
      "مفهرسة Scopus",
      "يُرجى تحديد ما إذا كان البحث مفهرسًا في Scopus.",
    ),

    quartile: z.preprocess(normalizeQuartile, enumOf(QUARTILES, "الربع").optional()),
    researcherRole: z.preprocess(
      normalizeResearcherRole,
      strictResearch
        ? enumOf(RESEARCHER_ROLES, "دور الباحث")
        : enumOf(RESEARCHER_ROLES, "دور الباحث").optional(),
    ),

  });

  const scientificEntryBase = internationalEntryBase.extend({
    classification: strictResearch
      ? enumOf(SCIENTIFIC_CLASSIFICATIONS, "تصنيف البحث")
      : enumOf(SCIENTIFIC_CLASSIFICATIONS, "تصنيف البحث").optional(),
    councilRatingBand: enumOf(SCIENTIFIC_COUNCIL_RATING_BANDS, "فئة المجلس الأعلى").optional(),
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

  const requireQuartileForScopus = (schema) =>
    strictResearch
      ? schema.superRefine((entry, ctx) => {
          if (entry?.isScopusIndexed === true && !entry?.quartile) {
            ctx.addIssue({
              code: "custom",
              path: ["quartile"],
              message: "يُرجى اختيار الربع (Quartile) للبحث المفهرس في Scopus/WOS.",
            });
          }
        })
      : schema;

  const internationalEntryCreateSchema = entrySchemaFor(
    requireQuartileForScopus(internationalEntryBase.superRefine(validatePageRange)),
  );
  const internationalEntryUpdateSchema = entrySchemaFor(
    requireQuartileForScopus(
      internationalEntryBase
        .extend({
          _id: objectIdField("معرّف البحث").optional(),
          attachments: attachmentsSchema,
        })
        .superRefine(validatePageRange),
    ),
  );

  const requireScientificConditions = (schema) =>
    strictResearch
      ? schema.superRefine((entry, ctx) => {
          if (entry?.classification === "council" && !entry?.councilRatingBand) {
            ctx.addIssue({
              code: "custom",
              path: ["councilRatingBand"],
              message: "يُرجى اختيار فئة المجلس الأعلى.",
            });
          }
          if (
            entry?.classification === "scopusWos" &&
            entry?.isScopusIndexed === true &&
            !entry?.quartile
          ) {
            ctx.addIssue({
              code: "custom",
              path: ["quartile"],
              message: "يُرجى اختيار الربع (Quartile) للبحث المفهرس في Scopus/WOS.",
            });
          }
        })
      : schema;

  const scientificEntryCreateSchema = entrySchemaFor(
    requireScientificConditions(scientificEntryBase.superRefine(validatePageRange)),
  );
  const scientificEntryUpdateSchema = entrySchemaFor(
    requireScientificConditions(
      scientificEntryBase
        .extend({
          _id: objectIdField("معرّف البحث").optional(),
          attachments: attachmentsSchema,
        })
        .superRefine(validatePageRange),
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

  const itemFlag = (maxCount) =>
    z
      .object({
        _id: objectIdField("معرّف العنصر").optional(),
        active: boolField("حالة التفعيل").optional(),
        count: numberField("العدد", undefined, {
          min: 0,
          minMsg: "يُرجى إدخال العدد بقيمة غير سالبة.",
          ...(maxCount ? { max: maxCount, maxMsg: `يُرجى ألا يزيد العدد عن ${maxCount}.` } : {}),
        }).optional(),
        file: textField("ملف العنصر", 500).optional(),
      })
      .optional();

  const scopeSchema = (children) =>
    z
      .object({ active: boolField("حالة التفعيل").optional(), ...children })
      .optional();

  const awardsGrantsPatentsSchema = z
    .object({
      isGlobal: scopeSchema({
        award: itemFlag(10),
        grants: itemFlag(10),
        patents: itemFlag(10),
      }),
      isRegional: scopeSchema({ award: itemFlag(10), grants: itemFlag(10) }),
      isLocal: scopeSchema({ award: itemFlag(10) }),
    })
    .optional();

  const scientificBodyMembershipSchema = z
    .object({
      isInternational: itemFlag(10),
      isSpecial: itemFlag(10),
      isLocal: itemFlag(10),
    })
    .optional();

  const conferenceParticipationSchema = z
    .object({
      isInternationalConference: itemFlag(20),
      isLocalConference: itemFlag(20),
      isOrganizing: itemFlag(20),
      isInternationalArtsExhibition: itemFlag(20),
      isLocalArtsExhibition: itemFlag(20),
    })
    .optional();

  const thesisSupervisionSchema = z
    .object({ isSupervised: itemFlag(10) })
    .optional();

  const reviewActivitiesSchema = z
    .object({
      isInternational: itemFlag(20),
      isLocal: itemFlag(20),
      isThesis: itemFlag(20),
      isBook: itemFlag(20),
      isPromotionCommittee: itemFlag(20),
    })
    .optional();

  const fundedResearchSchema = z
    .object({
      isMain: itemFlag(10),
      isParticipant: itemFlag(10),
      isCenterOrLab: itemFlag(10),
      isUni: itemFlag(10),
    })
    .optional();

  const publicationSchema = z.object({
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
    file: textField("ملف المؤلفات العلمية", 500).optional(),
  });

  const communityActivitySchema = z.object({
    _id: objectIdField("معرّف العنصر").optional(),
    title: arrayField(
      "نوع النشاط",
      undefined,
      enumOf(COMMUNITY_ACTIVITY_TITLE_ENUM, "نوع النشاط"),
    ).optional(),
    count: numberField("العدد", undefined, {
      min: 0,
      minMsg: "يُرجى إدخال العدد بقيمة غير سالبة.",
      max: 20,
      maxMsg: "يُرجى ألا يزيد العدد عن 20.",
    }).optional(),
    file: textField("ملف النشاط", 500).optional(),
  });

  const bookTranslationSchema = z.object({
    _id: objectIdField("معرّف العنصر").optional(),
    title: textField("عنوان الكتاب المترجم", 255).optional(),
    file: textField("ملف الإثبات", 500).optional(),
  });

  const academicActivitiesSchema = z
    .object({
      thesisSupervision: thesisSupervisionSchema,
      publishedWorks: arrayField(
        "المؤلفات العلمية",
        undefined,
        publicationSchema,
        listOpts(maxListItems),
      ).optional(),
      reviewActivities: reviewActivitiesSchema,
      bookTranslation: bookTranslationSchema.optional(),

      bookTranslations: arrayField(
        "تحقيق وترجمة الكتب",
        undefined,
        bookTranslationSchema,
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
        publicationSchema,
        listOpts(maxListItems),
      ).optional(),
      reviewActivities: reviewActivitiesSchema,
      fundedResearch: fundedResearchSchema,
      communityActivities: arrayField(
        "الأنشطة المجتمعية",
        undefined,
        communityActivitySchema,
        listOpts(maxListItems),
      ).optional(),
      administrativePositions: arrayField(
        "المناصب الإدارية",
        undefined,
        z.object({
          _id: objectIdField("معرّف العنصر").optional(),
          title: arrayField(
            "المنصب الإداري",
            undefined,
            enumOf(ADMINISTRATIVE_POSITIONS, "المنصب الإداري"),
          ).optional(),
          file: textField("ملف المنصب", 500).optional(),
        }),
        listOpts(maxListItems),
      ).optional(),
    })
    .optional();

  const createHumanApplicationSchema = z.object({
    awardId: objectIdField("معرّف الجائزة"),
    status: statusSchema.optional().default("draft"),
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
    scientificInternationalResearch: entriesArray(
      scientificEntryCreateSchema,
      "الأبحاث الدولية (التقييم العلمي)",
    )
      .optional()
      .default([]),
  });

  const updateHumanApplicationSchema = z.object({
    status: statusSchema.optional(),
    scientificActivity: scientificActivitySchema,
    councilApprovedResearch: entriesArray(
      councilEntryUpdateSchema,
      "أبحاث المجلس الأعلى",
    ).optional(),
    internationalResearchEvaluation: entriesArray(
      internationalEntryUpdateSchema,
      "الأبحاث الدولية",
    ).optional(),
    scientificInternationalResearch: entriesArray(
      scientificEntryUpdateSchema,
      "الأبحاث الدولية (التقييم العلمي)",
    ).optional(),
  });

  const buildAssignJudgersSchema = (maxJudges) => z.object({
    judgeIds: arrayField(
      "قائمة المحكّمين",
      "قائمة المحكّمين مطلوبة",
      objectIdField("معرّف المحكّم"),
      {
        min: 1,
        max: maxJudges,
        minMsg: "يُرجى تعيين محكّم واحد على الأقل.",
        maxMsg: `يُرجى ألا يزيد عدد المحكّمين عن ${maxJudges}.`,
      },
    ).refine(
      (ids) =>
        new Set(ids.map((id) => String(id).toLowerCase())).size === ids.length,
      { error: "يُرجى عدم اختيار المحكّم نفسه أكثر من مرة." },
    ),
  });

  const updateHumanApplicationStatusSchema = z.object({
    status: applicationStatusEnum(REVIEW_STATUSES),
  });

  const assignHumanJudgersSchema = buildAssignJudgersSchema(JUDGES_COUNT + 1);

  // أقصى عدد محكّمين يُحسب من الطلب نفسه: أربعة فقط عند تأهّل المحكّم الرابع
  // أو الإبقاء على رابع موجود، وإلا ثلاثة — نفس شرط الـcontroller.
  const assignHumanJudgersSchemaFor = (req) =>
    buildAssignJudgersSchema(JUDGES_COUNT + 1).superRefine(
      async (data, ctx) => {
        const application = await Application.findById(req.params?.id)
          .select("judgmentIds judgeProgress fourthJudgeEligible")
          .lean();
        const maxJudges = maxJudgesFor(
          application,
          req.body?.judgeIds,
          JUDGES_COUNT,
        );
        if (data.judgeIds.length <= maxJudges) return;
        ctx.addIssue({
          origin: "array",
          code: "too_big",
          maximum: maxJudges,
          inclusive: true,
          path: ["judgeIds"],
          message: `يُرجى ألا يزيد عدد المحكّمين عن ${maxJudges}.`,
        });
      },
    );

  return {
    createHumanApplicationSchema,
    updateHumanApplicationSchema,
    assignHumanJudgersSchema,
    assignHumanJudgersSchemaFor,
    updateHumanApplicationStatusSchema,
    APPLICANT_STATUSES,
    REVIEW_STATUSES,
    QUARTILES,
    JOURNAL_ROLES,
    COUNCIL_RATING_BANDS,
    SCIENTIFIC_COUNCIL_RATING_BANDS,
    SCIENTIFIC_CLASSIFICATIONS,
    RESEARCHER_ROLES,
    isInvalidPageRange,
    PAGE_RANGE_MESSAGE,
  };
};

const buildStatusAwareValidators = ({
  maxEntries = null,
  role = "applicant",
  maxListItems = 100,
} = {}) => {
  const roleKey = humanStatusRoleOf(role);
  const statusValues = humanStatusValuesForRole(role);

  const roleStatusSchema = z.any().optional();

  const strict = buildApplicationValidators({
    maxEntries,
    strictResearch: true,
    statusSchema: roleStatusSchema,
    normalizeFrontendInputs: true,
    maxListItems,
  });
  const lenient = buildApplicationValidators({
    maxEntries,
    strictResearch: false,
    statusSchema: roleStatusSchema,
    normalizeFrontendInputs: true,
    maxListItems,
  });

  const isRecord = (value) =>
    Boolean(value) && typeof value === "object" && !Array.isArray(value);
  const requestedStatus = (value) => (isRecord(value) ? value.status : undefined);

  const existingStatus = (value) => (isRecord(value) ? value.__existingStatus : undefined);
  const targetStatus = (value, creating) =>
    requestedStatus(value) ?? (creating ? STATUS.DRAFT : undefined);

  const statusWords = statusValues.map((value) => STATUS_LABELS[value] || value).join("، ");
  const statusMessage = `يُرجى اختيار حالة الطلب من القيم المتاحة: ${statusWords}.`;
  const statusHint = `الحالات المسموحة لدوركم: ${statusWords}.`;

  const touchesResearch = (value) =>
    isRecord(value) &&
    (Array.isArray(value.councilApprovedResearch) ||
      Array.isArray(value.internationalResearchEvaluation) ||
      Array.isArray(value.scientificInternationalResearch));

  const needsStrictResearch = (value, creating) => {
    const finalStatus =
      targetStatus(value, creating) ??
      existingStatus(value) ??
      (creating ? STATUS.DRAFT : undefined);
    if (roleKey === "applicant") return finalStatus === STATUS.PENDING;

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

  const blankToUndefined = (value) => {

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
        // المسودة تُحفظ كما هي: لا نرفض بيانات ناقصة. الاستثناء الوحيد تجاوز
        // الحد الأقصى (خرق حد، لا نقص بيانات)، والفحص الكامل عند الإرسال.
        if (!result.success) {
          const issues = strictMode
            ? result.error.issues
            : result.error.issues.filter((issue) =>
                String(issue.message || "").includes("تتجاوز الحد الأقصى المسموح"),
              );
          for (const issue of issues) ctx.addIssue(issue);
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
  SCIENTIFIC_COUNCIL_RATING_BANDS,
  SCIENTIFIC_CLASSIFICATIONS,
  RESEARCHER_ROLES,
};
