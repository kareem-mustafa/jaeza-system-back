const Application = require("../../../models/superiority/human/application");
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
} = require("../../../utils/superiority/human/status");
const {
  ADMINISTRATIVE_POSITIONS,
  COMMUNITY_ACTIVITY_TITLE_ENUM,
} = require("../../../utils/superiority/human/references");
const {
  normalizeResearcherRole,
  normalizeQuartile,
  normalizeIsSpecialized,
} = require("../../../utils/superiority/human/research");

const APPLICANT_STATUSES = [STATUS.DRAFT, STATUS.PENDING];
const REVIEW_STATUSES = HUMAN_AWARD_CHANGEABLE_STATUSES;

const COUNCIL_RATING_BANDS = ["7", "5-6", "3-4", "1-2"];
const RESEARCHER_ROLES = ["وحيد", "مراسل", "مشارك"];

const buildApplicationValidators = ({
  maxEntries = null,
  councilMaxEntries = null,
  internationalMaxEntries = null,
  strictResearch = false,
  statusSchema = applicationStatusEnum(APPLICANT_STATUSES),
  normalizeFrontendInputs = false,
  maxListItems = 100,
} = {}) => {
  const effectiveCouncilMaxEntries =
    councilMaxEntries === undefined || councilMaxEntries === null
      ? maxEntries
      : councilMaxEntries;
  const effectiveInternationalMaxEntries =
    internationalMaxEntries === undefined || internationalMaxEntries === null
      ? maxEntries
      : internationalMaxEntries;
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
              message: "يُرجى اختيار الربع (Quartile) للبحث المفهرس في Scopus.",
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

  const entriesArray = (entrySchema, label, maxEntriesForSection) => {
    const max =
      Number.isFinite(maxEntriesForSection) && maxEntriesForSection > 0
        ? maxEntriesForSection
        : null;
    return arrayField(
      label,
      undefined,
      entrySchema,
      max
        ? {
            max,
            maxMsg: `يُرجى ألا يزيد عدد الأبحاث في الطلب عن ${max}.`,
          }
        : undefined,
    );
  };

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
        award: itemFlag(14),
        grants: itemFlag(14),
        patents: itemFlag(14),
      }),
      isRegional: scopeSchema({ award: itemFlag(14), grants: itemFlag(14) }),
      isLocal: scopeSchema({ award: itemFlag(14) }),
    })
    .optional();

  const scientificBodyMembershipSchema = z
    .object({
      isInternational: itemFlag(14),
      isSpecial: itemFlag(14),
      isLocal: itemFlag(14),
    })
    .optional();

  const conferenceParticipationSchema = z
    .object({
      isInternationalConference: itemFlag(14),
      isLocalConference: itemFlag(14),
      isOrganizing: itemFlag(14),
      isInternationalArtsExhibition: itemFlag(14),
      isLocalArtsExhibition: itemFlag(14),
    })
    .optional();

  const thesisSupervisionSchema = z
    .object({ isSupervised: itemFlag(7) })
    .optional();

  const reviewActivitiesSchema = z
    .object({
      isInternational: itemFlag(14),
      isLocal: itemFlag(14),
      isThesis: itemFlag(14),
      isBook: itemFlag(14),
      isPromotionCommittee: itemFlag(14),
    })
    .optional();

  const fundedResearchSchema = z
    .object({
      isMain: itemFlag(14),
      isParticipant: itemFlag(14),
      isCenterOrLab: itemFlag(14),
      isUni: itemFlag(14),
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
      effectiveCouncilMaxEntries,
    )
      .optional()
      .default([]),
    internationalResearchEvaluation: entriesArray(
      internationalEntryCreateSchema,
      "الأبحاث الدولية",
      effectiveInternationalMaxEntries,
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
      effectiveCouncilMaxEntries,
    ).optional(),
    internationalResearchEvaluation: entriesArray(
      internationalEntryUpdateSchema,
      "الأبحاث الدولية",
      effectiveInternationalMaxEntries,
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
    RESEARCHER_ROLES,
    isInvalidPageRange,
    PAGE_RANGE_MESSAGE,
  };
};

const buildStatusAwareValidators = ({
  maxEntries = null,
  councilMaxEntries = null,
  internationalMaxEntries = null,
  role = "applicant",
  maxListItems = 100,
} = {}) => {
  const roleKey = humanStatusRoleOf(role);
  const statusValues = humanStatusValuesForRole(role);

  const roleStatusSchema = z.any().optional();

  const strict = buildApplicationValidators({
    maxEntries,
    councilMaxEntries,
    internationalMaxEntries,
    strictResearch: true,
    statusSchema: roleStatusSchema,
    normalizeFrontendInputs: true,
    maxListItems,
  });
  const lenient = buildApplicationValidators({
    maxEntries,
    councilMaxEntries,
    internationalMaxEntries,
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
      Array.isArray(value.internationalResearchEvaluation));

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
  RESEARCHER_ROLES,
};
