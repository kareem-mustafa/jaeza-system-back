const Application = require("../../../models/superiority/general/application");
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
} = require("../../../utils/superiority/general/status");
const {
  ADMINISTRATIVE_POSITIONS,
  COMMUNITY_ACTIVITY_TITLE_ENUM,
  normalizeCommunityAndPositions,
} = require("../../../utils/superiority/general/references");
const {
  normalizeResearcherRole,
  normalizeQuartile,
} = require("../../../utils/superiority/general/research");
const config = require("../../../utils/superiority/general/scoring");

const APPLICANT_STATUSES = [STATUS.DRAFT, STATUS.PENDING];
const REVIEW_STATUSES = GENERAL_AWARD_CHANGEABLE_STATUSES;

const QUARTILES = config.enums.quartiles;
const APPLICANT_ROLES = config.enums.applicantRoles;

const RESEARCHER_ROLE_LABELS = {
  first_author: "باحث وحيد",
  corresponding_author: "باحث مراسل",
  other: "باحث مشارك",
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
        ? z.enum(APPLICANT_ROLES, {
            error: (issue) =>
              issue?.input === undefined || String(issue?.input).trim() === ""
                ? "يُرجى اختيار دور الباحث."
                : "يُرجى اختيار دور الباحث من القيم المتاحة: " +
                  APPLICANT_ROLES.map((value) => RESEARCHER_ROLE_LABELS[value] || value).join("، ") +
                  ".",
          })
        : z.enum(APPLICANT_ROLES, {
            error: (issue) =>
              issue?.input === undefined || String(issue?.input).trim() === ""
                ? "يُرجى اختيار دور الباحث."
                : "يُرجى اختيار دور الباحث من القيم المتاحة: " +
                  APPLICANT_ROLES.map((value) => RESEARCHER_ROLE_LABELS[value] || value).join("، ") +
                  ".",
          }).optional(),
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

  const internationalResearchArray = (entrySchema, label) =>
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
        award: itemFlag(12),
        grants: itemFlag(12),
        patents: itemFlag(12),
      }),
      isRegional: scopeSchema({ award: itemFlag(12), grants: itemFlag(12) }),
      isLocal: scopeSchema({ award: itemFlag(12) }),
    })
    .optional();

  const scientificBodyMembershipSchema = z
    .object({
      isInternational: itemFlag(8),
      isSpecial: itemFlag(8),
      isLocal: itemFlag(8),
    })
    .optional();

  const conferenceParticipationSchema = z
    .object({
      isInternationalConference: itemFlag(8),
      isLocalConference: itemFlag(8),
      isOrganizing: itemFlag(8),
    })
    .optional();

  const thesisSupervisionSchema = z.object({ isSupervised: itemFlag(12) }).optional();

  const reviewActivitiesSchema = z
    .object({
      isInternational: itemFlag(6),
      isThesis: itemFlag(6),
      isBook: itemFlag(6),
    })
    .optional();

  const fundedResearchSchema = z
    .object({
      isMain: itemFlag(12),
      isParticipant: itemFlag(12),
      isCenterOrLab: itemFlag(12),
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
      max: 10,
      minMsg: "يُرجى إدخال العدد بقيمة غير سالبة.",
      maxMsg: "يُرجى ألا يزيد العدد عن 10.",
    }).optional(),
    // صف قديم: المنصب الحقيقي محفوظ هنا — يُرحَّل للمناصب الإدارية في التحويل أدناه.
    administrativePosition: textField("المنصب الإداري", 255).optional(),
    file: optionalFile("ملف النشاط"),
  });

  const administrativePositionSchema = z.object({
    _id: objectIdField("معرّف العنصر").optional(),
    title: arrayField(
      "المنصب الإداري",
      undefined,
      enumOf(ADMINISTRATIVE_POSITIONS, "المنصب الإداري"),
    ).optional(),
    file: optionalFile("ملف المنصب"),
  });

  const scientificActivityBaseSchema = z
    .object({
      awardsGrantsPatents: awardsGrantsPatentsSchema,
      scientificBodyMembership: scientificBodyMembershipSchema,
      conferenceParticipation: conferenceParticipationSchema,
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
        administrativePositionSchema,
      ).optional(),
    });

  // (ب-6) توحيد قبل التحقق: أسماء الأنشطة القديمة ← المعياري، وصفوف «مناصب إدارية»
  // القديمة داخل الأنشطة المجتمعية ← المناصب الإدارية (بنفس الملف) — بلا أي تعارض
  // بين ما تعرضه الواجهة وما يقبله الباك عند الإرسال أو الاستدعاء.
  const scientificActivitySchema = z
    .preprocess(
      (value) =>
        value && typeof value === "object" && !Array.isArray(value)
          ? normalizeCommunityAndPositions(value)
          : value,
      scientificActivityBaseSchema,
    )
    .optional();

  const createGeneralApplicationSchema = z.object({
    awardId: objectIdField("معرّف الجائزة"),
    status: statusSchema.optional().default("draft"),
    internationalPublishing: internationalPublishingSchema,
    internationalResearchEvaluation: internationalResearchArray(researchEntryCreateSchema, "الأبحاث").optional().default([]),
    scientificActivity: scientificActivitySchema,
  });

  const updateGeneralApplicationSchema = z.object({
    status: statusSchema.optional(),
    internationalPublishing: internationalPublishingSchema,
    internationalResearchEvaluation: internationalResearchArray(researchEntryUpdateSchema, "الأبحاث").optional(),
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
  // نُرجع schema متزامنًا لأن validate() يستدعي safeParseAsync مباشرة،
  // ونُجري قراءة الطلب داخل async refinement.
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
    isRecord(value) && Array.isArray(value.internationalResearchEvaluation);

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
