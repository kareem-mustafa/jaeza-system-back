// مخططات Zod لطلبات جائزة التقديرية — القطاع العلمي (استمارة 21).
// نفس بنية وأسلوب القطاع الإنساني (validators/appreciation/human/applicationValidators.js):
// المسودة حرة بالكامل والتقديم صارم — بلا قسم أبحاث وبلا مؤلفين.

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
} = require("../../../utils/appreciation/general/applicationStatus");
const {
  ADMINISTRATIVE_POSITIONS,
  COMMUNITY_ACTIVITY_TITLE_ENUM,
} = require("../../../utils/appreciation/general/communityActivities");
const {
  AWARDS_SCOPE_VALUES,
  AWARDS_KIND_VALUES,
} = require("../../../subschemas/appreciation/general/awardsGrantsPatentsEntry");
const {
  SCIENTIFIC_BODY_TYPE_VALUES,
} = require("../../../subschemas/appreciation/general/scientificBodyMembershipEntry");
const {
  CONFERENCE_TYPE_VALUES,
} = require("../../../subschemas/appreciation/general/conferenceParticipationEntry");
const {
  THESIS_DEGREE_VALUES,
} = require("../../../subschemas/appreciation/general/thesisSupervisionEntry");
const {
  PUBLICATION_SCOPE_VALUES,
} = require("../../../subschemas/appreciation/general/publicationEntry");
const {
  REVIEW_TYPE_VALUES,
} = require("../../../subschemas/appreciation/general/reviewActivitiesEntry");
const {
  FUNDED_ROLE_VALUES,
} = require("../../../subschemas/appreciation/general/fundedResearchEntry");

const APPLICANT_STATUSES = [STATUS.DRAFT, STATUS.PENDING];
const REVIEW_STATUSES = GENERAL_AWARD_CHANGEABLE_STATUSES;

const MAX_LIST_ITEMS = 100;

const buildApplicationValidators = ({
  statusSchema = applicationStatusEnum(APPLICANT_STATUSES),
  normalizeFrontendInputs = false,
  maxListItems = MAX_LIST_ITEMS,
} = {}) => {
  const listOpts = () => ({ max: maxListItems, maxMsg: `يُرجى ألا يزيد عدد العناصر عن ${maxListItems}.` });

  const attachmentsSchema = z
    .record(z.string(), z.string(), {
      error: "يُرجى إرسال المرفقات مع تحديد اسم كل مرفق ورابطه.",
    })
    .optional();

  const pdfField = textField("ملف الإثبات", 500).optional();
  const imageField = textField("صورة الإثبات", 500).optional();

  // أ) النشر العلمي الدولي: H-index + الاستشهادات (أعداد صحيحة) + موقع Scopus وإثباته.
  const internationalPublishingSchema = z
    .object({
      hIndex: numberField("عدد H-index", undefined, {
        min: 0,
        int: true,
        minMsg: "يُرجى إدخال عدد H-index بقيمة غير سالبة.",
      }).optional(),
      citations: numberField("عدد الاستشهادات Citations", undefined, {
        min: 0,
        int: true,
        minMsg: "يُرجى إدخال عدد الاستشهادات بقيمة غير سالبة.",
      }).optional(),
      scopusUrl: optionalUrl("رابط موقع Scopus"),
      pdf: pdfField,
      image: imageField,
    })
    .optional();

  // ب-1 الجوائز والمنح وبراءات الاختراع: نطاق + نوع + جهة الإصدار (لبراءات الاختراع).
  const awardsGrantsPatentsEntrySchema = z.object({
    _id: objectIdField("معرّف العنصر").optional(),
    scope: enumOf(AWARDS_SCOPE_VALUES, "نطاق الجائزة أو المنحة").optional(),
    kind: enumOf(AWARDS_KIND_VALUES, "نوع الجائزة").optional(),
    issuingBody: textField("الجهة الصادرة", 500).optional(),
    pdf: pdfField,
    image: imageField,
  });

  const scientificBodyMembershipEntrySchema = z.object({
    _id: objectIdField("معرّف العنصر").optional(),
    type: enumOf(SCIENTIFIC_BODY_TYPE_VALUES, "نوع العضوية").optional(),
    pdf: pdfField,
    image: imageField,
  });

  const conferenceParticipationEntrySchema = z.object({
    _id: objectIdField("معرّف العنصر").optional(),
    type: enumOf(CONFERENCE_TYPE_VALUES, "نوع المشاركة").optional(),
    pdf: pdfField,
    image: imageField,
  });

  const thesisSupervisionEntrySchema = z.object({
    _id: objectIdField("معرّف العنصر").optional(),
    degree: enumOf(THESIS_DEGREE_VALUES, "درجة الرسالة").optional(),
    thesesCount: numberField("عدد الرسائل", undefined, {
      min: 1,
      minMsg: "يُرجى إدخال عدد الرسائل بقيمة لا تقل عن 1.",
    }).optional(),
    pdf: pdfField,
    image: imageField,
  });

  const publicationEntrySchema = z.object({
    _id: objectIdField("معرّف العنصر").optional(),
    scope: enumOf(PUBLICATION_SCOPE_VALUES, "نوع النشر").optional(),
    link: optionalUrl("الرابط"),
    publishingHousesName: textField("اسم دار النشر", 255).optional(),
    publisherName: textField("اسم الناشر", 255).optional(),
    publishYear: numberField("سنة النشر", undefined, {
      min: 1900,
      max: 2100,
    }).optional(),
    pdf: pdfField,
    image: imageField,
  });

  const reviewActivitiesEntrySchema = z.object({
    _id: objectIdField("معرّف العنصر").optional(),
    type: enumOf(REVIEW_TYPE_VALUES, "نوع التحكيم").optional(),
    pdf: pdfField,
    image: imageField,
  });

  const fundedResearchEntrySchema = z.object({
    _id: objectIdField("معرّف العنصر").optional(),
    role: enumOf(FUNDED_ROLE_VALUES, "دور المشروع البحثي").optional(),
    pdf: pdfField,
    image: imageField,
  });

  const communityActivityEntrySchema = z.object({
    _id: objectIdField("معرّف العنصر").optional(),
    title: arrayField(
      "نوع النشاط",
      undefined,
      enumOf(COMMUNITY_ACTIVITY_TITLE_ENUM, "نوع النشاط"),
      listOpts(),
    ).optional(),
    count: numberField("العدد", undefined, {
      min: 0,
      minMsg: "يُرجى إدخال العدد بقيمة غير سالبة.",
    }).optional(),
    pdf: pdfField,
    image: imageField,
  });

  const administrativePositionEntrySchema = z.object({
    _id: objectIdField("معرّف العنصر").optional(),
    title: arrayField(
      "المنصب الإداري",
      undefined,
      enumOf(ADMINISTRATIVE_POSITIONS, "المنصب الإداري"),
      listOpts(),
    ).optional(),
    pdf: pdfField,
    image: imageField,
  });

  const scientificActivitySchema = z
    .object({
      awardsGrantsPatents: arrayField(
        "الجوائز والمنح وبراءات الاختراع",
        undefined,
        awardsGrantsPatentsEntrySchema,
        listOpts(),
      ).optional(),
      scientificBodyMembership: arrayField(
        "الانضمام لهيئات النشر أو العضوية في الجمعيات العلمية",
        undefined,
        scientificBodyMembershipEntrySchema,
        listOpts(),
      ).optional(),
      conferenceParticipation: arrayField(
        "المشاركة في المؤتمرات وورش العمل",
        undefined,
        conferenceParticipationEntrySchema,
        listOpts(),
      ).optional(),
      thesisSupervision: arrayField(
        "الإشراف على الرسائل العلمية",
        undefined,
        thesisSupervisionEntrySchema,
        listOpts(),
      ).optional(),
      publishedWorks: arrayField(
        "المؤلفات العلمية",
        undefined,
        publicationEntrySchema,
        listOpts(),
      ).optional(),
      reviewActivities: arrayField(
        "التحكيم العلمي",
        undefined,
        reviewActivitiesEntrySchema,
        listOpts(),
      ).optional(),
      fundedResearch: arrayField(
        "المشروعات البحثية الممولة والمعامل والمراكز البحثية",
        undefined,
        fundedResearchEntrySchema,
        listOpts(),
      ).optional(),
      communityActivities: arrayField(
        "الأنشطة المجتمعية",
        undefined,
        communityActivityEntrySchema,
        listOpts(),
      ).optional(),
      administrativePositions: arrayField(
        "المناصب الإدارية",
        undefined,
        administrativePositionEntrySchema,
        listOpts(),
      ).optional(),
    })
    .optional();

  const createGeneralApplicationSchema = z.object({
    awardId: objectIdField("معرّف الجائزة"),
    status: statusSchema.optional().default("draft"),
    internationalPublishing: internationalPublishingSchema,
    scientificActivity: scientificActivitySchema,
  });

  const updateGeneralApplicationSchema = z.object({
    status: statusSchema.optional(),
    internationalPublishing: internationalPublishingSchema,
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
      (ids) =>
        new Set(ids.map((id) => String(id).toLowerCase())).size === ids.length,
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
  };
};

/**
 * المسودة حرة بالكامل، والتقديم (status = pending) هو الذي يطبّق كل القواعد.
 * الحالة تُفحَص هنا حسب دور المتصل (من req.user لا من body)، وكذلك الانتقال من حالة لأخرى.
 */
const buildStatusAwareValidators = ({
  role = "applicant",
  maxListItems = MAX_LIST_ITEMS,
} = {}) => {
  const roleKey = generalStatusRoleOf(role);
  const statusValues = generalStatusValuesForRole(role);
  // الحالة تُفحَص في الغلاف حسب الدور، فلا تُكرَّر في مخططات الحقول.
  const roleStatusSchema = z.any().optional();

  const strict = buildApplicationValidators({
    statusSchema: roleStatusSchema,
    normalizeFrontendInputs: true,
    maxListItems,
  });
  const lenient = buildApplicationValidators({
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

  // التقديم صارم للمتقدّم، وللحكّم/الإدارة على تعديلاتهم المعتادة لا صرامة.
  const needsStrict = (value, creating) => {
    const finalStatus =
      targetStatus(value, creating) ??
      existingStatus(value) ??
      (creating ? STATUS.DRAFT : undefined);
    if (roleKey === "applicant") return finalStatus === STATUS.PENDING;
    return false;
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
        const strictMode = needsStrict(value, creating);
        const result = (strictMode ? submitSchema : draftSchema).safeParse(
          schemaInput(value, creating, strictMode),
        );
        if (!result.success) {
          for (const issue of result.error.issues) ctx.addIssue(issue);
        }
      })
      .transform((value) => {
        const strictMode = needsStrict(value, creating);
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
};
