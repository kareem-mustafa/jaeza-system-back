const Application = require("../../../models/encouraging/general/application");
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
  optionalUrl,
  optionalDate,
  reasonSchema,
  applicationStatusEnum,
} = require("../../zodMessages");
const {
  STATUS,
  STATUS_LABELS,
  GENERAL_AWARD_CHANGEABLE_STATUSES,
  JUDGES_COUNT,
  generalStatusRoleOf,
  generalStatusValuesForRole,
  canTransitionGeneralStatus,
  MAX_GENERAL_RESEARCH_ENTRIES,
} = require("../../../utils/encouraging/general/status");
const {
  ADMINISTRATIVE_POSITIONS,
  COMMUNITY_ACTIVITY_TITLE_ENUM,
} = require("../../../utils/encouraging/general/references");
const {
  normalizeResearcherRole,
  normalizeQuartile,
} = require("../../../utils/encouraging/general/research");
const config = require("../../../utils/encouraging/general/scoring");

const APPLICANT_STATUSES = [STATUS.DRAFT, STATUS.PENDING];
const REVIEW_STATUSES = GENERAL_AWARD_CHANGEABLE_STATUSES;

const QUARTILES = config.enums.quartiles;
const APPLICANT_ROLES = config.enums.applicantRoles;

const APPLICANT_ROLE_LABELS = {
  sole_author: "باحث وحيد",
  corresponding_author: "باحث مراسل",
  co_author: "باحث مشارك",
};
const PUBLICATION_SCOPES = config.enums.publicationScopes;

const buildApplicationValidators = ({
  strictResearch = false,
  statusSchema = applicationStatusEnum(APPLICANT_STATUSES),
  maxListItems = 100,
} = {}) => {
  const reqText = (label, max) =>
    strictResearch
      ? textField(label, max).min(1, { error: `يُرجى إدخال ${label}.`, abort: true })
      : textField(label, max).optional();

  const reqEnum = (values, label) =>
    strictResearch ? enumOf(values, label) : enumOf(values, label).optional();

  const reqNumber = (label, opts) =>
    strictResearch
      ? numberField(label, `يُرجى إدخال ${label}.`, opts)
      : numberField(label, undefined, opts).optional();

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

  const reqBool = (label, message) =>
    strictResearch ? boolField(label, message) : boolField(label).optional();

  const normalizeIsWosIndexed = (value) => {
    if (typeof value === "boolean" || value === null || value === undefined) return value;
    const flag = String(value).trim().toLowerCase();
    if (["true", "1"].includes(flag)) return true;
    if (["false", "0"].includes(flag)) return false;
    return value;
  };

  const attachmentsSchema = z
    .record(z.string(), z.string(), {
      error: "يُرجى إرسال المرفقات مع تحديد اسم كل مرفق ورابطه.",
    })
    .optional();

  const optionalFile = (label) => textField(label, 500).optional();

  const internationalPublishingSchema = z
    .object({
      _id: objectIdField("معرّف العنصر").optional(),
      hIndex: numberField("معامل h-index", undefined, {
        min: 0,
        int: true,
        minMsg: "يُرجى إدخال h-index بقيمة غير سالبة.",
      }).optional(),
      citations: numberField("عدد الاقتباسات", undefined, {
        min: 0,
        int: true,
        minMsg: "يُرجى إدخال عدد الاقتباسات بقيمة غير سالبة.",
      }).optional(),
      file: optionalFile("ملف إثبات النشر العلمي"),
    })
    .optional();

  const researchEntryBase = z.object({
    journalTitle: reqText("عنوان المجلة", 500),
    journalUrl: reqUrl("رابط المجلة"),
    researchTitle: reqText("عنوان البحث", 500),
    researchUrl: reqUrl("رابط البحث"),
    journal_ISSN: reqText("رقم المجلة", 100),
    publishDate: reqDate("تاريخ النشر"),
    pageCountFrom: reqText("رقم الصفحة الابتدائية", 20),
    pageCountTo: reqText("رقم الصفحة النهائية", 20),
    DOIFactor: reqText("DOI", 255),
    impactFactor: reqNumber("معامل التأثير", {
      min: 0,
      minMsg: "يُرجى إدخال معامل التأثير بقيمة غير سالبة.",
    }),
    quartile: z.preprocess(normalizeQuartile, reqEnum(QUARTILES, "الربع (Quartile)")),
    researcherRole: z.preprocess(
      normalizeResearcherRole,
      strictResearch
        ? z
            .enum(APPLICANT_ROLES, {
              error: (issue) =>
                issue?.input === undefined || String(issue?.input).trim() === ""
                  ? "يُرجى اختيار دور الباحث."
                  : "يُرجى اختيار دور الباحث من: باحث وحيد، باحث مراسل، باحث مشارك.",
            })
        : z
            .enum(APPLICANT_ROLES, {
              error: (issue) =>
                issue?.input === undefined || String(issue?.input).trim() === ""
                  ? "يُرجى اختيار دور الباحث."
                  : "يُرجى اختيار دور الباحث من: باحث وحيد، باحث مراسل، باحث مشارك.",
            })
            .optional(),
    ),
    isWosIndexed: z.preprocess(
      normalizeIsWosIndexed,
      reqBool("مصنفة في Web of Science", "يُرجى تحديد ما إذا كانت المجلة مصنفة في Web of Science."),
    ),
    file: optionalFile("ملف البحث"),
  });

  const researchEntryCreateSchema = researchEntryBase;
  const researchEntryUpdateSchema = researchEntryBase.extend({
    _id: objectIdField("معرّف البحث").optional(),
    attachments: attachmentsSchema,
  });

  const researchesArray = (entrySchema, label) =>
    arrayField(label, undefined, entrySchema, {
      max: MAX_GENERAL_RESEARCH_ENTRIES,
      maxMsg: `يُرجى ألا يزيد عدد الأبحاث في الطلب عن ${MAX_GENERAL_RESEARCH_ENTRIES}.`,
    });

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
        file: optionalFile("ملف العنصر"),
      })
      .optional();

  const scopeSchema = (children) =>
    z.object({ active: boolField("حالة التفعيل").optional(), ...children }).optional();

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
      isInternationalConference: itemFlag(10),
      isLocalConference: itemFlag(10),
      isOrganizing: itemFlag(10),
    })
    .optional();

  const thesisSupervisionSchema = z.object({ isSupervised: itemFlag(10) }).optional();

  const reviewActivitiesSchema = z
    .object({
      isInternational: itemFlag(10),
      isThesis: itemFlag(10),
      isBook: itemFlag(10),
    })
    .optional();

  const fundedResearchSchema = z
    .object({
      isMain: itemFlag(10),
      isParticipant: itemFlag(10),
      isCenterOrLab: itemFlag(10),
    })
    .optional();

  const publicationSchema = z.object({
    _id: objectIdField("معرّف العنصر").optional(),
    scope: enumOf(PUBLICATION_SCOPES, "نوع النشر").optional(),
    link: optionalUrl("الرابط"),
    publishingHousesName: textField("اسم دار النشر", 255).optional(),
    publisherName: textField("اسم الناشر", 255).optional(),
    publishYear: numberField("سنة النشر", undefined, {
      min: 1900,
      max: 2100,
    }).optional(),
    file: optionalFile("ملف المؤلفات العلمية"),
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
      max: 10,
      maxMsg: "يُرجى ألا يزيد العدد عن 10.",
    }).optional(),
    file: optionalFile("ملف النشاط"),
  });

  const academicActivitiesSchema = z
    .object({
      thesisSupervision: thesisSupervisionSchema,
      publishedWorks: arrayField(
        "المؤلفات العلمية",
        undefined,
        publicationSchema,
        Number.isFinite(maxListItems) && maxListItems > 0 ? { max: maxListItems } : undefined,
      ).optional(),
      reviewActivities: reviewActivitiesSchema,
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
        Number.isFinite(maxListItems) && maxListItems > 0 ? { max: maxListItems } : undefined,
      ).optional(),
      reviewActivities: reviewActivitiesSchema,
      fundedResearch: fundedResearchSchema,
      communityActivities: arrayField(
        "الأنشطة المجتمعية",
        undefined,
        communityActivitySchema,
        Number.isFinite(maxListItems) && maxListItems > 0 ? { max: maxListItems } : undefined,
      ).optional(),
      administrativePositions: arrayField(
        "المناصب الإدارية",
        undefined,
        z.object({
          _id: objectIdField("معرّف العنصر").optional(),
          title: arrayField("المنصب", undefined, textField("المنصب", 255)).optional(),
          file: optionalFile("ملف المنصب"),
        }),
      ).optional(),
    })
    .optional();

  const createGeneralApplicationSchema = z.object({
    awardId: objectIdField("معرّف الجائزة"),
    status: statusSchema.optional().default("draft"),
    internationalPublishing: internationalPublishingSchema,
    researches: researchesArray(researchEntryCreateSchema, "الأبحاث").optional().default([]),
    scientificActivity: scientificActivitySchema,
  });

  const updateGeneralApplicationSchema = z.object({
    status: statusSchema.optional(),
    internationalPublishing: internationalPublishingSchema,
    researches: researchesArray(researchEntryUpdateSchema, "الأبحاث").optional(),
    scientificActivity: scientificActivitySchema,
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
      (ids) => new Set(ids.map((id) => String(id).toLowerCase())).size === ids.length,
      { error: "يُرجى عدم اختيار المحكّم نفسه أكثر من مرة." },
    ),
  });

  const updateGeneralApplicationStatusSchema = z.object({
    status: applicationStatusEnum(REVIEW_STATUSES),
  });

  const assignGeneralJudgersSchema = buildAssignJudgersSchema(JUDGES_COUNT + 1);

  // أقصى عدد محكّمين يُحسب من الطلب نفسه: أربعة فقط عند تأهّل المحكّم الرابع
  // أو الإبقاء على رابع موجود، وإلا ثلاثة — نفس شرط الـcontroller.
  const assignGeneralJudgersSchemaFor = (req) =>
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
    createGeneralApplicationSchema,
    updateGeneralApplicationSchema,
    assignGeneralJudgersSchema,
    assignGeneralJudgersSchemaFor,
    updateGeneralApplicationStatusSchema,
    APPLICANT_STATUSES,
    REVIEW_STATUSES,
    QUARTILES,
    APPLICANT_ROLES,
    PUBLICATION_SCOPES,
  };
};

const buildStatusAwareValidators = ({ role = "applicant", maxListItems = 100 } = {}) => {
  const roleKey = generalStatusRoleOf(role);
  const statusValues = generalStatusValuesForRole(role);
  const roleStatusSchema = z.any().optional();

  const strict = buildApplicationValidators({
    strictResearch: true,
    statusSchema: roleStatusSchema,
    maxListItems,
  });
  const lenient = buildApplicationValidators({
    strictResearch: false,
    statusSchema: roleStatusSchema,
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
    isRecord(value) && Array.isArray(value.researches);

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
    if (from !== undefined && status !== from && !canTransitionGeneralStatus(role, from, status)) {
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
    createGeneralApplicationSchema: statusAware(
      lenient.createGeneralApplicationSchema,
      strict.createGeneralApplicationSchema,
      { creating: true },
    ),
    updateGeneralApplicationSchema: statusAware(
      lenient.updateGeneralApplicationSchema,
      strict.updateGeneralApplicationSchema,
    ),
  };
};

module.exports = {
  buildApplicationValidators,
  buildStatusAwareValidators,
  QUARTILES,
  APPLICANT_ROLES,
  PUBLICATION_SCOPES,
};
