// قواعد استمارة جائزة التشجيعية — القطاع العلمي (استمارة Z1).
// مفتاح الاستجابة: encouraging في GET /api/config/form-rules
// وكل السقوف والتلميحات تأتي من scoringConfig (مصدر واحد).

const {
  ADMINISTRATIVE_POSITIONS,
  ADMINISTRATIVE_POSITION_PARENT,
  COMMUNITY_ACTIVITY_TITLES,
} = require("../../utils/encouraging/general/communityActivities");
const config = require("../../utils/encouraging/general/scoringConfig");

const VALIDATION_MODES = {
  draft: {
    key: "draft",
    label: "حفظ كمسودة",
    description: "المسودة تقبل بيانات ناقصة، لكن يجب أن تكون الصيغة صحيحة (رقم، تاريخ، رابط).",
    requireRequiredFields: false,
    enforceFormats: true,
    enforceRanges: true,
    requireFiles: false,
  },
  submit: {
    key: "submit",
    label: "تقديم الطلب",
    description: "التقديم يشغّل كل القواعد: الحقول المطلوبة، والصيغ الصحيحة، والحدود، وملفات الإثبات.",
    requireRequiredFields: true,
    enforceFormats: true,
    enforceRanges: true,
    requireFiles: true,
  },
};

/* ملفات إثبات العناصر الإلزامية عند التقديم (لا عناصر إلزامية في هذه الاستمارة) */
const GENERAL_REQUIRED_ITEM_FILES = [];

const fileHint = "يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.";

const fileField = (label) => ({
  type: "file",
  label,
  hint: fileHint,
  messages: {
    required: `${label} مطلوب`,
    fileType: `${label} غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG`,
    fileSize: `حجم ${label} أكبر من المسموح (100 ميجابايت كحد أقصى)`,
  },
});

const textField = (label, maxLength, requiredOnSubmit = false) => ({
  type: "text",
  label,
  maxLength,
  requiredOnSubmit,
  messages: {
    required: `${label} مطلوب`,
    maxLength: `${label} طويل جدًا، الحد الأقصى ${maxLength} حرف`,
    type: `${label} يجب أن يكون نصًا`,
  },
});

const numberField = (label, { min, max, integer = false, hint } = {}) => ({
  type: "number",
  label,
  ...(min !== undefined ? { min } : {}),
  ...(max !== undefined ? { max } : {}),
  ...(integer ? { integer: true } : {}),
  ...(hint ? { hint } : {}),
  messages: {
    required: `${label} مطلوب`,
    ...(min !== undefined ? { min: `${label} أقل من الحد الأدنى المسموح (${min})` } : {}),
    ...(max !== undefined ? { max: `${label} أكبر من الحد الأقصى المسموح (${max})` } : {}),
    type: `${label} يجب أن يكون رقمًا`,
    ...(integer ? { integer: `${label} يجب أن يكون رقمًا صحيحًا دون كسور` } : {}),
  },
});

const enumField = (label, values, hint) => ({
  type: "enum",
  label,
  allowedValues: values,
  ...(hint ? { hint } : {}),
  messages: {
    required: `${label} مطلوب`,
    allowedValues: `${label} غير صالح، القيم المسموحة: ${values.join("، ")}`,
  },
});

/* بند مفعّل: active + ملف إثبات (ونصّ الجهة في براءات الاختراع) */
const itemFlagFields = (label, { withIssuingBody = false } = {}) => ({
  active: {
    type: "boolean",
    label: `${label} — مفعّل`,
    hint: "يُرجى تفعيل الخيار إن كان ينطبق عليك.",
    messages: { required: "مفعّل مطلوب" },
  },
  ...(withIssuingBody
    ? {
        issuingBody: {
          ...textField("اسم الجهة التي تم إجراء البراءة بها", 255, true),
          hint: "تُستبعد براءات الاختراع إذا لم يُذكر اسم الجهة.",
        },
      }
    : {}),
  count: numberField("العدد", { min: 0, integer: true }),
  pdf: fileField("ملف الإثبات"),
  image: fileField("صورة الإثبات"),
});

const awardsGrantsPatentsFields = {
  isGlobal: {
    type: "object",
    label: "جوائز ومنح وبراءات عالمية (درجتان)",
    fields: {
      active: { type: "boolean", label: "مفعّل" },
      award: { type: "object", label: "جوائز عالمية", fields: itemFlagFields("جائزة عالمية") },
      grants: { type: "object", label: "منح عالمية", fields: itemFlagFields("منحة عالمية") },
      patents: {
        type: "object",
        label: "براءات اختراع عالمية",
        fields: itemFlagFields("براءة اختراع", { withIssuingBody: true }),
      },
    },
  },
  isRegional: {
    type: "object",
    label: "جوائز ومنح إقليمية (درجة واحدة)",
    fields: {
      active: { type: "boolean", label: "مفعّل" },
      award: { type: "object", label: "جوائز إقليمية", fields: itemFlagFields("جائزة إقليمية") },
      grants: { type: "object", label: "منح إقليمية", fields: itemFlagFields("منحة إقليمية") },
    },
  },
  isLocal: {
    type: "object",
    label: "جوائز محلية (نصف درجة)",
    fields: {
      active: { type: "boolean", label: "مفعّل" },
      award: { type: "object", label: "جوائز محلية", fields: itemFlagFields("جائزة محلية") },
    },
  },
};

const scientificActivityFields = {
  awardsGrantsPatents: {
    type: "object",
    label: config.activityItemOf("awardsGrantsPatents").label,
    hint: config.activityItemOf("awardsGrantsPatents").hint,
    fields: awardsGrantsPatentsFields,
  },
  scientificBodyMembership: {
    type: "object",
    label: config.activityItemOf("scientificBodyMembership").label,
    hint: config.activityItemOf("scientificBodyMembership").hint,
    fields: {
      isInternational: {
        type: "object",
        label: "هيئة تحرير مجلة دولية في Scopus/WOS (درجة)",
        fields: itemFlagFields("هيئة تحرير دولية"),
      },
      isSpecial: {
        type: "object",
        label: "عضوية جمعية علمية متخصصة (نصف درجة)",
        fields: itemFlagFields("عضوية جمعية"),
      },
      isLocal: {
        type: "object",
        label: "هيئة تحرير مجلة علمية محلية (نصف درجة)",
        fields: itemFlagFields("هيئة تحرير محلية"),
      },
    },
  },
  conferenceParticipation: {
    type: "object",
    label: config.activityItemOf("conferenceParticipation").label,
    hint: config.activityItemOf("conferenceParticipation").hint,
    fields: {
      isInternationalConference: {
        type: "object",
        label: "حضور مؤتمر دولي (درجة)",
        fields: itemFlagFields("مؤتمر دولي"),
      },
      isLocalConference: {
        type: "object",
        label: "حضور مؤتمر محلي (نصف درجة)",
        fields: itemFlagFields("مؤتمر محلي"),
      },
      isOrganizing: {
        type: "object",
        label: "تنظيم مؤتمر/ورشة أو رئاسة جلسات (نصف درجة)",
        fields: itemFlagFields("تنظيم/رئاسة جلسات"),
      },
    },
  },
  academicActivities: {
    type: "object",
    label: config.activityItemOf("academicActivities").label,
    hint: config.activityItemOf("academicActivities").hint,
    fields: {
      thesisSupervision: {
        type: "object",
        label: "الإشراف على الرسائل العلمية (درجة لكل رسالتين)",
        fields: {
          isSupervised: {
            type: "object",
            label: "إشراف على رسائل ماجستير/دكتوراه",
            fields: itemFlagFields("إشراف على الرسائل"),
          },
        },
      },
      publishedWorks: {
        type: "array",
        label: "المؤلفات العلمية المنشورة بدور نشر دولية",
        hint: "كتاب دولي=2، كتاب محلي=1، فصل من كتاب=0.5، بحث مراجعة=0.5، مع مرفق PDF ورابط لكل مؤلف.",
        maxItems: 100,
        fields: {
          scope: enumField("نوع النشر", config.enums.publicationScopes),
          publishingHousesName: textField("اسم دار النشر", 255),
          publisherName: textField("اسم الناشر", 255),
          publishYear: numberField("سنة النشر", { min: 1900, max: 2100, integer: true }),
          link: {
            ...textField("الرابط", 2048),
            format: "url",
            pattern: "httpUrl",
            hint: "يُرجى إدخال رابط كامل يبدأ بـ http:// أو https://.",
            messages: {
              required: "الرابط مطلوب",
              maxLength: "الرابط طويل جدًا، الحد الأقصى 2048 حرف",
              pattern: "الرابط غير صالح، رابط كامل يبدأ بـ http:// أو https://",
            },
          },
          pdf: fileField("ملف الإثبات"),
          image: fileField("صورة الإثبات"),
        },
      },
      reviewActivities: {
        type: "object",
        label: "التحكيم للمجلات العلمية المفهرسة",
        hint: "نصف درجة لكل تحكيم في مجلة مفهرسة في Scopus أو WOS.",
        fields: {
          isInternational: {
            type: "object",
            label: "تحكيم مجلة مفهرسة في Scopus/WOS (نصف درجة)",
            fields: itemFlagFields("تحكيم مجلة دولية"),
          },
        },
      },
    },
  },
  fundedResearch: {
    type: "object",
    label: config.activityItemOf("fundedResearch").label,
    hint: config.activityItemOf("fundedResearch").hint,
    fields: {
      isMain: {
        type: "object",
        label: "باحث رئيسي في مشروع ممول (درجة)",
        fields: itemFlagFields("مشروع ممول — رئيسي"),
      },
      isParticipant: {
        type: "object",
        label: "مشارك في مشروع ممول (نصف درجة)",
        fields: itemFlagFields("مشروع ممول — مشارك"),
      },
      isCenterOrLab: {
        type: "object",
        label: "معمل/مركز بحثي متخصص (درجة)",
        fields: itemFlagFields("مركز أو معمل بحثي"),
      },
    },
  },
  communityActivities: {
    type: "array",
    label: config.activityItemOf("communityActivities").label,
    hint: config.activityItemOf("communityActivities").hint,
    maxItems: 100,
    fields: {
      title: {
        type: "array",
        label: "نوع النشاط",
        hint: "يُرجى اختيار نوع النشاط من القائمة.",
        items: { type: "string", allowedValues: COMMUNITY_ACTIVITY_TITLES },
        messages: { required: "نوع النشاط مطلوب" },
      },
      administrativePosition: {
        ...enumField("المنصب الإداري", ADMINISTRATIVE_POSITIONS),
        required: false,
        requiredWhen: { field: "title", includes: ADMINISTRATIVE_POSITION_PARENT },
      },
      count: numberField("العدد", { min: 0, integer: true }),
      pdf: fileField("ملف الإثبات"),
      image: fileField("صورة الإثبات"),
    },
  },
};

const encouraging = {
  key: "encouraging",
  title: "جائزة الجامعة التشجيعية (القطاع العلمي)",
  sector: "العلوم",
  maxEntries: config.maxResearches,
  totalScore: config.limits.finalScore,
  validationModes: VALIDATION_MODES,
  enums: {
    quartiles: config.enums.quartiles,
    quartileLabels: config.enums.quartileLabels,
    applicantRoles: config.enums.applicantRoles,
    applicantRoleLabels: config.enums.applicantRoleLabels,
    publicationScopes: config.enums.publicationScopes,
    publicationScopeLabels: config.enums.publicationScopeLabels,
    communityActivityTitles: COMMUNITY_ACTIVITY_TITLES,
    administrativePositions: ADMINISTRATIVE_POSITIONS,
    statusValues: config.enums.statusValues,
  },
  // سقوف البنود وتلميحاتها (أسس احتساب الدرجة) — نفس مصدر الاستمارة
  scoring: {
    sections: [
      {
        key: "scipScore",
        label: "أ) النشر العلمي الدولي",
        max: config.limits.scipScore,
        items: config.publicationItems.map((item) => ({
          key: item.key,
          path: `scipScore.${item.key}`,
          label: item.label,
          max: item.max,
          hint: item.hint,
        })),
      },
      {
        key: "internationalResearchEvaluationScore",
        label: "ب) التقييم العلمي للبحوث الدولية",
        max: config.limits.researchEvaluation,
        items: config.researchItems.map((item) => ({
          key: item.key,
          path: `internationalResearchEvaluationScore.${item.key}`,
          label: item.label,
          max: item.max,
          hint: item.hint,
        })),
      },
      {
        key: "scientificActivity",
        label: "ج) النشاط العلمي والمجتمعي",
        max: config.limits.activity.total,
        items: config.activityItems.map((item) => ({
          key: item.key,
          path: `scientificActivity.${item.key}`,
          label: item.label,
          max: item.max,
          hint: item.hint,
        })),
      },
    ],
    total: config.limits.finalScore,
  },
  fields: {
    awardId: {
      type: "objectId",
      label: "الجائزة",
      messages: {
        required: "الجائزة مطلوبة",
        pattern:
          "الجائزة غير صالحة، معرّف من 24 خانة (أرقام وحروف a-f) (مثال: 66a1b2c3d4e5f60718293a4b)",
      },
    },
    status: {
      type: "text",
      label: "حالة الطلب",
      allowedValues: config.enums.statusValues,
      messages: {
        required: "حالة الطلب مطلوبة",
        type: "حالة الطلب يجب أن تكون نصًا",
      },
    },
    internationalPublishing: {
      type: "object",
      label: "أ) النشر العلمي الدولي",
      hint: "H-index والاقتباسات + ملف Scopus، بحد أقصى 35 درجة.",
      fields: {
        hIndex: numberField("عدد H-index", {
          min: 0,
          integer: true,
          hint: config.scoreInfo["scipScore.hindexScore"].hint,
        }),
        citations: numberField("عدد الاقتباسات Citations", {
          min: 0,
          integer: true,
          hint: config.scoreInfo["scipScore.citationsScore"].hint,
        }),
        scopusUrl: {
          ...textField("رابط ملف Scopus", 2048, true),
          format: "url",
          pattern: "httpUrl",
          hint: "يُرجى إدخال رابط ملف Scopus كاملًا، على أن يبدأ بـ http:// أو https://.",
          messages: {
            required: "رابط ملف Scopus مطلوب",
            maxLength: "رابط ملف Scopus طويل جدًا، الحد الأقصى 2048 حرف",
            pattern: "رابط ملف Scopus غير صالح، رابط كامل يبدأ بـ http:// أو https://",
          },
        },
        pdf: fileField("ملف إثبات Scopus"),
        image: fileField("صورة إثبات Scopus"),
      },
    },
    researches: {
      type: "array",
      label: "ب) التقييم العلمي للبحوث الدولية",
      hint: `يُرجى إضافة الأبحاث الدولية (آخر 5 سنوات) مع بيانات كل بحث ومستنداته، بحد أقصى ${config.maxResearches} أبحاث.`,
      maxItems: config.maxResearches,
      messages: {
        required: "قائمة الأبحاث العلمية مطلوبة",
        maxItems: `يُرجى ألا يزيد عدد الأبحاث في الطلب عن ${config.maxResearches}.`,
      },
      fields: {
        title: textField("عنوان البحث", 500, true),
        journalName: textField("اسم المجلة", 500, true),
        publicationYear: {
          ...numberField("سنة النشر", { min: 1900, max: 2100, integer: true }),
          requiredOnSubmit: true,
        },
        quartile: {
          ...enumField("الربع (Quartile)", config.enums.quartiles, "Q1=6، Q2=5، Q3=4، Q4=3."),
          requiredOnSubmit: true,
        },
        applicantRole: {
          ...enumField(
            "دور الباحث",
            config.enums.applicantRoles,
            "باحث أول: نصف درجة، باحث مراسل: نصف درجة، غير ذلك: لا درجة.",
          ),
          requiredOnSubmit: true,
        },
        attachments: {
          type: "record",
          label: "مرفقات البحث",
          hint: "يُرجى إرفاق مستندات البحث (PDF) باسم researches[{index}][attachments][{name}].",
        },
      },
    },
    scientificActivity: {
      type: "object",
      label: "ج) النشاط العلمي والمجتمعي",
      hint: "ستة بنود، لكل بند سقفه وتلميحه كما في الاستمارة.",
      fields: scientificActivityFields,
    },
  },
  messages: {
    required: "بيانات الطلب مطلوبة",
  },
};

module.exports = {
  encouraging,
  forms: { encouraging },
  VALIDATION_MODES,
  GENERAL_REQUIRED_ITEM_FILES,
  ADMINISTRATIVE_POSITIONS,
  ADMINISTRATIVE_POSITION_PARENT,
  COMMUNITY_ACTIVITY_TITLES,
};
