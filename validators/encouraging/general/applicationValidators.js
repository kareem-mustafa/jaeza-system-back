// مخططات Zod لطلبات جائزة الجامعة للتشجيعية — القطاع العلمي (استمارة Z1).
// نفس بنية مخططات القطاع الإنساني: مسودة متسامحة + تقديم صارم، والحالة تُفحص حسب الدور.

const { z } = require("zod");
const {
  enumOf,
  textField,
  boolField,
  numberField,
  arrayField,
  objectIdField,
  optionalUrl,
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
} = require("../../../utils/encouraging/general/applicationStatus");
const {
  ADMINISTRATIVE_POSITIONS,
} = require("../../../utils/encouraging/general/communityActivities");
const {
  normalizeApplicantRole,
  normalizeQuartile,
} = require("../../../utils/encouraging/general/researchEnums");
const config = require("../../../utils/encouraging/general/scoringConfig");

const APPLICANT_STATUSES = [STATUS.DRAFT, STATUS.PENDING];
const REVIEW_STATUSES = GENERAL_AWARD_CHANGEABLE_STATUSES;

const QUARTILES = config.enums.quartiles;
const APPLICANT_ROLES = config.enums.applicantRoles;
// أسماء عربية لعرض دور الباحث في رسائل التحقق (القيم نفسها تبقى إنجليزية في البيانات).
const APPLICANT_ROLE_LABELS = {
  first_author: "باحث أول",
  corresponding_author: "باحث مراسل",
  other: "مشارك",
};
const PUBLICATION_SCOPES = config.enums.publicationScopes;

/**
 * يبني مخططات الحقول. strictResearch=false للمسودة (كل شيء اختياري)،
 * وstrictResearch=true للتقديم (حقول بطاقة البحث والأقسام مطلوبة).
 */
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

  const attachmentsSchema = z
    .record(z.string(), z.string(), {
      error: "يُرجى إرسال المرفقات مع تحديد اسم كل مرفق ورابطه.",
    })
    .optional();

  const optionalFile = (label) => textField(label, 500).optional();

  /* ───── أ) النشر العلمي الدولي ───── */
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
      scopusUrl: strictResearch
        ? z
            .string({ error: "يُرجى إدخال رابط ملف Scopus." })
            .trim()
            .min(1, { error: "يُرجى إدخال رابط ملف Scopus.", abort: true })
            .refine((value) => /^https?:\/\/\S+$/i.test(value), {
              error: "يُرجى إدخال رابط ملف Scopus كرابط كامل يبدأ بـ http:// أو https://.",
            })
        : optionalUrl("رابط ملف Scopus"),
      pdf: optionalFile("ملف إثبات Scopus"),
      image: optionalFile("صورة إثبات Scopus"),
    })
    .optional();

  /* ───── ب) الأبحاث: قسم مستقل، 6 أبحاث كحد أقصى ───── */
  const researchEntryBase = z.object({
    title: reqText("عنوان البحث", 500),
    journalName: reqText("اسم المجلة", 500),
    publicationYear: reqNumber("سنة النشر", {
      min: 1900,
      max: 2100,
      int: true,
      minMsg: "سنة النشر أقل من الحد الأدنى المسموح (1900).",
      maxMsg: "سنة النشر أكبر من الحد الأقصى المسموح (2100).",
    }),
    quartile: z.preprocess(normalizeQuartile, reqEnum(QUARTILES, "الربع (Quartile)")),
    applicantRole: z.preprocess(
      normalizeApplicantRole,
      z.enum(APPLICANT_ROLES, {
          error: (issue) =>
            issue?.input === undefined || String(issue?.input).trim() === ""
              ? "يُرجى اختيار دور الباحث."
              : "يُرجى اختيار دور الباحث من القيم المتاحة: " +
                APPLICANT_ROLES.map((value) => APPLICANT_ROLE_LABELS[value] || value).join("، ") +
                ".",
        }),
    ),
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

  /* ───── ج) النشاط العلمي ───── */
  const itemFlag = (withIssuingBody = false) =>
    z
      .object({
        _id: objectIdField("معرّف العنصر").optional(),
        active: boolField("حالة التفعيل").optional(),
        count: numberField("العدد", undefined, {
          min: 0,
          minMsg: "يُرجى إدخال العدد بقيمة غير سالبة.",
        }).optional(),
        ...(withIssuingBody
          ? { issuingBody: textField("اسم الجهة المانحة للبراءة", 255).optional() }
          : {}),
        pdf: optionalFile("ملف العنصر"),
        image: optionalFile("صورة العنصر"),
      })
      .optional();

  const scopeSchema = (children) =>
    z.object({ active: boolField("حالة التفعيل").optional(), ...children }).optional();

  const awardsGrantsPatentsSchema = z
    .object({
      isGlobal: scopeSchema({
        award: itemFlag(),
        grants: itemFlag(),
        patents: itemFlag(true),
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
      isOrganizing: itemFlag(),
    })
    .optional();

  const thesisSupervisionSchema = z.object({ isSupervised: itemFlag() }).optional();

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
    })
    .optional();

  const publicationEntrySchema = z.object({
    _id: objectIdField("معرّف العنصر").optional(),
    scope: enumOf(PUBLICATION_SCOPES, "نوع النشر").optional(),
    link: optionalUrl("الرابط"),
    publishingHousesName: textField("اسم دار النشر", 255).optional(),
    publisherName: textField("اسم الناشر", 255).optional(),
    publishYear: numberField("سنة النشر", undefined, {
      min: 1900,
      max: 2100,
    }).optional(),
    pdf: optionalFile("ملف المؤلفات العلمية"),
    image: optionalFile("صورة المؤلفات العلمية"),
  });

  const communityActivityEntrySchema = z.object({
    _id: objectIdField("معرّف العنصر").optional(),
    title: arrayField("نوع النشاط", undefined, textField("عنوان النشاط", 255)).optional(),
    administrativePosition: enumOf(ADMINISTRATIVE_POSITIONS, "المنصب الإداري").optional(),
    count: numberField("العدد", undefined, {
      min: 0,
      minMsg: "يُرجى إدخال العدد بقيمة غير سالبة.",
    }).optional(),
    pdf: optionalFile("ملف النشاط"),
    image: optionalFile("صورة النشاط"),
  });

  // البند المدموج (مؤلفات + إشراف + تحكيم) — الموقع الأساسي في الـpayload
  const academicActivitiesSchema = z
    .object({
      thesisSupervision: thesisSupervisionSchema,
      publishedWorks: arrayField(
        "المؤلفات العلمية",
        undefined,
        publicationEntrySchema,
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
        publicationEntrySchema,
        Number.isFinite(maxListItems) && maxListItems > 0 ? { max: maxListItems } : undefined,
      ).optional(),
      reviewActivities: reviewActivitiesSchema,
      fundedResearch: fundedResearchSchema,
      communityActivities: arrayField(
        "الأنشطة المجتمعية",
        undefined,
        communityActivityEntrySchema,
        Number.isFinite(maxListItems) && maxListItems > 0 ? { max: maxListItems } : undefined,
      ).optional(),
      administrativePositions: arrayField(
        "المناصب الإدارية",
        undefined,
        z.object({
          _id: objectIdField("معرّف العنصر").optional(),
          title: arrayField("المنصب", undefined, textField("المنصب", 255)).optional(),
          pdf: optionalFile("ملف المنصب"),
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

  const assignGeneralJudgersSchema = z.object({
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
      (ids) => new Set(ids.map((id) => String(id).toLowerCase())).size === ids.length,
      { error: "يُرجى عدم اختيار المحكّم نفسه أكثر من مرة." },
    ),
    reason: textField("سبب استبدال المحكّم", 500).optional(),
  });

  const updateGeneralApplicationStatusSchema = z.object({
    status: applicationStatusEnum(REVIEW_STATUSES),
    reason: reasonSchema,
  });

  return {
    createGeneralApplicationSchema,
    updateGeneralApplicationSchema,
    assignGeneralJudgersSchema,
    updateGeneralApplicationStatusSchema,
    APPLICANT_STATUSES,
    REVIEW_STATUSES,
    QUARTILES,
    APPLICANT_ROLES,
    PUBLICATION_SCOPES,
  };
};

/**
 * المسودة حرة والتقديم صارم. الحالة تُفحص من req.user (عبر الدور) لا من body.
 */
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

  // المسودة تقبل النصوص الفارغة في أي حقل (حقل لم يُملأ بعد)؛ التقديم لا يفعل ذلك.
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
