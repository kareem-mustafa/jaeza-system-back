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
} = require("../zodMessages");
const {
  STATUS,
  SUPERIORITY_CHANGEABLE_STATUSES,
  JUDGES_COUNT,
} = require("../../utils/applicationStatus");
const {
  APPRECIATION_COMMUNITY_ACTIVITY_TITLES,
} = require("../../utils/appreciation/general/communityActivities");
const { ADMINISTRATIVE_POSITIONS } = require("../../utils/communityActivities");

const APPLICANT_STATUSES = [STATUS.DRAFT, STATUS.PENDING];
const REVIEW_STATUSES = SUPERIORITY_CHANGEABLE_STATUSES;

/* نسخة التقديرية من validators/superiority/generalApplicationValidators.js
 * بدون أبحاث علمية (لا تظهر في استمارة التقديرية)، ومع:
 * - enum عناوين الأنشطة المجتمعية الخاص بالتقديرية
 * - enum المناصب الإدارية
 * - isPromotionCommittee في التحكيم
 * - إلزام ملف الإثبات (pdf) للأنشطة والمناصب عند التقديم (status = pending) */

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
      active: boolField("حالة التفعيل").optional(),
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
  z.object({ active: boolField("حالة التفعيل").optional(), ...children }).optional();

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

/* التحكيم بنسخة التقديرية: فيه isPromotionCommittee (لجان الترقيات) */
const reviewActivitiesSchema = z
  .object({
    isInternational: itemFlag(),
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
});

/* عنصر النشاط المجتمعي: العناوين من قائمة التقديرية فقط */
const communityActivityEntrySchema = z.object({
  _id: objectIdField("معرّف العنصر").optional(),
  title: arrayField(
    "نوع النشاط",
    undefined,
    enumOf(APPRECIATION_COMMUNITY_ACTIVITY_TITLES, "نوع النشاط"),
  ).optional(),
  count: numberField("العدد", undefined, {
    min: 0,
    minMsg: "يُرجى إدخال العدد بقيمة غير سالبة.",
  }).optional(),
  pdf: textField("ملف النشاط", 500).optional(),
});

/* المناصب الإدارية: العناوين من قائمة المناصب فقط */
const administrativePositionEntrySchema = z.object({
  _id: objectIdField("معرّف العنصر").optional(),
  title: arrayField(
    "المنصب",
    undefined,
    enumOf(ADMINISTRATIVE_POSITIONS, "المنصب"),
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
      administrativePositionEntrySchema,
      { max: 100 },
    ).optional(),
  })
  .optional();

/* ملف الإثبات إلزامي للأنشطة المجتمعية والمناصب الإدارية عند التقديم
 * (تظل المسودة حرّة — نفس فلسفة التفوق: الإلزام وقت التقديم) */
const requireProofsOnSubmit = (data, ctx) => {
  if (data.status !== STATUS.PENDING) return;
  const sa = data.scientificActivity || {};
  (sa.administrativePositions || []).forEach((entry, i) => {
    if (!entry?.pdf) {
      ctx.addIssue({
        code: "custom",
        message: "يُرجى إرفاق ملف إثبات المنصب الإداري عند تقديم الطلب.",
        path: ["scientificActivity", "administrativePositions", i, "pdf"],
      });
    }
  });
  (sa.communityActivities || []).forEach((entry, i) => {
    if (!entry?.pdf) {
      ctx.addIssue({
        code: "custom",
        message: "يُرجى إرفاق ملف إثبات النشاط المجتمعي عند تقديم الطلب.",
        path: ["scientificActivity", "communityActivities", i, "pdf"],
      });
    }
  });
};

const createAppreciationApplicationSchema = z
  .object({
    awardId: objectIdField("معرّف الجائزة"),
    status: applicationStatusEnum(APPLICANT_STATUSES).optional().default("draft"),
    internationalPublishing: internationalPublishingSchema,
    scientificActivity: scientificActivitySchema,
  })
  .superRefine(requireProofsOnSubmit);

const updateAppreciationApplicationSchema = z
  .object({
    status: applicationStatusEnum(APPLICANT_STATUSES).optional(),
    internationalPublishing: internationalPublishingSchema,
    scientificActivity: scientificActivitySchema,
  })
  .superRefine(requireProofsOnSubmit);

/* من محكّم واحد إلى JUDGES_COUNT محكّمين */
const assignAppreciationJudgersSchema = z.object({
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

const updateAppreciationApplicationStatusSchema = z.object({
  status: applicationStatusEnum(REVIEW_STATUSES),
  reason: reasonSchema,
});

module.exports = {
  createAppreciationApplicationSchema,
  updateAppreciationApplicationSchema,
  assignAppreciationJudgersSchema,
  updateAppreciationApplicationStatusSchema,
  APPLICANT_STATUSES,
  REVIEW_STATUSES,
};
