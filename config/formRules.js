// إعدادات مشترك: JUDGES_COUNT، SCIENTIFIC_PUBLISHING_JUDGES_COUNT، MAX_ENTRIES، MAX_GENERAL_RESEARCH_ENTRIES، MAX_ENCOURAGING_RESEARCH_ENTRIES، FILE_RULES، LABELS، HINTS.
const {
  JUDGES_COUNT,
  MAX_ENTRIES,
  MAX_GENERAL_RESEARCH_ENTRIES,
  MAX_ENCOURAGING_RESEARCH_ENTRIES,
  SCIENTIFIC_PUBLISHING_JUDGES_COUNT,
} = require("../utils/applicationStatus");
const { QUARTILES, JOURNAL_ROLES } = require("../validators/zodMessages");
const COUNCIL_RATING_BANDS = ["7", "5-6", "3-4", "1-2"];
const RESEARCHER_ROLES = ["وحيد", "مراسل", "مشارك"];
const { SCIENTIFIC_DEGREES } = require("../utils/academicDegrees");
const { PASSWORD_MIN, PASSWORD_MAX_BYTES } = require("../utils/passwordPolicy");
const { PRIZE_TITLES, CATEGORY_TITLES } = require("../validators/catalogValidators");
const { AWARD_STATUS_VALUES } = require("../utils/awardStatus");
const { EVALUATION_LIMITS } = require("../utils/superiority/general/scoring");
const { EVALUATION_LIMITS: ENCOURAGING_EVALUATION_LIMITS } = require("../utils/encouraging/general/scoring");
const HUMAN_APPRECIATION_SCORING = require("../utils/appreciation/human/scoring");
const RESEARCH_SCORE_MAX = HUMAN_APPRECIATION_SCORING.limits.researchScoreMax ?? 5;
const RESEARCHER_ROLE_SCORE_MAX = HUMAN_APPRECIATION_SCORING.limits.researcherRoleScoreMax ?? 2;
const {
  ADMINISTRATIVE_POSITION_PARENT,
  ADMINISTRATIVE_POSITIONS,
  COMMUNITY_ACTIVITY_TITLES,
} = require("../utils/communityActivities");
const { getJudgeProgressRules } = require("../utils/judgeProgress");
const { getJudgmentStatusRules } = require("../utils/judgmentStatus");

const CURRENCIES = ["USD", "EUR", "CHF", "GBP", "JPY", "EGP", "SAR"];
const PAYMENT_METHODS = ["نقدي", "تحويل من حساب", "فيزا"];
const PUBLICATION_SCOPES = ["international", "local", "chapter", "review"];
const USER_ROLES = ["applicant", "judge", "admin", "supervisor"];
const APPLICANT_STATUSES = ["draft", "pending"];
const REVIEW_STATUSES = [
  "draft",
  "pending",
  "under_review",
  "evaluated",
  "finished",
  "grievance",
  "grievance_editing",
];
const JOURNAL_STATUSES = ["pending", "approved", "rejected"];

const SCIENTIFIC_PUBLISHING_TITLE = "جائزة مساهمة تكليف النشر العلمي";
const SUPERIORITY_TITLE = "جائزة الجامعة للتفوق";
const ENCOURAGING_TITLE = "جائزة الجامعة التشجيعية";

const MAX_FILE_MB = 100;

 
const LIMITS = {
  longTitle: 500,
  url: 2048,
  issn: 100,
  pageNumber: 20,
  doi: 255,
  text: 255,
  receipt: 100,
  fullName: 150,
  
  publishedWorks: 100,
  bookTranslations: 100,
  communityActivities: 100,
  activityTypes: 50,
  awardTitleMin: 3,
  awardTitleMax: 200,
  awardDescriptionMin: 10,
  awardDescriptionMax: 2000,
  structureTitle: 200,
  personNameMin: 3,
  job: 100,
  affiliation: 150,
  reasonMin: 10,
  reasonMax: 1000,
  publishYearMin: 1900,
  publishYearMax: 2100,
};

const ACTIVE_LABEL = "مفعّل";

 
const judgesCountLabel = (count) => {
  if (count === 1) return "محكّم واحد";
  if (count === 2) return "محكّمين";
  return `${count} محكّمين`;
};

 
const judgesCountMessage = (count) =>
  `يُرجى تعيين ${judgesCountLabel(count)} بالضبط.`;

 
const judgesRangeMessage = (max) =>
  `يُرجى تعيين محكّم واحد على الأقل وبحد أقصى ${judgesCountLabel(max)}.`;

 
const itemsLabel = (count) => {
  if (count === 1) return "عنصر واحد";
  if (count === 2) return "عنصرين";
  return count <= 10 ? `${count} عناصر` : `${count} عنصرًا`;
};

 
const PATTERNS = {
  universityEmail: {
    source: "^[^\\s@]+@([a-z0-9-]+\\.)*(svu|svnu)\\.edu\\.eg$",
    example: "name@svu.edu.eg",
    description: "بريد جامعي ينتهي بـ svu.edu.eg أو svnu.edu.eg",
  },
  email: {
    source: "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$",
    example: "name@example.com",
    description: "بريد إلكتروني بصيغة name@domain.tld",
  },
  phone: {
    source: "^01[0125][0-9]{8}$",
    example: "01012345678",
    description: "رقم هاتف مصري من 11 رقمًا يبدأ بـ 010 أو 011 أو 012 أو 015",
  },
  nid: {
    source: "^\\d{14}$",
    example: "29801011234567",
    description: "رقم قومي من 14 رقمًا إنجليزيًا",
  },
  otp: {
    source: "^\\d{6}$",
    example: "123456",
    description: "رمز تحقق من 6 أرقام",
  },
  digits: {
    source: "^\\d+$",
    example: "123",
    description: "أرقام إنجليزية فقط (0-9)",
  },
  integer: {
    source: "^-?\\d+$",
    example: "-5",
    description: "رقم صحيح بدون كسور",
  },
  httpUrl: {
    source: "^https?://.+",
    example: "https://example.com",
    description: "رابط كامل يبدأ بـ http:// أو https://",
  },
  isoDate: {
    source: "^\\d{4}-\\d{2}-\\d{2}$",
    example: "2026-09-30",
    description: "تاريخ بصيغة YYYY-MM-DD",
  },
  objectId: {
    source: "^[0-9a-fA-F]{24}$",
    example: "66a1b2c3d4e5f60718293a4b",
    description: "معرّف من 24 خانة (أرقام وحروف a-f)",
  },
};

const FILE_RULES = {
  maxFileSize: MAX_FILE_MB * 1024 * 1024,
  maxFileSizeMb: MAX_FILE_MB,
  allowedMimeTypes: ["application/pdf", "image/jpeg", "image/png", "image/webp"],
  allowedExtensions: [".pdf", ".jpg", ".jpeg", ".png", ".webp"],
  hint: `يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى ${MAX_FILE_MB} ميجابايت.`,
};

 
const LABELS = {
  awardId: "الجائزة",
  status: "حالة الطلب",
  judgeIds: "قائمة المحكّمين",
  internationalResearchEvaluation: "قائمة الأبحاث العلمية",
  journalTitle: "عنوان المجلة",
  journalUrl: "رابط المجلة",
  isDrafted: "مسودة",
  wosClassification: "تصنيف WOS",
  scopusClassification: "تصنيف Scopus",
  journalRole: "دور الباحث",
  researchTitle: "عنوان البحث",
  researchUrl: "رابط البحث",
  publishDate: "تاريخ النشر",
  journal_ISSN: "رقم ISSN للمجلة",
  pageCountFrom: "رقم الصفحة الابتدائية",
  pageCountTo: "رقم الصفحة النهائية",
  DOIFactor: "DOI",
  impactFactor: "معامل التأثير",
  financialDetails: "التفاصيل المالية",
  isPaidByApplicant: "دفع المتقدم للرسوم",
  payment: "بيانات الدفع",
  valueNumber: "قيمة الدفع",
  valueWords: "قيمة الدفع بالحروف",
  currency: "العملة",
  date: "تاريخ الدفع",
  name: "اسم المستلم",
  receiptNumber: "رقم الإيصال",
  method: "طريقة الدفع",
  internationalPublishing: "النشر العلمي الدولي",
  hIndex: "معامل h-index",
  citations: "عدد الاقتباسات",
  scientificActivity: "النشاط العلمي",
  awardsGrantsPatents: "الجوائز والمنح وبراءات الاختراع",
  scientificBodyMembership: "عضوية الهيئات العلمية",
  conferenceParticipation: "المشاركة في المؤتمرات",
  thesisSupervision: "الإشراف على الرسائل العلمية",
  publishedWorks: "المؤلفات العلمية",
  reviewActivities: "أنشطة التحكيم",
  fundedResearch: "البحث الممول",
  communityActivities: "الأنشطة المجتمعية",
  academicActivities: "الأنشطة الأكاديمية",
  bookTranslations: "تحقيق وترجمة الكتب",
  bookTitle: "عنوان الكتاب المترجم",
  administrativePositions: "المناصب الإدارية",
  title: "نوع النشاط",
  count: "العدد",
  file: "ملف الإثبات",
  administrativePosition: "المنصب الإداري",
  scope: "نوع النشر",
  link: "الرابط",
  publishingHousesName: "اسم دار النشر",
  publisherName: "اسم الناشر",
  publishYear: "سنة النشر",

   
  email: "البريد الإلكتروني",
  password: "كلمة المرور",
  newPassword: "كلمة المرور الجديدة",
  confirmPassword: "تأكيد كلمة المرور",
  otp: "رمز التحقق",
  userId: "معرّف المستخدم",
  fullName: "الاسم الكامل",
  phoneNumber: "رقم الهاتف",
  NID: "الرقم القومي",
  scientificDegree: "الدرجة العلمية",
  university: "الجامعة",
  college: "الكلية",
  department: "القسم",
  role: "الدور",

   
  awardTitle: "عنوان الجائزة",
  description: "وصف الجائزة",
  prize: "نوع الجائزة",
  category: "الفئة",
  startDate: "تاريخ البداية",
  endDate: "تاريخ النهاية",
  awardStatus: "حالة الجائزة",
  categoryTitle: "اسم الفئة",
  prizeTitle: "اسم الجائزة",

   
  structureTitle: "الاسم",

  job: "الوظيفة",

   
  reason: "السبب",
  referenceCode: "الرقم المرجعي",
  journalStatus: "حالة البحث",
  journalRejectionReason: "سبب رفض البحث",
  isSpecialized: "متخصصة",
  councilRatingBand: "تقييم المجلس الأعلى",
  quartile: "الربع (Quartile)",
  researcherRole: "دور الباحث",
  isWosIndexed: "مصنفة في Web of Science",

   
  hindexScore: "درجة h-index",
  citationsScore: "درجة الاقتباسات",
  researchRoleScore: "درجة دور الباحث",
  quartileScore: "درجة الربع (Quartile)",
};

 
const DATE_HINT = `يُرجى استخدام الصيغة YYYY-MM-DD (مثال: ${PATTERNS.isoDate.example}).`;
const URL_HINT = "يُرجى إدخال رابط كامل يبدأ بـ http:// أو https://.";
const urlHint = (what) => `يُرجى إدخال رابط ${what} كاملًا، على أن يبدأ بـ http:// أو https://.`;
const uploadHint = (what) =>
  `يُرجى رفع ${what} بصيغة PDF أو JPG/PNG، بحد أقصى ${MAX_FILE_MB} ميجابايت.`;
const oneOfHint = (verb, what, values) => `يُرجى ${verb} ${what} من: ${values.join("، ")}.`;
const scoreRangeHint = (max, example) =>
  `يُرجى إدخال عدد صحيح من 0 إلى ${max} (مثال: ${example}).`;

const HINTS = {
   
  awardId: "يُرجى اختيار الجائزة المتاحة للتقديم من القائمة.",
  status: "يُرجى اختيار «مسودة» للحفظ دون تقديم، أو «معلّق» لتقديم الطلب.",
  reviewStatus: oneOfHint("اختيار", "حالة الطلب", REVIEW_STATUSES),
  judgeIds: `يُرجى اختيار محكّم واحد على الأقل وحتى ${judgesCountLabel(JUDGES_COUNT)} محكّمين نشطين، ولا يمكن تعيين مقدّم الطلب محكّمًا على طلبه.`,
  scientificPublishingJudgeIds: `يُرجى اختيار ${judgesCountLabel(SCIENTIFIC_PUBLISHING_JUDGES_COUNT)} بالضبط لطلبات النشر العلمي.`,
  journalTitle: `يُرجى كتابة الاسم الكامل للمجلة كما هو منشور (حتى ${LIMITS.longTitle} حرف).`,
  journalUrl: urlHint("المجلة"),
  journalRole: oneOfHint("اختيار", "دورك في البحث", JOURNAL_ROLES),
  researchTitle: `يُرجى كتابة عنوان البحث كاملًا كما هو منشور (حتى ${LIMITS.longTitle} حرف).`,
  researchUrl: urlHint("البحث"),
  publishDate: DATE_HINT,
  journal_ISSN: `يُرجى إدخال رقم ISSN كما هو مكتوب على المجلة (حتى ${LIMITS.issn} حرف).`,
  pageCountFrom: `يُرجى إدخال رقم الصفحة الابتدائية بالأرقام الإنجليزية (حتى ${LIMITS.pageNumber} خانة).`,
  pageCountTo: "يُرجى إدخال رقم الصفحة النهائية بالأرقام الإنجليزية، على ألا يقل عن رقم الصفحة الابتدائية.",
  DOIFactor: `يُرجى إدخال معرّف DOI كاملًا (حتى ${LIMITS.doi} حرفًا).`,
  impactFactor: "يُرجى إدخال معامل التأثير كرقم غير سالب (مثال: 2.5).",
  isSpecialized: "يُرجى تحديد ما إذا كانت المجلة متخصصة (نعم) أو عامة (لا).",
  councilRatingBand: oneOfHint("اختيار", "تقييم المجلس الأعلى", ["7", "5-6", "3-4", "1-2"]),
  quartile: "يُرجى اختيار الربع (Quartile) من: Q1، Q2، Q3، Q4.",
  researcherRole: oneOfHint("اختيار", "دورك في البحث", ["وحيد", "مراسل", "مشارك"]),
  isWosIndexed: "يُرجى تحديد ما إذا كانت المجلة مصنفة في Web of Science.",
  wosQuartile: oneOfHint("اختيار", "ربع WOS", QUARTILES),
  scopusQuartile: oneOfHint("اختيار", "ربع Scopus", QUARTILES),
  valueNumber: "يُرجى إدخال قيمة الدفع كرقم غير سالب.",
  valueWords: "يُرجى كتابة قيمة الدفع بالحروف كما هي مكتوبة في الإيصال.",
  currency: oneOfHint("اختيار", "العملة", CURRENCIES),
  date: DATE_HINT,
  name: "يُرجى كتابة اسم المستلم كما هو مكتوب في الإيصال.",
  receiptNumber: `يُرجى إدخال رقم الإيصال (حتى ${LIMITS.receipt} حرف).`,
  method: oneOfHint("اختيار", "طريقة الدفع", PAYMENT_METHODS),
  hIndex: "يُرجى إدخال معامل h-index كرقم صحيح غير سالب.",
  citations: "يُرجى إدخال عدد الاقتباسات كرقم صحيح غير سالب.",
  count: "يُرجى إدخال عدد صحيح غير سالب.",
  academicActivities:
    "يُرجى إضافة الإشراف على الرسائل والمؤلفات العلمية والتحكيم الخارجي في مكان واحد، مع رفع إثبات لكل بند.",
  reviewActivities:
    "يُرجى تحديد أنشطة التحكيم المنجزة مع إرفاق مستند إثبات لكل بند مفعّل؛ ويُحتسب تحكيم لجان الترقيات درجة كاملة.",
  bookTranslations: "يُرجى إضافة الكتب المحقّقة أو المترجمة، مع عنوان وملف إثبات لكل كتاب عند التقديم.",
  bookTitle: "يُرجى إدخال عنوان الكتاب المترجم.",
  administrativePosition: oneOfHint("اختيار", "المنصب الإداري", ADMINISTRATIVE_POSITIONS),
  title: "يُرجى اختيار نوع النشاط من القائمة.",
  file: FILE_RULES.hint,
  link: URL_HINT,
  publishingHousesName: `يُرجى كتابة اسم دار النشر (حتى ${LIMITS.text} حرفًا).`,
  publisherName: `يُرجى كتابة اسم الناشر (حتى ${LIMITS.text} حرفًا).`,
  publishYear: `يُرجى إدخال سنة النشر بين ${LIMITS.publishYearMin} و${LIMITS.publishYearMax}.`,
  scope: "يُرجى اختيار نوع النشر من: دولي، محلي، فصل من كتاب، مراجعة.",

   
  email: `يُرجى إدخال بريدك الجامعي الذي ينتهي بـ svu.edu.eg أو svnu.edu.eg (مثال: ${PATTERNS.universityEmail.example}).`,
  password: `يُرجى إدخال كلمة مرور من ${PASSWORD_MIN} أحرف على الأقل، على ألا تتكوّن من مسافات فقط (مثال: J3za@2026).`,
  newPassword: `يُرجى إدخال كلمة مرور جديدة من ${PASSWORD_MIN} أحرف على الأقل، على ألا تتكوّن من مسافات فقط (مثال: J3za@2026).`,
  confirmPassword: "يُرجى إعادة كتابة كلمة المرور نفسها تمامًا.",
  otp: `يُرجى إدخال رمز التحقق المكوّن من 6 أرقام إنجليزية (مثال: ${PATTERNS.otp.example}).`,
  userId: "يُرجى عدم تعديل المعرّف؛ فهو يُرسَل من النظام تلقائيًا.",
  fullName: `يُرجى كتابة اسمك الكامل كما في البطاقة (حتى ${LIMITS.fullName} حرفًا، مثال: أحمد محمد علي حسن).`,
  phoneNumber: `يُرجى إدخال رقم هاتف من 11 رقمًا إنجليزيًا يبدأ بـ 010 أو 011 أو 012 أو 015 (مثال: ${PATTERNS.phone.example}).`,
  NID: `يُرجى إدخال الرقم القومي المكوّن من 14 رقمًا إنجليزيًا (مثال: ${PATTERNS.nid.example}).`,
  scientificDegree: oneOfHint("اختيار", "الدرجة العلمية", SCIENTIFIC_DEGREES),
  university: "يُرجى اختيار الجامعة من القائمة.",
  college: "يُرجى اختيار الكلية من القائمة (بعد اختيار الجامعة).",
  department: "يُرجى اختيار القسم من القائمة (بعد اختيار الكلية).",
  role: oneOfHint("اختيار", "الدور", USER_ROLES),

   
  awardTitle: `يُرجى كتابة اسم الجائزة (${LIMITS.awardTitleMin} أحرف على الأقل، مثال: جائزة النشر العلمي 2026).`,
  description: `يُرجى كتابة وصف الجائزة (${LIMITS.awardDescriptionMin} أحرف على الأقل، مثال: جائزة تشجيعية للباحثين في علوم الحاسوب).`,
  prize: oneOfHint("اختيار", "نوع الجائزة", PRIZE_TITLES),
  category: `يُرجى اختيار الفئة المناسبة (إلزامية لكل الجوائز عدا «${SCIENTIFIC_PUBLISHING_TITLE}»).`,
  startDate: DATE_HINT,
  endDate: `يُرجى إدخال تاريخ بعد تاريخ البداية بالصيغة YYYY-MM-DD (مثال: 2026-12-31).`,
  awardStatus: oneOfHint("اختيار", "حالة الجائزة", AWARD_STATUS_VALUES),
  categoryTitle: oneOfHint("اختيار", "اسم الفئة", CATEGORY_TITLES),
  prizeTitle: oneOfHint("اختيار", "اسم الجائزة", PRIZE_TITLES),
  structureTitle: `يُرجى كتابة الاسم (حتى ${LIMITS.structureTitle} حرف، مثال: كلية علوم الحاسبات).`,
  reason: `يُرجى كتابة السبب (من ${LIMITS.reasonMin} إلى ${LIMITS.reasonMax} حرف).`,
  referenceCode: "يُرجى العلم بأن الرقم المرجعي للطلب يُولَّد تلقائيًا من النظام.",
  journalStatus: oneOfHint("اختيار", "حالة البحث", JOURNAL_STATUSES),
  journalRejectionReason: "يُرجى كتابة سبب رفض البحث (إلزامي عندما تكون الحالة «rejected»).",

   
  hindexScore: scoreRangeHint(EVALUATION_LIMITS.scipScore.hindexScore, 5),
  citationsScore: scoreRangeHint(EVALUATION_LIMITS.scipScore.citationsScore, 3),
  researchRoleScore: scoreRangeHint(
    EVALUATION_LIMITS.internationalResearchEvaluationScore.researchRoleScore,
    1,
  ),
  quartileScore: scoreRangeHint(
    EVALUATION_LIMITS.internationalResearchEvaluationScore.quartileScore,
    4,
  ),
};

 
const HINT_BY_LABEL = Object.fromEntries(
  Object.entries(LABELS)
    .map(([key, label]) => [label, HINTS[key]])
    .filter(([, hint]) => Boolean(hint)),
);

const hintForLabel = (label) => HINT_BY_LABEL[label] || "";

 
const f = (key, rule, hintKey = key) => ({
  ...rule,
  label: LABELS[key],
  hint: HINTS[hintKey],
});

const textField = (label, maxLength, hint) => ({
  type: "text",
  label,
  maxLength,
  hint: hint || hintForLabel(label) || `يُرجى إدخال ${label}.`,
});

const urlField = (label, hint) => ({
  type: "text",
  format: "url",
  pattern: "httpUrl",
  label,
  maxLength: LIMITS.url,
  hint: hint || hintForLabel(label) || URL_HINT,
});

const dateField = (label, hint) => ({
  type: "date",
  format: "YYYY-MM-DD",
  pattern: "isoDate",
  label,
  hint: hint || hintForLabel(label) || DATE_HINT,
});

const numberField = (label, { min, max, integer = false, hint } = {}) => ({
  type: "number",
  label,
  min,
  max,
  integer,
  hint: hint || hintForLabel(label) || "يُرجى إدخال رقم غير سالب.",
});

const booleanField = (label, hint) => ({
  type: "boolean",
  label,
  hint: hint || hintForLabel(label) || "يُرجى تفعيل الخيار إن كان ينطبق عليك.",
});

const enumField = (label, allowedValues, hint) => ({
  type: "enum",
  label,
  allowedValues,
  hint: hint || hintForLabel(label) || oneOfHint("اختيار", label, allowedValues),
});

const fileField = (label, hint) => ({
  type: "file",
  label,
  hint: hint || FILE_RULES.hint,
});

 
const flagField = (label, maxCount) => ({
  type: "object",
  label,
  fields: {
    active: booleanField(ACTIVE_LABEL),
    ...(maxCount
      ? {
          count: numberField(LABELS.count, {
            min: 0,
            max: maxCount,
            integer: true,
            hint: `يُرجى ألا يزيد العدد عن ${maxCount}.`,
          }),
        }
      : {}),
    file: fileField(LABELS.file),
  },
});

const objectField = (label, fields) => ({
  type: "object",
  label,
  fields: { active: booleanField(ACTIVE_LABEL), ...fields },
});


 
const awardScope = (label, entries, maxCount) =>
  objectField(
    label,
    Object.fromEntries(entries.map(([key, entryLabel]) => [key, flagField(entryLabel, maxCount)])),
  );

 
const classificationField = (label, quartileKey, quartileLabel, quartileHint) => ({
  type: "object",
  label,
  fields: {
    active: booleanField(ACTIVE_LABEL),
    [quartileKey]: enumField(quartileLabel, QUARTILES, quartileHint),
  },
});

const awardIdField = () => ({
  type: "objectId",
  required: true,
  requiredOnSubmit: true,
  label: LABELS.awardId,
  hint: HINTS.awardId,
});

const statusField = () => ({
  ...enumField(LABELS.status, APPLICANT_STATUSES, HINTS.status),
  required: true,
});

const RESEARCH_PATH = "internationalResearchEvaluation.*";
const researchPath = (name) => `${RESEARCH_PATH}.${name}`;

const researchListField = (max) => ({
  type: "array",
  label: LABELS.internationalResearchEvaluation,
  maxItems: max,
  minItemsOnSubmit: 1,
  hint: `يُرجى إضافة بحث واحد على الأقل، وبحد أقصى ${max} أبحاث.`,
});

const withResearchPath = (fields, path) =>
  Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [
      key.replace(/^internationalResearchEvaluation\./, `${path}.`),
      value,
    ]),
  );

const researchEntryFields = ({
  withDraftFlag = false,
  withScopus = false,
  impactFactorRequired = false,
  withHumanV2Fields = false,
} = {}) => ({
  [researchPath("journalTitle")]: {
    ...textField(LABELS.journalTitle, LIMITS.longTitle),
    requiredOnSubmit: true,
  },
  [researchPath("journalUrl")]: {
    ...urlField(LABELS.journalUrl),
    requiredOnSubmit: true,
  },
  ...(withDraftFlag && {
    [researchPath("isDrafted")]: booleanField(LABELS.isDrafted),
  }),
  [researchPath("wosClassification")]: classificationField(
    LABELS.wosClassification,
    "wosQuartile",
    "ربع WOS",
    HINTS.wosQuartile,
  ),
  ...(withScopus && {
    [researchPath("scopusClassification")]: classificationField(
      LABELS.scopusClassification,
      "scopusQuartile",
      "ربع Scopus",
      HINTS.scopusQuartile,
    ),
  }),
  [researchPath("journalRole")]: {
    ...enumField(LABELS.journalRole, JOURNAL_ROLES, HINTS.journalRole),
    requiredOnSubmit: true,
  },
  [researchPath("researchTitle")]: {
    ...textField(LABELS.researchTitle, LIMITS.longTitle),
    requiredOnSubmit: true,
  },
  [researchPath("researchUrl")]: {
    ...urlField(LABELS.researchUrl),
    requiredOnSubmit: true,
  },
  [researchPath("publishDate")]: {
    ...dateField(LABELS.publishDate),
    requiredOnSubmit: true,
  },
  ...(withHumanV2Fields && {
    [researchPath("isSpecialized")]: {
      type: "boolean",
      label: LABELS.isSpecialized,
      requiredOnSubmit: true,
    },
    [researchPath("councilRatingBand")]: {
      ...enumField(LABELS.councilRatingBand, COUNCIL_RATING_BANDS, HINTS.councilRatingBand),
      requiredOnSubmit: true,
    },
    [researchPath("quartile")]: {
      ...enumField(LABELS.quartile, ["q1", "q2", "q3", "q4"], HINTS.quartile),
      requiredOnSubmit: true,
    },
    [researchPath("researcherRole")]: {
      ...enumField(LABELS.researcherRole, RESEARCHER_ROLES, HINTS.researcherRole),
      requiredOnSubmit: true,
    },
  }),
  [researchPath("journal_ISSN")]: {
    ...textField(LABELS.journal_ISSN, LIMITS.issn),
    requiredOnSubmit: true,
  },
  [researchPath("pageCountFrom")]: {
    ...textField(LABELS.pageCountFrom, LIMITS.pageNumber),
    requiredOnSubmit: true,
  },
  [researchPath("pageCountTo")]: {
    ...textField(LABELS.pageCountTo, LIMITS.pageNumber),
    requiredOnSubmit: true,
    rule: "pageRange",
  },
  [researchPath("DOIFactor")]: {
    ...textField(LABELS.DOIFactor, LIMITS.doi),
    requiredOnSubmit: true,
  },
  [researchPath("impactFactor")]: {
    ...numberField(LABELS.impactFactor, { min: 0, hint: HINTS.impactFactor }),
    requiredOnSubmit: true,
  },
});

const scientificPublishing = {
  key: "scientificPublishing",
  title: SCIENTIFIC_PUBLISHING_TITLE,
  maxEntries: MAX_ENTRIES,
  fields: {
    awardId: awardIdField(),
    status: statusField(),
    internationalResearchEvaluation: researchListField(MAX_ENTRIES),
    ...researchEntryFields({ withDraftFlag: true, withScopus: true }),

    [researchPath("attachments.invoiceFile")]: fileField(
      "ملف الفاتورة",
      uploadHint("ملف الفاتورة"),
    ),
    [researchPath("attachments.confirmationFile")]: fileField(
      "ملف تأكيد الفاتورة",
      uploadHint("ملف تأكيد الفاتورة"),
    ),
    [researchPath("attachments.declarationFile")]: fileField(
      "ملف الإقرار",
      uploadHint("ملف الإقرار"),
    ),
    [researchPath("financialDetails")]: {
      type: "object",
      label: LABELS.financialDetails,
      fields: {
        isPaidByApplicant: booleanField(LABELS.isPaidByApplicant),
        payment: {
          type: "object",
          label: LABELS.payment,
          fields: {
            valueNumber: numberField(LABELS.valueNumber, { min: 0, hint: HINTS.valueNumber }),
            valueWords: textField(LABELS.valueWords, LIMITS.text, HINTS.valueWords),
            currency: enumField(LABELS.currency, CURRENCIES, HINTS.currency),
            date: dateField(LABELS.date, HINTS.date),
            name: textField(LABELS.name, LIMITS.text, HINTS.name),
            receiptNumber: textField(LABELS.receiptNumber, LIMITS.receipt, HINTS.receiptNumber),
            method: enumField(LABELS.method, PAYMENT_METHODS, HINTS.method),
          },
        },
      },
    },
  },
};

const superiority = {
  key: "superiority",
  title: SUPERIORITY_TITLE,
  maxEntries: MAX_GENERAL_RESEARCH_ENTRIES,
  fields: {
    awardId: awardIdField(),
    status: statusField(),
    internationalResearchEvaluation: researchListField(MAX_GENERAL_RESEARCH_ENTRIES),
    [researchPath("journalTitle")]: { ...textField(LABELS.journalTitle, LIMITS.longTitle), requiredOnSubmit: true },
    [researchPath("journalUrl")]: { ...urlField(LABELS.journalUrl), requiredOnSubmit: true },
    [researchPath("researchTitle")]: { ...textField(LABELS.researchTitle, LIMITS.longTitle), requiredOnSubmit: true },
    [researchPath("researchUrl")]: { ...urlField(LABELS.researchUrl), requiredOnSubmit: true },
    [researchPath("journal_ISSN")]: { ...textField(LABELS.journal_ISSN, LIMITS.issn), requiredOnSubmit: true },
    [researchPath("publishDate")]: { ...dateField(LABELS.publishDate), requiredOnSubmit: true },
    [researchPath("pageCountFrom")]: { ...textField(LABELS.pageCountFrom, LIMITS.pageNumber), requiredOnSubmit: true },
    [researchPath("pageCountTo")]: { ...textField(LABELS.pageCountTo, LIMITS.pageNumber), requiredOnSubmit: true, rule: "pageRange" },
    [researchPath("DOIFactor")]: { ...textField(LABELS.DOIFactor, LIMITS.doi), requiredOnSubmit: true },
    [researchPath("impactFactor")]: { ...numberField(LABELS.impactFactor, { min: 0, hint: HINTS.impactFactor }), requiredOnSubmit: true },
    [researchPath("quartile")]: { ...enumField(LABELS.quartile, ["q1", "q2", "q3", "q4"], HINTS.quartile), requiredOnSubmit: true },
    [researchPath("researcherRole")]: {
      ...enumField(LABELS.researcherRole, ["first_author", "corresponding_author", "other"], "يُرجى اختيار دورك في البحث: باحث أول، باحث مراسل، أو غير ذلك."),
      requiredOnSubmit: true,
    },
    [researchPath("isWosIndexed")]: {
      type: "boolean",
      label: LABELS.isWosIndexed,
      hint: HINTS.isWosIndexed,
      requiredOnSubmit: true,
    },
    internationalPublishing: {
      type: "object",
      label: LABELS.internationalPublishing,
      fields: {
        hIndex: numberField(LABELS.hIndex, { min: 0, integer: true, hint: "يُرجى إدخال معامل h-index (درجة لكل h-index، بحد أقصى 20 درجة)." }),
        citations: numberField(LABELS.citations, { min: 0, integer: true, hint: "يُرجى إدخال عدد الاقتباسات (درجة لكل 50 استشهادًا، بحد أقصى 15 درجة)." }),
        file: fileField(LABELS.file),
      },
    },
    scientificActivity: {
      type: "object",
      label: LABELS.scientificActivity,
      fields: {
        awardsGrantsPatents: {
          type: "object",
          label: LABELS.awardsGrantsPatents,
          fields: {
            isGlobal: awardScope("جوائز عالمية", [
              ["award", "جوائز"],
              ["grants", "منح"],
              ["patents", "براءات اختراع"],
            ], 12),
            isRegional: awardScope("جوائز إقليمية", [
              ["award", "جوائز"],
              ["grants", "منح"],
            ], 12),
            isLocal: awardScope("جوائز محلية", [["award", "جوائز"]], 12),
          },
        },
        scientificBodyMembership: {
          type: "object",
          label: LABELS.scientificBodyMembership,
          fields: {
            isInternational: flagField("عضوية هيئة علمية دولية", 8),
            isSpecial: flagField("عضوية جمعية علمية متخصصة", 8),
            isLocal: flagField("عضوية هيئة تحرير مجلة محلية", 8),
          },
        },
        conferenceParticipation: {
          type: "object",
          label: LABELS.conferenceParticipation,
          fields: {
            isInternationalConference: flagField("مؤتمر دولي", 8),
            isLocalConference: flagField("مؤتمر محلي", 8),
            isOrganizing: flagField("تنظيم مؤتمر أو ورشة أو رئاسة جلسات", 8),
          },
        },
        thesisSupervision: {
          type: "object",
          label: LABELS.thesisSupervision,
          fields: { isSupervised: flagField("الإشراف على رسائل علمية", 12) },
        },
        publishedWorks: {
          type: "array",
          label: LABELS.publishedWorks,
          maxItems: LIMITS.publishedWorks,
          hint: `يُرجى إضافة المؤلفات العلمية (حتى ${LIMITS.publishedWorks} مؤلف).`,
          fields: {
            scope: enumField(LABELS.scope, PUBLICATION_SCOPES, HINTS.scope),
            link: urlField(LABELS.link, HINTS.link),
            publishingHousesName: textField(
              LABELS.publishingHousesName,
              LIMITS.text,
              HINTS.publishingHousesName,
            ),
            publisherName: textField(LABELS.publisherName, LIMITS.text, HINTS.publisherName),
            publishYear: numberField(LABELS.publishYear, {
              min: LIMITS.publishYearMin,
              max: LIMITS.publishYearMax,
              integer: true,
              hint: HINTS.publishYear,
            }),
            file: fileField(LABELS.file),
          },
        },
        reviewActivities: {
          type: "object",
          label: LABELS.reviewActivities,
          fields: {
            isInternational: flagField("تحكيم مجلات دولية", 6),
            isThesis: flagField("تحكيم رسائل علمية", 6),
            isBook: flagField("تحكيم كتب", 6),
          },
        },
        fundedResearch: {
          type: "object",
          label: LABELS.fundedResearch,
          fields: {
            isMain: flagField("باحث رئيسي في بحث ممول", 12),
            isParticipant: flagField("مشارك في بحث ممول", 12),
            isCenterOrLab: flagField("عمل في مركز أو معمل بحثي", 12),
          },
        },
        communityActivities: {
          type: "array",
          label: LABELS.communityActivities,
          maxItems: LIMITS.communityActivities,
          hint: `يُرجى إضافة الأنشطة المجتمعية (حتى ${LIMITS.communityActivities} نشاط). ملف الإثبات اختياري.`,
          fields: {
            title: f("title", {
              type: "array",
              maxItems: LIMITS.activityTypes,
              allowedValues: COMMUNITY_ACTIVITY_TITLES,
            }),
             
            count: numberField(LABELS.count, {
              min: 0,
              max: 10,
              integer: true,
              hint: "يُرجى ألا يزيد العدد عن 10.",
            }),
            file: { ...fileField(LABELS.file), alwaysVisible: true },
          },
        },
        administrativePositions: {
          type: "array",
          label: LABELS.administrativePositions,
          hint: "يُرجى إضافة المناصب الإدارية التي شغلها المتقدم مع مستند الإثبات لكل منصب.",
          fields: {
            title: {
              type: "array",
              label: LABELS.administrativePosition,
              hint: HINTS.administrativePosition,
              allowedValues: ADMINISTRATIVE_POSITIONS,
              items: { type: "string", label: LABELS.administrativePosition },
            },
            file: fileField(LABELS.file),
          },
        },
      },
    },
  },
};

 
const superiorityHuman = {
  key: "superiorityHuman",
  title: SUPERIORITY_TITLE,
  maxEntries: MAX_GENERAL_RESEARCH_ENTRIES,
  fields: {
    ...Object.fromEntries(
      Object.entries(superiority.fields).filter(
        ([key]) =>
          key !== "internationalPublishing" &&
          key !== "researches" &&
          !key.startsWith("researches.") &&
          !key.startsWith("internationalResearchEvaluation."),
      ),
    ),
    scientificActivity: {
      ...superiority.fields.scientificActivity,
      fields: {
        ...superiority.fields.scientificActivity.fields,
        conferenceParticipation: {
          type: "object",
          label: LABELS.conferenceParticipation,
          fields: {
            isInternationalConference: flagField("مؤتمر دولي", 14),
            isLocalConference: flagField("مؤتمر محلي", 14),
            isOrganizing: flagField("تنظيم مؤتمر أو ورشة أو رئاسة جلسات", 14),
            isInternationalArtsExhibition: flagField("معرض فني دولي", 14),
            isLocalArtsExhibition: flagField("معرض فني محلي", 14),
          },
        },
        fundedResearch: {
          type: "object",
          label: LABELS.fundedResearch,
          fields: {
            isMain: flagField("باحث رئيسي في بحث ممول", 14),
            isParticipant: flagField("مشارك في بحث ممول", 14),
            isCenterOrLab: flagField("عمل في مركز أو معمل بحثي", 14),
            isUni: flagField("بحث ممول من الجامعة", 14),
          },
        },
        academicActivities: {
          type: "object",
          label: LABELS.academicActivities,
          hint: "يُرجى إضافة أعمال تحقيق أو ترجمة الكتب، مع مستند إثبات لكل عمل.",
          fields: {
            bookTranslations: {
              type: "array",
              label: LABELS.bookTranslations,
              hint: "أضِف أعمال تحقيق أو ترجمة الكتب مع عنوان الكتاب ومستند الإثبات لكل عمل.",
              maxItems: LIMITS.bookTranslations,
              fields: {
                title: textField(LABELS.bookTitle, LIMITS.text, HINTS.bookTitle),
                file: fileField(LABELS.file),
              },
            },
          },
        },
      },
    },
    internationalResearchEvaluation: researchListField(MAX_GENERAL_RESEARCH_ENTRIES),
    ...researchEntryFields({ impactFactorRequired: true, withHumanV2Fields: true }),
  },
};




const encouraging = {
  key: "encouraging",
  title: ENCOURAGING_TITLE,
  maxEntries: MAX_ENCOURAGING_RESEARCH_ENTRIES,
  fields: {
    awardId: awardIdField(),
    status: statusField(),
    researches: researchListField(MAX_ENCOURAGING_RESEARCH_ENTRIES),
    ["researches.*.journalTitle"]: { ...textField(LABELS.journalTitle, LIMITS.longTitle), requiredOnSubmit: true },
    ["researches.*.journalUrl"]: { ...urlField(LABELS.journalUrl), requiredOnSubmit: true },
    ["researches.*.researchTitle"]: { ...textField(LABELS.researchTitle, LIMITS.longTitle), requiredOnSubmit: true },
    ["researches.*.researchUrl"]: { ...urlField(LABELS.researchUrl), requiredOnSubmit: true },
    ["researches.*.journal_ISSN"]: { ...textField(LABELS.journal_ISSN, LIMITS.issn), requiredOnSubmit: true },
    ["researches.*.publishDate"]: { ...dateField(LABELS.publishDate), requiredOnSubmit: true },
    ["researches.*.pageCountFrom"]: { ...textField(LABELS.pageCountFrom, LIMITS.pageNumber), requiredOnSubmit: true },
    ["researches.*.pageCountTo"]: { ...textField(LABELS.pageCountTo, LIMITS.pageNumber), requiredOnSubmit: true, rule: "pageRange" },
    ["researches.*.DOIFactor"]: { ...textField(LABELS.DOIFactor, LIMITS.doi), requiredOnSubmit: true },
    ["researches.*.impactFactor"]: { ...numberField(LABELS.impactFactor, { min: 0, hint: HINTS.impactFactor }), requiredOnSubmit: true },
    ["researches.*.quartile"]: { ...enumField(LABELS.quartile, ["q1", "q2", "q3", "q4"], HINTS.quartile), requiredOnSubmit: true },
    ["researches.*.researcherRole"]: {
      ...enumField(LABELS.researcherRole, ["first_author", "corresponding_author", "other"], "يُرجى اختيار دورك في البحث: باحث أول، باحث مراسل، أو غير ذلك."),
      requiredOnSubmit: true,
    },
    ["researches.*.isWosIndexed"]: {
      type: "boolean",
      label: LABELS.isWosIndexed,
      hint: HINTS.isWosIndexed,
      requiredOnSubmit: true,
    },
    ["researches.*.file"]: fileField(LABELS.file),
    internationalPublishing: {
      type: "object",
      label: LABELS.internationalPublishing,
      fields: {
        hIndex: numberField(LABELS.hIndex, { min: 0, integer: true, hint: HINTS.hIndex }),
        citations: numberField(LABELS.citations, {
          min: 0,
          integer: true,
          hint: HINTS.citations,
        }),
        file: fileField(LABELS.file),
      },
    },
    scientificActivity: {
      type: "object",
      label: LABELS.scientificActivity,
      fields: {
        awardsGrantsPatents: {
          type: "object",
          label: LABELS.awardsGrantsPatents,
          fields: {
            isGlobal: awardScope("جوائز عالمية", [
              ["award", "جوائز"],
              ["grants", "منح"],
              ["patents", "براءات اختراع"],
            ], 10),
            isRegional: awardScope("جوائز إقليمية", [
              ["award", "جوائز"],
              ["grants", "منح"],
            ], 10),
            isLocal: awardScope("جوائز محلية", [["award", "جوائز"]], 10),
          },
        },
        scientificBodyMembership: {
          type: "object",
          label: LABELS.scientificBodyMembership,
          fields: {
            isInternational: flagField("عضوية هيئة علمية دولية", 10),
            isSpecial: flagField("عضوية جمعية علمية متخصصة", 10),
            isLocal: flagField("عضوية هيئة تحرير مجلة محلية", 10),
          },
        },
        conferenceParticipation: {
          type: "object",
          label: LABELS.conferenceParticipation,
          fields: {
            isInternationalConference: flagField("مؤتمر دولي", 10),
            isLocalConference: flagField("مؤتمر محلي", 10),
            isOrganizing: flagField("تنظيم مؤتمر أو ورشة أو رئاسة جلسات", 10),
          },
        },
        academicActivities: {
          type: "object",
          label: LABELS.academicActivities,
          hint: HINTS.academicActivities,
          fields: {
            thesisSupervision: {
              type: "object",
              label: LABELS.thesisSupervision,
              fields: { isSupervised: flagField("الإشراف على رسائل علمية", 10) },
            },
            publishedWorks: {
              type: "array",
              label: LABELS.publishedWorks,
              maxItems: LIMITS.publishedWorks,
              hint: `يُرجى إضافة المؤلفات العلمية (حتى ${LIMITS.publishedWorks} مؤلف).`,
              fields: {
                scope: enumField(LABELS.scope, PUBLICATION_SCOPES, HINTS.scope),
                link: urlField(LABELS.link, HINTS.link),
                publishingHousesName: textField(
                  LABELS.publishingHousesName,
                  LIMITS.text,
                  HINTS.publishingHousesName,
                ),
                publisherName: textField(
                  LABELS.publisherName,
                  LIMITS.text,
                  HINTS.publisherName,
                ),
                publishYear: numberField(LABELS.publishYear, {
                  min: LIMITS.publishYearMin,
                  max: LIMITS.publishYearMax,
                  integer: true,
                  hint: HINTS.publishYear,
                }),
                file: fileField(LABELS.file),
              },
            },
            reviewActivities: {
              type: "object",
              label: LABELS.reviewActivities,
              fields: {
                isInternational: flagField("تحكيم مجلات دولية", 10),
                isThesis: flagField("تحكيم رسائل علمية", 10),
                isBook: flagField("تحكيم كتب", 10),
              },
            },
          },
        },
        fundedResearch: {
          type: "object",
          label: LABELS.fundedResearch,
          fields: {
            isMain: flagField("باحث رئيسي في بحث ممول", 10),
            isParticipant: flagField("مشارك في بحث ممول", 10),
            isCenterOrLab: flagField("عمل في مركز أو معمل بحثي", 10),
          },
        },
        communityActivities: {
          type: "array",
          label: LABELS.communityActivities,
          maxItems: LIMITS.communityActivities,
          hint: `يُرجى إضافة الأنشطة المجتمعية (حتى ${LIMITS.communityActivities} نشاط). ملف الإثبات اختياري.`,
          fields: {
            title: f("title", {
              type: "array",
              maxItems: LIMITS.activityTypes,
              allowedValues: COMMUNITY_ACTIVITY_TITLES,
            }),
            count: numberField(LABELS.count, {
              min: 0,
              max: 10,
              integer: true,
              hint: "يُرجى ألا يزيد العدد عن 10.",
            }),
            file: { ...fileField(LABELS.file), alwaysVisible: true },
          },
        },
        administrativePositions: {
          type: "array",
          label: LABELS.administrativePositions,
          hint: "يُرجى إضافة المناصب الإدارية التي شغلها المتقدم مع مستند الإثبات لكل منصب.",
          fields: {
            title: {
              type: "array",
              label: LABELS.administrativePosition,
              hint: HINTS.administrativePosition,
              allowedValues: ADMINISTRATIVE_POSITIONS,
              items: { type: "string", label: LABELS.administrativePosition },
            },
            file: fileField(LABELS.file),
          },
        },
      },
    },
  },
};

 

const SCIENTIFIC_REQUIRED_TEXT_FIELDS = [
  ["researchTitle", LABELS.researchTitle],
  ["researchUrl", LABELS.researchUrl],
  ["publishDate", LABELS.publishDate],
  ["DOIFactor", LABELS.DOIFactor],
  ["pageCountFrom", LABELS.pageCountFrom, true],
  ["pageCountTo", LABELS.pageCountTo, true],
  ["journalTitle", LABELS.journalTitle],
  ["journalUrl", LABELS.journalUrl],
  ["journal_ISSN", LABELS.journal_ISSN],
  ["journalRole", LABELS.journalRole],
];

const SUPERIORITY_REQUIRED_TEXT_FIELDS = [
  ["journalTitle", LABELS.journalTitle],
  ["journalUrl", LABELS.journalUrl],
  ["journalRole", LABELS.journalRole, true],
  ["researchTitle", LABELS.researchTitle],
  ["researchUrl", LABELS.researchUrl],
  ["publishDate", LABELS.publishDate],
  ["journal_ISSN", LABELS.journal_ISSN],
  ["pageCountFrom", LABELS.pageCountFrom, true],
  ["pageCountTo", LABELS.pageCountTo, true],
  ["DOIFactor", LABELS.DOIFactor],
];

 
const SUPERIORITY_REQUIRED_ITEM_FILES = [
  ["scientificActivity.awardsGrantsPatents.isGlobal.award", "جوائز عالمية"],
  ["scientificActivity.awardsGrantsPatents.isGlobal.grants", "منح عالمية"],
  ["scientificActivity.awardsGrantsPatents.isGlobal.patents", "براءات اختراع عالمية"],
  ["scientificActivity.awardsGrantsPatents.isRegional.award", "جوائز إقليمية"],
  ["scientificActivity.awardsGrantsPatents.isRegional.grants", "منح إقليمية"],
  ["scientificActivity.awardsGrantsPatents.isLocal.award", "جوائز محلية"],
  ["scientificActivity.scientificBodyMembership.isInternational", "عضوية هيئة علمية دولية"],
  ["scientificActivity.scientificBodyMembership.isSpecial", "عضوية جمعية علمية متخصصة"],
  ["scientificActivity.conferenceParticipation.isInternationalConference", "مؤتمر دولي"],
  ["scientificActivity.conferenceParticipation.isLocalConference", "مؤتمر محلي"],
  ["scientificActivity.conferenceParticipation.isOrganizing", "تنظيم مؤتمر أو ورشة أو رئاسة جلسات"],
  ["scientificActivity.thesisSupervision.isSupervised", "الإشراف على رسائل علمية"],
  ["scientificActivity.reviewActivities.isInternational", "تحكيم مجلات دولية"],
  ["scientificActivity.reviewActivities.isThesis", "تحكيم رسائل علمية"],
  ["scientificActivity.reviewActivities.isBook", "تحكيم كتب"],
  ["scientificActivity.fundedResearch.isMain", "باحث رئيسي في بحث ممول"],
  ["scientificActivity.fundedResearch.isParticipant", "مشارك في بحث ممول"],
  ["scientificActivity.fundedResearch.isCenterOrLab", "عمل في مركز أو معمل بحثي"],
];

 
const ENCOURAGING_REQUIRED_TEXT_FIELDS = [
  ["journalTitle", LABELS.journalTitle],
  ["journalUrl", LABELS.journalUrl],
  ["journalRole", LABELS.journalRole, true],
  ["researchTitle", LABELS.researchTitle],
  ["researchUrl", LABELS.researchUrl],
  ["publishDate", LABELS.publishDate],
  ["journal_ISSN", LABELS.journal_ISSN],
  ["pageCountFrom", LABELS.pageCountFrom, true],
  ["pageCountTo", LABELS.pageCountTo, true],
  ["DOIFactor", LABELS.DOIFactor],
];

const ENCOURAGING_REQUIRED_ITEM_FILES = [
  ["scientificActivity.awardsGrantsPatents.isGlobal.award", "جوائز عالمية"],
  ["scientificActivity.awardsGrantsPatents.isGlobal.grants", "منح عالمية"],
  ["scientificActivity.awardsGrantsPatents.isGlobal.patents", "براءات اختراع عالمية"],
  ["scientificActivity.awardsGrantsPatents.isRegional.award", "جوائز إقليمية"],
  ["scientificActivity.awardsGrantsPatents.isRegional.grants", "منح إقليمية"],
  ["scientificActivity.awardsGrantsPatents.isLocal.award", "جوائز محلية"],
  ["scientificActivity.scientificBodyMembership.isInternational", "عضوية هيئة علمية دولية"],
  ["scientificActivity.scientificBodyMembership.isSpecial", "عضوية جمعية علمية متخصصة"],
  ["scientificActivity.conferenceParticipation.isInternationalConference", "مؤتمر دولي"],
  ["scientificActivity.conferenceParticipation.isLocalConference", "مؤتمر محلي"],
  ["scientificActivity.conferenceParticipation.isParticipatingConference", "مشاركة في مؤتمر"],
  [
    "scientificActivity.academicActivities.thesisSupervision.isSupervised",
    "الإشراف على رسائل علمية",
  ],
  [
    "scientificActivity.academicActivities.reviewActivities.isInternational",
    "تحكيم مجلات دولية",
  ],
  ["scientificActivity.fundedResearch.isMain", "باحث رئيسي في بحث ممول"],
  ["scientificActivity.fundedResearch.isParticipant", "مشارك في بحث ممول"],
  ["scientificActivity.fundedResearch.isCenterOrLab", "عمل في مركز أو معمل بحثي"],
];

 
const HUMAN_REQUIRED_TEXT_FIELDS = [
  ["journalTitle", LABELS.journalTitle],
  ["journalUrl", LABELS.journalUrl],
  ["researchTitle", LABELS.researchTitle],
  ["researchUrl", LABELS.researchUrl],
  ["publishDate", LABELS.publishDate],
  ["journal_ISSN", LABELS.journal_ISSN],
  ["pageCountFrom", LABELS.pageCountFrom, true],
  ["pageCountTo", LABELS.pageCountTo, true],
  ["DOIFactor", LABELS.DOIFactor],
];

 
const HUMAN_REQUIRED_ITEM_FILES = [];
const GENERAL_REQUIRED_ITEM_FILES = [];

const auth = {
  key: "auth",
  title: "الحساب وكلمة المرور",
  fields: {
    email: f("email", { type: "email", required: true, pattern: "universityEmail" }),
    password: f("password", {
      type: "password",
      required: true,
      minLength: PASSWORD_MIN,
      maxLength: PASSWORD_MAX_BYTES,
      lengthUnit: "بايت",
    }),
    newPassword: f("newPassword", {
      type: "password",
      required: true,
      minLength: PASSWORD_MIN,
      maxLength: PASSWORD_MAX_BYTES,
      lengthUnit: "بايت",
    }),
    confirmPassword: f("confirmPassword", {
      type: "password",
      required: true,
      rule: "passwordMatch",
    }),
    otp: f("otp", { type: "text", required: true, pattern: "otp" }),
    userId: f("userId", { type: "objectId", required: true, pattern: "objectId" }),
    fullName: f("fullName", { type: "text", required: true, maxLength: LIMITS.fullName }),
    phoneNumber: f("phoneNumber", { type: "text", required: true, pattern: "phone" }),
    NID: f("NID", { type: "text", required: true, pattern: "nid" }),
    scientificDegree: f("scientificDegree", {
      type: "enum",
      required: true,
      allowedValues: SCIENTIFIC_DEGREES,
    }),
    university: f("university", { type: "objectId", required: true, pattern: "objectId" }),
    college: f("college", { type: "objectId", required: true, pattern: "objectId" }),
    department: f("department", { type: "objectId", required: true, pattern: "objectId" }),
    role: f("role", { type: "enum", required: true, allowedValues: USER_ROLES }),
  },
};

const profile = {
  key: "profile",
  title: "الملف الشخصي",
  fields: {
    fullName: { ...auth.fields.fullName },
    email: { ...auth.fields.email },
    phoneNumber: { ...auth.fields.phoneNumber },
    NID: { ...auth.fields.NID },
    scientificDegree: { ...auth.fields.scientificDegree },
    university: { ...auth.fields.university },
    college: { ...auth.fields.college },
    department: { ...auth.fields.department },
    
    password: { ...auth.fields.password, required: false },
    confirmPassword: { ...auth.fields.confirmPassword, required: false },
  },
};

const usersManagement = {
  key: "usersManagement",
  title: "إدارة المستخدمين",
  fields: {
    email: { ...auth.fields.email },
    password: { ...auth.fields.password },
    fullName: { ...auth.fields.fullName },
    phoneNumber: { ...auth.fields.phoneNumber },
    NID: { ...auth.fields.NID },
    scientificDegree: { ...auth.fields.scientificDegree },
    university: { ...auth.fields.university },
    college: { ...auth.fields.college },
    department: { ...auth.fields.department },
    role: { ...auth.fields.role },
  },
};

const awardManagement = {
  key: "awardManagement",
  title: "إدارة الجوائز",
  fields: {
    awardTitle: f("awardTitle", {
      type: "text",
      required: true,
      minLength: LIMITS.awardTitleMin,
      maxLength: LIMITS.awardTitleMax,
    }),
    description: f("description", {
      type: "text",
      required: true,
      minLength: LIMITS.awardDescriptionMin,
      maxLength: LIMITS.awardDescriptionMax,
    }),
    prize: f("prize", { type: "objectId", required: true, pattern: "objectId" }),
    category: f("category", { type: "objectId", pattern: "objectId" }),
    startDate: f("startDate", {
      type: "date",
      required: true,
      format: "YYYY-MM-DD",
      pattern: "isoDate",
    }),
    endDate: f("endDate", {
      type: "date",
      required: true,
      format: "YYYY-MM-DD",
      pattern: "isoDate",
    }),
    awardStatus: f("awardStatus", {
      type: "enum",
      required: true,
      allowedValues: AWARD_STATUS_VALUES,
    }),
  },
};

const categoryManagement = {
  key: "categoryManagement",
  title: "إدارة الفئات",
  fields: {
    categoryTitle: f("categoryTitle", {
      type: "enum",
      required: true,
      allowedValues: CATEGORY_TITLES,
    }),
    prize: f("prize", { type: "objectId", required: true, pattern: "objectId" }),
  },
};

const prizeManagement = {
  key: "prizeManagement",
  title: "إدارة أنواع الجوائز",
  fields: {
    prizeTitle: f("prizeTitle", {
      type: "enum",
      required: true,
      allowedValues: PRIZE_TITLES,
    }),
  },
};

const academicStructure = {
  key: "academicStructure",
  title: "الهيكل الأكاديمي",
  fields: {
    structureTitle: f("structureTitle", {
      type: "text",
      required: true,
      maxLength: LIMITS.structureTitle,
    }),
    university: { ...auth.fields.university },
    college: { ...auth.fields.college },
    department: { ...auth.fields.department },
  },
};

const grievance = {
  key: "grievance",
  title: "التظلم",
  fields: {
    reason: f("reason", {
      type: "text",
      required: true,
      minLength: LIMITS.reasonMin,
      maxLength: LIMITS.reasonMax,
    }),
  },
};

const judgeAssignment = {
  key: "judgeAssignment",
  title: "تعيين المحكّمين",
   
  activeJudgesCount: JUDGES_COUNT,
  minJudgesCount: 1,
  replacementAllowed: true,
  fields: {
    judgeIds: f("judgeIds", {
      type: "array",
      required: true,
      minItems: 1,
      maxItems: JUDGES_COUNT,
      messages: {
        minItems: "يجب تعيين محكّم واحد على الأقل",
        maxItems: `لا يمكن تعيين أكثر من ${judgesCountLabel(JUDGES_COUNT)}`,
        range: judgesRangeMessage(JUDGES_COUNT),
      },
    }),
  },
};

const scientificPublishingJudgeAssignment = {
  key: "scientificPublishingJudgeAssignment",
  title: "تعيين محكّم طلب النشر العلمي",
  activeJudgesCount: SCIENTIFIC_PUBLISHING_JUDGES_COUNT,
  replacementAllowed: false,
  fields: {
    judgeIds: f(
      "judgeIds",
      {
        type: "array",
        required: true,
        minItems: SCIENTIFIC_PUBLISHING_JUDGES_COUNT,
        maxItems: SCIENTIFIC_PUBLISHING_JUDGES_COUNT,
        messages: { exactCount: judgesCountMessage(SCIENTIFIC_PUBLISHING_JUDGES_COUNT) },
      },
      "scientificPublishingJudgeIds",
    ),
  },
};

const applicationReview = {
  key: "applicationReview",
  title: "مراجعة الطلب",
  fields: {
    status: f(
      "status",
      { type: "enum", required: true, allowedValues: REVIEW_STATUSES },
      "reviewStatus",
    ),
    reason: f("reason", { type: "text", maxLength: LIMITS.reasonMax }),
    journalStatus: f("journalStatus", {
      type: "enum",
      required: true,
      allowedValues: JOURNAL_STATUSES,
    }),
    journalRejectionReason: f("journalRejectionReason", {
      type: "text",
      maxLength: LIMITS.reasonMax,
    }),
  },
};

const scoreField = (key, max, hint) => ({
  type: "number",
  required: true,
  min: 0,
  max,
  integer: true,
  label: LABELS[key],
  hint,
});

const { scipScore, internationalResearchEvaluationScore, scientificActivity: activityLimits } =
  EVALUATION_LIMITS;

const superiorityEvaluation = {
  key: "superiorityEvaluation",
  title: "تقييم طلب التفوق",
  maxTotal: EVALUATION_LIMITS.finalScore,
  groups: [
    { key: "scipScore", title: "النشر العلمي", maxTotal: scipScore.total },
    {
      key: "internationalResearchEvaluationScore",
      title: "الأبحاث الدولية",
      maxTotal: internationalResearchEvaluationScore.total,
    },
    { key: "scientificActivity", title: "النشاط العلمي", maxTotal: activityLimits.total },
  ],
  fields: {
    hindexScore: scoreField(
      "hindexScore",
      scipScore.hindexScore,
      `نقطة واحدة لكل درجة h-index (بحد أقصى ${scipScore.hindexScore}).`,
    ),
    citationsScore: scoreField(
      "citationsScore",
      scipScore.citationsScore,
      `نقطة واحدة لكل 50 اقتباسًا كاملًا (بحد أقصى ${scipScore.citationsScore}).`,
    ),
    researchRoleScore: scoreField(
      "researchRoleScore",
      internationalResearchEvaluationScore.researchRoleScore,
      "0.5 لكل بحث يكون فيه الباحث الأول أو المراسِل (corresponding)، للأبحاث المعتمدة فقط.",
    ),
    quartileScore: scoreField(
      "quartileScore",
      internationalResearchEvaluationScore.quartileScore,
      "WOS فقط: q1 = 4، q2 = 3، q3 = 2، q4 = 1، other = 0 (للأبحاث المعتمدة فقط).",
    ),
    awardsGrantsPatents: scoreField(
      "awardsGrantsPatents",
      activityLimits.awardsGrantsPatents,
      "عالمي = 2، إقليمي = 1، محلي = 0.5.",
    ),
    scientificBodyMembership: scoreField(
      "scientificBodyMembership",
      activityLimits.scientificBodyMembership,
      "مجلس تحرير دولي = 1، جمعية متخصصة = 1، مجلس تحرير محلي = 0.5.",
    ),
    conferenceParticipation: scoreField(
      "conferenceParticipation",
      activityLimits.conferenceParticipation,
      "مؤتمر دولي = 1، محلي = 0.5، تنظيم أو رئاسة = 0.5.",
    ),
    thesisSupervision: scoreField(
      "thesisSupervision",
      activityLimits.thesisSupervision,
      "نقطة واحدة لكل 3 رسائل (نقاط كاملة فقط).",
    ),
    publishedWorks: scoreField(
      "publishedWorks",
      activityLimits.publishedWorks,
      "دولي = 2، محلي = 1، فصل كتاب = 0.5، مراجعة = 0.5.",
    ),
    reviewActivities: scoreField(
      "reviewActivities",
      activityLimits.reviewActivities,
      "0.5 لكل مراجعة (دورية أو رسالة أو كتاب).",
    ),
    fundedResearch: scoreField(
      "fundedResearch",
      activityLimits.fundedResearch,
      "باحث رئيسي = 1، مشارك = 0.5، مركز أو معمل = 2.",
    ),
    communityActivities: scoreField(
      "communityActivities",
      activityLimits.communityActivities,
      "نقطة واحدة لكل نشاط.",
    ),
  },
};

const encouragingEvaluation = {
  key: "encouragingEvaluation",
  title: "تقييم طلب جائزة الجامعة التشجيعية",
  maxTotal: ENCOURAGING_EVALUATION_LIMITS.finalScore,
  groups: [
    {
      key: "scipScore",
      title: "النشر العلمي",
      maxTotal: ENCOURAGING_EVALUATION_LIMITS.scipScore.total,
    },
    {
      key: "internationalResearchEvaluationScore",
      title: "الأبحاث الدولية",
      maxTotal: ENCOURAGING_EVALUATION_LIMITS.internationalResearchEvaluationScore.total,
    },
    {
      key: "scientificActivity",
      title: "النشاط العلمي والمجتمعي",
      maxTotal: ENCOURAGING_EVALUATION_LIMITS.scientificActivity.total,
    },
  ],
  fields: {
    hindexScore: scoreField(
      "hindexScore",
      ENCOURAGING_EVALUATION_LIMITS.scipScore.hindexScore,
      `نقطة ونصف لكل درجة h-index (بحد أقصى ${ENCOURAGING_EVALUATION_LIMITS.scipScore.hindexScore}).`,
    ),
    citationsScore: scoreField(
      "citationsScore",
      ENCOURAGING_EVALUATION_LIMITS.scipScore.citationsScore,
      `نقطة واحدة لكل 25 اقتباسًا كاملًا (بحد أقصى ${ENCOURAGING_EVALUATION_LIMITS.scipScore.citationsScore}).`,
    ),
    researchRoleScore: scoreField(
      "researchRoleScore",
      ENCOURAGING_EVALUATION_LIMITS.internationalResearchEvaluationScore.researchRoleScore,
      "0.5 للباحث الأول + 0.5 للباحث المراسل لنفس البحث (بحد أقصى درجة واحدة لكل بحث)، للأبحاث المعتمدة خلال آخر 5 سنوات فقط.",
    ),
    quartileScore: scoreField(
      "quartileScore",
      ENCOURAGING_EVALUATION_LIMITS.internationalResearchEvaluationScore.quartileScore,
      "WOS فقط: q1 = 6، q2 = 5، q3 = 4، q4 = 3، other = 0 (للأبحاث المعتمدة خلال آخر 5 سنوات فقط).",
    ),
    awardsGrantsPatents: scoreField(
      "awardsGrantsPatents",
      ENCOURAGING_EVALUATION_LIMITS.scientificActivity.awardsGrantsPatents,
      "عالمي = 2، إقليمي = 1، محلي = 0.5.",
    ),
    scientificBodyMembership: scoreField(
      "scientificBodyMembership",
      ENCOURAGING_EVALUATION_LIMITS.scientificActivity.scientificBodyMembership,
      "مجلس تحرير دولي = 1، جمعية متخصصة = 0.5، مجلس تحرير محلي = 0.5.",
    ),
    conferenceParticipation: scoreField(
      "conferenceParticipation",
      ENCOURAGING_EVALUATION_LIMITS.scientificActivity.conferenceParticipation,
      "مؤتمر دولي = 1، محلي = 0.5، تنظيم أو رئاسة جلسة = 0.5.",
    ),
    academicActivities: scoreField(
      "academicActivities",
      ENCOURAGING_EVALUATION_LIMITS.scientificActivity.academicActivities,
      "درجة لكل رسالتين + مؤلف دولي = 2، محلي = 1، فصل/مراجعة = 0.5 + 0.5 لكل تحكيم مجلة دولية.",
    ),
    fundedResearch: scoreField(
      "fundedResearch",
      ENCOURAGING_EVALUATION_LIMITS.scientificActivity.fundedResearch,
      "باحث رئيسي = 1، مشارك = 0.5، معمل أو مركز = 1.",
    ),
    communityActivities: scoreField(
      "communityActivities",
      ENCOURAGING_EVALUATION_LIMITS.scientificActivity.communityActivities,
      "نقطة واحدة لكل نشاط مختلف.",
    ),
  },
};

const appreciation = {
  key: "appreciation",
  title: "جائزة الجامعة التقديرية (علوم)",
  maxEntries: 0,
  fields: {
    awardId: { type: "objectId", label: LABELS.awardId },
    status: { type: "text", label: LABELS.status },
    internationalPublishing: {
      type: "object",
      label: LABELS.internationalPublishing,
      fields: {
        hIndex: { type: "number", label: LABELS.hIndex, min: 0, integer: true, hint: HINTS.hIndex, requiredOnSubmit: true },
        citations: { type: "number", label: LABELS.citations, min: 0, integer: true, hint: HINTS.citations, requiredOnSubmit: true },
        file: fileField(LABELS.file),
      },
    },
    scientificActivity: {
      type: "object",
      label: LABELS.scientificActivity,
      fields: {
        awardsGrantsPatents: { type: "object", label: LABELS.awardsGrantsPatents },
        scientificBodyMembership: { type: "object", label: LABELS.scientificBodyMembership },
        conferenceParticipation: { type: "object", label: LABELS.conferenceParticipation },
        academicActivities: { type: "object", label: LABELS.academicActivities },
        thesisSupervision: { type: "object", label: LABELS.thesisSupervision },
        publishedWorks: { type: "array", label: LABELS.publishedWorks },
        reviewActivities: { type: "object", label: LABELS.reviewActivities },
        fundedResearch: { type: "object", label: LABELS.fundedResearch },
        communityActivities: { type: "array", label: LABELS.communityActivities },
        administrativePositions: {
          type: "array",
          label: LABELS.administrativePositions,
          hint: "يُرجى إضافة المناصب الإدارية التي شغلها المتقدم مع مستند الإثبات لكل منصب.",
          fields: {
            title: {
              type: "array",
              label: LABELS.administrativePosition,
              hint: HINTS.administrativePosition,
              allowedValues: ADMINISTRATIVE_POSITIONS,
              items: { type: "string", label: LABELS.administrativePosition },
            },
            file: fileField(LABELS.file),
          },
        },
      },
    },
  },
};

 
const appreciationHuman = {
  ...appreciation,
  key: "appreciationHuman",
  title: "جائزة الجامعة التقديرية (العلوم الإنسانية)",
  maxEntries: null,
  fields: {
    ...appreciation.fields,
    scientificActivity: {
      ...appreciation.fields.scientificActivity,
      fields: {
        ...appreciation.fields.scientificActivity.fields,
        publishedWorks: {
          type: "array",
          label: LABELS.publishedWorks,
          hint: "يُرجى إضافة المؤلفات العلمية المنشورة مع مستند الإثبات لكل مؤلف.",
          fields: {
            scope: enumField(LABELS.scope, PUBLICATION_SCOPES, HINTS.scope),
            publishingHousesName: textField(
              LABELS.publishingHousesName,
              LIMITS.text,
              HINTS.publishingHousesName,
            ),
            publisherName: textField(LABELS.publisherName, LIMITS.text, HINTS.publisherName),
            publishYear: {
              type: "number",
              label: LABELS.publishYear,
              min: LIMITS.publishYearMin,
              max: LIMITS.publishYearMax,
              integer: true,
              hint: HINTS.publishYear,
            },
            link: { ...textField(LABELS.link, LIMITS.url, HINTS.link), required: false },
            file: fileField(LABELS.file),
          },
        },
        
        
        reviewActivities: {
          type: "object",
          label: LABELS.reviewActivities,
          hint: HINTS.reviewActivities,
          fields: {
            isInternational: flagField(LABELS.reviewActivities),
            isLocal: flagField("تحكيم محلي"),
            isThesis: flagField("تحكيم رسائل علمية"),
            isBook: flagField("تحكيم كتب"),
            isPromotionCommittee: flagField("التحكيم للجان العلمية (الترقيات)"),
          },
        },
        conferenceParticipation: {
          type: "object",
          label: "المشاركة في المؤتمرات الدولية وورش العمل - المشاركة في المعارض الفنية",
          hint: "حضور مؤتمر دولي بإلقاء بحث=1، حضور مؤتمر محلي بإلقاء=0.5، تنظيم مؤتمر أو ورشة عمل علمية أو رئاسة جلسات=0.5، معرض فني دولي=2، معرض فني محلي=1 — بحد أقصى 5 درجات.",
          fields: {
            isInternationalConference: flagField("حضور مؤتمر دولي بإلقاء بحث", 5),
            isLocalConference: flagField("حضور مؤتمر محلي بإلقاء بحث", 10),
            isParticipatingConference: flagField("المشاركة في تنظيم مؤتمر أو ورشة عمل علمية أو رئاسة جلسات", 10),
            isInternationalArtsExhibition: flagField("معرض فني دولي", 10),
            isLocalArtsExhibition: flagField("معرض فني محلي", 10),
          },
        },
        fundedResearch: {
          type: "object",
          label: "المشاركة في المشروعات البحثية الممولة",
          hint: "باحث رئيسي في مشروع ممول من الأكاديمية أو تمويل دولي=2، باحث مشارك في مشروع ممول من الأكاديمية=1، مشارك في مشروع ممول من الجامعة=0.5.",
          fields: {
            isMain: flagField("باحث رئيسي في مشروع ممول من الأكاديمية أو تمويل دولي", 5),
            isParticipant: flagField("باحث مشارك في مشروع ممول من الأكاديمية", 10),
            isUni: flagField("مشارك في مشروع ممول من الجامعة", 20),
            isCenterOrLab: flagField("مركز أو معمل بحثي", 10),
          },
        },
        academicActivities: {
          type: "object",
          label: LABELS.academicActivities,
          hint: "يُرجى إضافة أعمال تحقيق أو ترجمة الكتب، مع مستند إثبات لكل عمل.",
          fields: {
            bookTranslations: {
              type: "array",
              label: LABELS.bookTranslations,
              hint: "أضِف أعمال تحقيق أو ترجمة الكتب مع عنوان الكتاب ومستند الإثبات لكل عمل.",
              maxItems: LIMITS.bookTranslations,
              fields: {
                title: textField(LABELS.bookTitle, LIMITS.text, HINTS.bookTitle),
                file: fileField(LABELS.file),
              },
            },
          },
        },
        communityActivities: {
          type: "array",
          label: LABELS.communityActivities,
          hint: "يُرجى إضافة الأنشطة المجتمعية التي شاركت فيها مع توثيقها.",
          fields: {
            title: {
              type: "array",
              label: LABELS.title,
              hint: HINTS.title,
              items: { type: "string", label: LABELS.title },
            },
            count: { type: "number", label: LABELS.count, min: 0, hint: HINTS.count },
            file: fileField(LABELS.file),
          },
        },
      },
    },
  },
};

 
const appreciationHumanResearchRules = researchEntryFields({
  impactFactorRequired: true,
  withHumanV2Fields: true,
});
delete appreciationHumanResearchRules[researchPath("journalRole")];
appreciationHumanResearchRules[researchPath("quartile")] = {
  ...appreciationHumanResearchRules[researchPath("quartile")],
  requiredOnSubmit: false,
};

delete appreciationHuman.fields.internationalPublishing;
Object.assign(appreciationHuman.fields, {
  internationalResearchEvaluation: {
    type: "array",
    label: LABELS.internationalResearchEvaluation,
    hint: "يُرجى إضافة أبحاثكم الدولية المفهرسة مع بيانات كل بحث ومستنداته.",
  },
  councilApprovedResearch: {
    type: "array",
    label: "أبحاث المجلس الأعلى للجامعات",
    hint: "يُرجى إضافة أبحاث المجلس الأعلى المفهرسة مع بيانات كل بحث ومستنداته.",
  },
  ...appreciationHumanResearchRules,
});

 
const {
  count: encouragingHumanRemovedCount,
  ...encouragingHumanCommunityActivityFields
} = appreciationHuman.fields.scientificActivity.fields.communityActivities.fields;

const scientificInternationalResearchRules = withResearchPath(
  researchEntryFields({ impactFactorRequired: true, withHumanV2Fields: true }),
  "scientificInternationalResearch",
);
delete scientificInternationalResearchRules["scientificInternationalResearch.journalRole"];
scientificInternationalResearchRules["scientificInternationalResearch.councilRatingBand"] = {
  ...enumField(LABELS.councilRatingBand, ["1-3", "4-7"], "يُرجى اختيار فئة المجلس الأعلى: 1-3 أو 4-7."),
  requiredOnSubmit: true,
};
scientificInternationalResearchRules["scientificInternationalResearch.classification"] = {
  ...enumField("تصنيف البحث", ["scopusWos", "council"], "يُرجى اختيار تصنيف البحث: Scopus/WOS أو المجلس الأعلى للجامعات."),
  requiredOnSubmit: true,
};
scientificInternationalResearchRules["scientificInternationalResearch.isScopusIndexed"] = {
  type: "boolean",
  label: "مفهرسة في Scopus/WOS",
  requiredOnSubmit: true,
};
scientificInternationalResearchRules["scientificInternationalResearch.file"] = fileField(LABELS.file);

const encouragingHuman = {
  ...appreciationHuman,
  key: "encouragingHuman",
  title: "جائزة الجامعة التشجيعية (العلوم الإنسانية)",
  fields: {
    ...appreciationHuman.fields,
    scientificInternationalResearch: {
      type: "array",
      label: "الأبحاث الدولية (التقييم العلمي)",
      hint: "يُرجى إضافة أبحاثكم الدولية لآخر 5 سنوات مع اختيار تصنيف كل بحث ومستنداته.",
    },
    ...scientificInternationalResearchRules,
    scientificActivity: {
      ...appreciationHuman.fields.scientificActivity,
      fields: {
        ...appreciationHuman.fields.scientificActivity.fields,
        communityActivities: {
          ...appreciationHuman.fields.scientificActivity.fields.communityActivities,
          fields: encouragingHumanCommunityActivityFields,
        },
      },
    },
  },
};

 
const humanScoreField = (path, max) => ({
  type: "number",
  required: true,
  min: 0,
  max,
  label:
    HUMAN_APPRECIATION_SCORING.scoreInfo[path]?.label || path,
  hint: HUMAN_APPRECIATION_SCORING.scoreInfo[path]?.hint || "",
});

const appreciationHumanEvaluation = {
  key: "appreciationHumanEvaluation",
  title: "تقييم جائزة الجامعة التقديرية (العلوم الإنسانية)",
  maxTotal: HUMAN_APPRECIATION_SCORING.limits.finalScore,
  groups: [
    {
      key: "councilApprovedResearchScore",
      title: "النشر العلمي الدولي",
      maxTotal: HUMAN_APPRECIATION_SCORING.limits.publishing,
    },
    {
      key: "scientificActivity",
      title: "الأنشطة العلمية والمجتمعية",
      maxTotal: HUMAN_APPRECIATION_SCORING.limits.activity.total,
    },
    {
      key: "communityActivities",
      title: "الأنشطة الإدارية والمجتمعية",
      maxTotal: HUMAN_APPRECIATION_SCORING.limits.community.total,
    },
  ],
  fields: {
    councilApprovedResearchScore: humanScoreField(
      "councilApprovedResearchScore",
      HUMAN_APPRECIATION_SCORING.limits.publishing,
    ),
    scientificActivity: {
      type: "object",
      label: HUMAN_APPRECIATION_SCORING.scoreInfo["scientificActivity.total"].label,
      fields: Object.fromEntries(
        HUMAN_APPRECIATION_SCORING.activityItems.map((item) => [
          item.key,
          humanScoreField(`scientificActivity.${item.key}`, item.max),
        ]),
      ),
    },
    communityActivities: {
      type: "object",
      label: HUMAN_APPRECIATION_SCORING.scoreInfo["communityActivities.total"].label,
      fields: {
        communityActivitiesSub: humanScoreField(
          "communityActivities.communityActivitiesSub",
          HUMAN_APPRECIATION_SCORING.limits.community.communityActivitiesSub,
        ),
        administrativePositions: humanScoreField(
          "communityActivities.administrativePositions",
          HUMAN_APPRECIATION_SCORING.limits.community.administrativePositions,
        ),
      },
    },
  },
};

const FORMS = {
  scientificPublishing,
  
  
  superiority,
  superiorityHuman,
  auth,
  profile,
  usersManagement,
  awardManagement,
  categoryManagement,
  prizeManagement,
  academicStructure,
  grievance,
  judgeAssignment,
  scientificPublishingJudgeAssignment,
  applicationReview,
  superiorityEvaluation,
  encouraging,
  encouragingHuman,
  encouragingEvaluation,
  
  
  
  appreciationHuman,
  appreciationHumanEvaluation,
  appreciation: {"key":"appreciation","title":"جائزة الجامعة التقديرية (علوم)","maxEntries":null,"fields":{"awardId":{"type":"objectId","label":"الجائزة","required":true,"requiredOnSubmit":true,"hint":"يُرجى اختيار الجائزة المتاحة للتقديم من القائمة.","messages":{"required":"الجائزة مطلوبة","pattern":"الجائزة غير صالحة، معرّف من 24 خانة (أرقام وحروف a-f) (مثال: 66a1b2c3d4e5f60718293a4b)"}},"status":{"type":"text","label":"حالة الطلب","messages":{"required":"حالة الطلب مطلوبة","type":"حالة الطلب يجب أن تكون نصًا"}},"internationalPublishing":{"type":"object","label":"النشر العلمي الدولي","hint":"درجة واحدة لكل H-index (بحد أقصى 25)، ودرجة واحدة لكل 100 استشهاد Citations (بحد أقصى 15)، مع مستند إثباته.","fields":{"hIndex":{"type":"number","label":"عدد H-index","min":0,"integer":true,"hint":"درجة واحدة لكل H-index، بحد أقصى 25 درجة.","requiredOnSubmit":true,"messages":{"required":"عدد H-index مطلوب","min":"عدد H-index أقل من الحد الأدنى المسموح (0)","type":"عدد H-index يجب أن يكون رقمًا","integer":"عدد H-index يجب أن يكون رقمًا صحيحًا دون كسور"}},"citations":{"type":"number","label":"عدد الاستشهادات Citations","min":0,"integer":true,"hint":"درجة واحدة لكل 100 استشهاد Citations، بحد أقصى 15 درجة.","requiredOnSubmit":true,"messages":{"required":"عدد الاستشهادات Citations مطلوب","min":"عدد الاستشهادات Citations أقل من الحد الأدنى المسموح (0)","type":"عدد الاستشهادات Citations يجب أن يكون رقمًا","integer":"عدد الاستشهادات Citations يجب أن يكون رقمًا صحيحًا دون كسور"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"النشر العلمي الدولي مطلوب"}},"scientificActivity":{"type":"object","label":"النشاط العلمي","hint":"الأنشطة العلمية (ب) بمجموع 40 درجة، والأنشطة الإدارية والمجتمعية (ج) بمجموع 20 درجة.","fields":{"awardsGrantsPatents":{"type":"object","label":"الجوائز والمنح وبراءات الاختراع","fields":{"isGlobal":{"type":"object","label":"جوائز عالمية","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"award":{"type":"object","label":"جوائز","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"جوائز مطلوب"}},"grants":{"type":"object","label":"منح","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"منح مطلوب"}},"patents":{"type":"object","label":"براءات اختراع","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"براءات اختراع مطلوب"}}},"messages":{"required":"جوائز عالمية مطلوب"}},"isRegional":{"type":"object","label":"جوائز إقليمية","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"award":{"type":"object","label":"جوائز","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"جوائز مطلوب"}},"grants":{"type":"object","label":"منح","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"منح مطلوب"}}},"messages":{"required":"جوائز إقليمية مطلوب"}},"isLocal":{"type":"object","label":"جوائز محلية","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"award":{"type":"object","label":"جوائز","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"جوائز مطلوب"}}},"messages":{"required":"جوائز محلية مطلوب"}}},"messages":{"required":"الجوائز والمنح وبراءات الاختراع مطلوبة"},"hint":"عالمي=2، إقليمي=1، محلي=0.5؛ جوائز النشر الجامعية لا تُحتسب. بحد أقصى 5 درجات."},"scientificBodyMembership":{"type":"object","label":"الانضمام لهيئات النشر الدولية أو عضوية الجمعيات العلمية المتخصصة","fields":{"isInternational":{"type":"object","label":"عضوية هيئة علمية دولية","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"عضوية هيئة علمية دولية مطلوبة"}},"isSpecial":{"type":"object","label":"عضوية جمعية علمية متخصصة","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"عضوية جمعية علمية متخصصة مطلوبة"}},"isLocal":{"type":"object","label":"عضوية محلية","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"عضوية محلية مطلوبة"}}},"messages":{"required":"عضوية الهيئات العلمية مطلوبة"},"hint":"هيئة تحرير مجلة دولية في Scopus/WoS=1، عضوية جمعية علمية متخصصة=1، هيئة تحرير مجلة محلية=0.5. بحد أقصى 5 درجات."},"conferenceParticipation":{"type":"object","label":"المشاركة في المؤتمرات الدولية وورش العمل","hint":"حضور مؤتمر دولي=1، حضور مؤتمر محلي=0.5، تنظيم مؤتمر أو ورشة عمل أو رئاسة جلسات=0.5. بحد أقصى 5 درجات.","fields":{"isInternationalConference":{"type":"object","label":"مؤتمر دولي","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"مؤتمر دولي مطلوب"}},"isLocalConference":{"type":"object","label":"مؤتمر محلي","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"مؤتمر محلي مطلوب"}},"isOrganizing":{"type":"object","label":"تنظيم مؤتمر أو ورشة عمل","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"تنظيم مؤتمر أو ورشة عمل مطلوب"}}},"messages":{"required":"المشاركات في المؤتمرات مطلوبة"}},"academicActivities":{"type":"object","label":"الأنشطة الأكاديمية","hint":"يُرجى إضافة الإشراف على الرسائل والمؤلفات العلمية والتحكيم الخارجي في مكان واحد، مع رفع إثبات لكل بند.","fields":{"thesisSupervision":{"type":"object","label":"الإشراف على الرسائل العلمية","fields":{"isSupervised":{"type":"object","label":"الإشراف على رسائل علمية","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"الإشراف على رسائل علمية مطلوب"}}},"messages":{"required":"الإشراف على الرسائل العلمية مطلوب"}},"publishedWorks":{"type":"array","label":"المؤلفات العلمية","fields":{"scope":{"type":"enum","label":"نوع النشر","options":["international","local","chapter","review"],"hint":"يُرجى الاختيار من: international، local، chapter، review.","required":false,"messages":{"required":"نوع النشر مطلوب","allowedValues":"نوع النشر غير صالح، القيم المسموحة: international، local، chapter، review"}},"publishingHousesName":{"type":"text","label":"اسم دار النشر","maxLength":255,"hint":"يُرجى كتابة اسم دار النشر (حتى 255 حرفًا).","messages":{"required":"اسم دار النشر مطلوب","maxLength":"اسم دار النشر طويل جدًا، الحد الأقصى 255 حرف","type":"اسم دار النشر يجب أن يكون نصًا"}},"publisherName":{"type":"text","label":"اسم الناشر","maxLength":255,"hint":"يُرجى كتابة اسم الناشر (حتى 255 حرفًا).","messages":{"required":"اسم الناشر مطلوب","maxLength":"اسم الناشر طويل جدًا، الحد الأقصى 255 حرف","type":"اسم الناشر يجب أن يكون نصًا"}},"publishYear":{"type":"number","label":"سنة النشر","min":1900,"max":2100,"integer":true,"hint":"يُرجى إدخال سنة النشر بين 1900 و2100.","messages":{"required":"سنة النشر مطلوبة","min":"سنة النشر أقل من الحد الأدنى المسموح (1900)","max":"سنة النشر أكبر من الحد الأقصى المسموح (2100)","type":"سنة النشر يجب أن تكون رقمًا","integer":"سنة النشر يجب أن تكون رقمًا صحيحًا دون كسور"}},"link":{"type":"text","label":"الرابط","maxLength":2048,"hint":"يُرجى إدخال رابط كامل يبدأ بـ http:// أو https://.","required":false,"messages":{"required":"الرابط مطلوب","maxLength":"الرابط طويل جدًا، الحد الأقصى 2048 حرف","type":"الرابط يجب أن يكون نصًا"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"المؤلفات العلمية مطلوبة"}},"reviewActivities":{"type":"object","label":"أنشطة التحكيم","fields":{"isInternational":{"type":"object","label":"تحكيم مجلات دولية","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"تحكيم مجلات دولية مطلوب"}},"isThesis":{"type":"object","label":"تحكيم رسائل علمية","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"تحكيم رسائل علمية مطلوب"}},"isBook":{"type":"object","label":"تحكيم كتب","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"تحكيم كتب مطلوب"}},"isPromotionCommittee":{"type":"object","label":"تحكيم لجان ترقيات","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"تحكيم لجان ترقيات مطلوب"}}},"messages":{"required":"أنشطة التحكيم مطلوبة"}}},"messages":{"required":"الأنشطة الأكاديمية مطلوبة"}},"thesisSupervision":{"type":"object","label":"الإشراف على الرسائل العلمية","fields":{"isSupervised":{"type":"object","label":"الإشراف على رسائل علمية","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"الإشراف على رسائل علمية مطلوب"}}},"messages":{"required":"الإشراف على الرسائل العلمية مطلوب"},"hint":"درجة واحدة لكل 3 رسائل ماجستير أو دكتوراه. بحد أقصى 5 درجات."},"publishedWorks":{"type":"array","label":"مؤلفات علمية نشرتها دور نشر دولية","hint":"كتاب دولي=2، كتاب محلي=1، فصل من كتاب=0.5، ورقة مراجعة=0.5. بحد أقصى 5 درجات. يُرفق ملف PDF مع الرابط لكل مؤلف.","fields":{"scope":{"type":"enum","label":"نوع النشر","options":["international","local","chapter","review"],"hint":"يُرجى الاختيار من: international، local، chapter، review.","required":false,"messages":{"required":"نوع النشر مطلوب","allowedValues":"نوع النشر غير صالح، القيم المسموحة: international، local، chapter، review"}},"publishingHousesName":{"type":"text","label":"اسم دار النشر","maxLength":255,"hint":"يُرجى كتابة اسم دار النشر (حتى 255 حرفًا).","messages":{"required":"اسم دار النشر مطلوب","maxLength":"اسم دار النشر طويل جدًا، الحد الأقصى 255 حرف","type":"اسم دار النشر يجب أن يكون نصًا"}},"publisherName":{"type":"text","label":"اسم الناشر","maxLength":255,"hint":"يُرجى كتابة اسم الناشر (حتى 255 حرفًا).","messages":{"required":"اسم الناشر مطلوب","maxLength":"اسم الناشر طويل جدًا، الحد الأقصى 255 حرف","type":"اسم الناشر يجب أن يكون نصًا"}},"publishYear":{"type":"number","label":"سنة النشر","min":1900,"max":2100,"integer":true,"hint":"يُرجى إدخال سنة النشر بين 1900 و2100.","messages":{"required":"سنة النشر مطلوبة","min":"سنة النشر أقل من الحد الأدنى المسموح (1900)","max":"سنة النشر أكبر من الحد الأقصى المسموح (2100)","type":"سنة النشر يجب أن تكون رقمًا","integer":"سنة النشر يجب أن تكون رقمًا صحيحًا دون كسور"}},"link":{"type":"text","label":"الرابط","maxLength":2048,"hint":"يُرجى إدخال رابط كامل يبدأ بـ http:// أو https://.","required":false,"messages":{"required":"الرابط مطلوب","maxLength":"الرابط طويل جدًا، الحد الأقصى 2048 حرف","type":"الرابط يجب أن يكون نصًا"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"المؤلفات العلمية مطلوبة"}},"reviewActivities":{"type":"object","label":"التحكيم العلمي للمجلات المتخصصة والتحكيم الخارجي للرسائل والكتب ولجان الترقيات","fields":{"isInternational":{"type":"object","label":"تحكيم مجلات دولية","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"تحكيم مجلات دولية مطلوب"}},"isThesis":{"type":"object","label":"تحكيم رسائل علمية","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"تحكيم رسائل علمية مطلوب"}},"isBook":{"type":"object","label":"تحكيم كتب","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"تحكيم كتب مطلوب"}},"isPromotionCommittee":{"type":"object","label":"تحكيم لجان ترقيات","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"تحكيم لجان ترقيات مطلوب"}}},"messages":{"required":"أنشطة التحكيم مطلوبة"},"hint":"0.5 لكل مجلة مفهرسة في Scopus/WoS، و0.5 لكل رسالة أو كتاب أو لجنة علمية. بحد أقصى 5 درجات."},"fundedResearch":{"type":"object","label":"الحصول على منح المشروعات البحثية الممولة أو إنشاء المعامل والمراكز البحثية","fields":{"isMain":{"type":"object","label":"باحث رئيسي في بحث ممول","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"باحث رئيسي في بحث ممول مطلوب"}},"isParticipant":{"type":"object","label":"مشارك في بحث ممول","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"مشارك في بحث ممول مطلوب"}},"isCenterOrLab":{"type":"object","label":"عمل في مركز أو معمل بحثي","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"عمل في مركز أو معمل بحثي مطلوب"}},"isUni":{"type":"object","label":"بحث ممول من الجامعة","fields":{"active":{"type":"boolean","label":"مفعّل","hint":"يُرجى تفعيل الخيار إن كان ينطبق عليك.","messages":{"required":"مفعّل مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG/WEBP، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"بحث ممول من الجامعة مطلوب"}}},"messages":{"required":"البحث الممول مطلوب"},"hint":"باحث رئيسي (أكاديمية أو دولي)=1.5، باحث مشارك=1، مشروع ممول من الجامعة=0.5، إنشاء معمل تخصصي أو مركز بحثي=2. بحد أقصى 10 درجات."},"communityActivities":{"type":"array","label":"الأنشطة الإدارية والمجتمعية","hint":"درجة واحدة عن كل نشاط مختلف. بحد أقصى 15 درجة.","fields":{"title":{"type":"array","label":"نوع النشاط","hint":"يُرجى اختيار نوع النشاط من القائمة.","items":{"type":"enum","label":"نوع النشاط","options":["المشاركة في إعداد وتنفيذ البرامج الدراسية","المشروعات القومية","برامج ذات مردود مجتمعي","القوافل","عضوية لجان علمية بالجامعة أو خارجها","استشارات وخدمات مجتمعية وثقافية","الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني","المشاركة في الأعمال الإنشائية","المشاركة في أعمال الجودة","مدير وحدة الجودة بالكلية","رئيس معيار","عضو بأحد المعايير","الأنشطة الجامعية","أنشطة طلابية ومجتمعية","عضوية لجان ترقيات","مشاركة في أعمال إنشائية"]},"messages":{"required":"نوع النشاط مطلوب"}},"count":{"type":"number","label":"العدد","min":0,"hint":"يُرجى إدخال عدد صحيح غير سالب.","messages":{"required":"العدد مطلوب","min":"العدد أقل من الحد الأدنى المسموح (0)","type":"العدد يجب أن يكون رقمًا"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"الأنشطة الإدارية والمجتمعية مطلوبة"}},"administrativePositions":{"type":"array","label":"المناصب الإدارية","hint":"رئيس جامعة/نائب رئيس جامعة/مناصب مرموقة خارج الجامعة=5، عميد كلية/وكيل كلية=4، رئيس قسم/مدير برنامج أكاديمي=3. بحد أقصى 5 درجات.","fields":{"title":{"type":"array","label":"المنصب الإداري","hint":"يُرجى اختيار المنصب الإداري من القائمة (درجة كل منصب معروضة في وصف البند).","items":{"type":"enum","label":"المنصب الإداري","options":["رئيس جامعة","نائب رئيس جامعة","مناصب مرموقة خارج الجامعة","عميد كلية","وكيل كلية","رئيس قسم","مدير برنامج أكاديمي"]},"messages":{"required":"المنصب الإداري مطلوب"}},"file":{"type":"file","label":"ملف الإثبات","hint":"يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.","messages":{"required":"ملف الإثبات مطلوب","fileType":"ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG","fileSize":"حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"}}},"messages":{"required":"المناصب الإدارية مطلوبة"}}},"messages":{"required":"النشاط العلمي مطلوب"}}}},
  appreciationEvaluation: {"key": "appreciationEvaluation", "title": "تقييم جائزة التقديرية", "maxTotal": 100, "minimumPercentHint": "يجب حصول المتقدم أو المرشح على 75% من جملة التقييم.", "groups": [{"key": "scipScore", "title": "النشر العلمي الدولي", "maxTotal": 40}, {"key": "scientificActivity", "title": "الأنشطة العلمية", "maxTotal": 40}, {"key": "communityActivity", "title": "الأنشطة الإدارية والمجتمعية", "maxTotal": 20}], "fields": {"scipScore": {"type": "object", "label": "Ø¥Ø¬Ù…Ø§Ù„ÙŠ Ø§Ù„Ù†Ø´Ø± Ø§Ù„Ø¹Ù„Ù…ÙŠ Ø§Ù„Ø¯ÙˆÙ„ÙŠ", "fields": {"hindexScore": {"type": "number", "required": true, "min": 0, "max": 25, "label": "Ø¹Ø¯Ø¯ H-index", "hint": "Ø¯Ø±Ø¬Ø© ÙˆØ§Ø­Ø¯Ø© Ù„ÙƒÙ„ H-indexØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 25 Ø¯Ø±Ø¬Ø©", "messages": {"required": "Ø¹Ø¯Ø¯ H-index مطلوب", "min": "Ø¹Ø¯Ø¯ H-index أقل من الحد الأدنى المسموح (0)", "max": "Ø¹Ø¯Ø¯ H-index أكبر من الحد الأقصى المسموح (25)", "type": "Ø¹Ø¯Ø¯ H-index يجب أن يكون رقمًا"}}, "citationsScore": {"type": "number", "required": true, "min": 0, "max": 15, "label": "Ù…Ø¹Ø¯Ù„ Ø¹Ø¯Ø¯ Ø§Ù„Ø§Ø³ØªØ´Ù‡Ø§Ø¯Ø§Øª Citations", "hint": "Ø¯Ø±Ø¬Ø© ÙˆØ§Ø­Ø¯Ø© Ù„ÙƒÙ„ 100 Ø§Ø³ØªØ´Ù‡Ø§Ø¯ CitationsØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 15 Ø¯Ø±Ø¬Ø©", "messages": {"required": "Ù…Ø¹Ø¯Ù„ Ø¹Ø¯Ø¯ Ø§Ù„Ø§Ø³ØªØ´Ù‡Ø§Ø¯Ø§Øª Citations مطلوب", "min": "Ù…Ø¹Ø¯Ù„ Ø¹Ø¯Ø¯ Ø§Ù„Ø§Ø³ØªØ´Ù‡Ø§Ø¯Ø§Øª Citations أقل من الحد الأدنى المسموح (0)", "max": "Ù…Ø¹Ø¯Ù„ Ø¹Ø¯Ø¯ Ø§Ù„Ø§Ø³ØªØ´Ù‡Ø§Ø¯Ø§Øª Citations أكبر من الحد الأقصى المسموح (15)", "type": "Ù…Ø¹Ø¯Ù„ Ø¹Ø¯Ø¯ Ø§Ù„Ø§Ø³ØªØ´Ù‡Ø§Ø¯Ø§Øª Citations يجب أن يكون رقمًا"}}}, "messages": {"required": "إجمالي النشر العلمي الدولي مطلوب"}}, "scientificActivity": {"type": "object", "label": "إجمالي الأنشطة العلمية", "fields": {"awardsGrantsPatents": {"type": "number", "required": true, "min": 0, "max": 5, "label": "Ø§Ù„Ø¬ÙˆØ§Ø¦Ø² ÙˆØ§Ù„Ù…Ù†Ø­ ÙˆØ¨Ø±Ø§Ø¡Ø§Øª Ø§Ù„Ø§Ø®ØªØ±Ø§Ø¹", "hint": "Ø¹Ø§Ù„Ù…ÙŠ=2ØŒ Ø¥Ù‚Ù„ÙŠÙ…ÙŠ=1ØŒ Ù…Ø­Ù„ÙŠ=0.5Ø› Ø¬ÙˆØ§Ø¦Ø² Ø§Ù„Ù†Ø´Ø± Ø§Ù„Ø¬Ø§Ù…Ø¹ÙŠØ© Ù„Ø§ ØªÙØ­ØªØ³Ø¨ØŒ ÙˆØ¨Ø±Ø§Ø¡Ø§Øª Ø§Ù„Ø§Ø®ØªØ±Ø§Ø¹ Ø¨ØºÙŠØ± Ø¬Ù‡Ø© Ø¥ØµØ¯Ø§Ø± Ù…Ø³ØªØ¨Ø¹Ø¯Ø©ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 5", "messages": {"required": "Ø§Ù„Ø¬ÙˆØ§Ø¦Ø² ÙˆØ§Ù„Ù…Ù†Ø­ ÙˆØ¨Ø±Ø§Ø¡Ø§Øª Ø§Ù„Ø§Ø®ØªØ±Ø§Ø¹ مطلوب", "min": "Ø§Ù„Ø¬ÙˆØ§Ø¦Ø² ÙˆØ§Ù„Ù…Ù†Ø­ ÙˆØ¨Ø±Ø§Ø¡Ø§Øª Ø§Ù„Ø§Ø®ØªØ±Ø§Ø¹ أقل من الحد الأدنى المسموح (0)", "max": "Ø§Ù„Ø¬ÙˆØ§Ø¦Ø² ÙˆØ§Ù„Ù…Ù†Ø­ ÙˆØ¨Ø±Ø§Ø¡Ø§Øª Ø§Ù„Ø§Ø®ØªØ±Ø§Ø¹ أكبر من الحد الأقصى المسموح (5)", "type": "Ø§Ù„Ø¬ÙˆØ§Ø¦Ø² ÙˆØ§Ù„Ù…Ù†Ø­ ÙˆØ¨Ø±Ø§Ø¡Ø§Øª Ø§Ù„Ø§Ø®ØªØ±Ø§Ø¹ يجب أن يكون رقمًا"}}, "scientificBodyMembership": {"type": "number", "required": true, "min": 0, "max": 5, "label": "Ø§Ù„Ø§Ù†Ø¶Ù…Ø§Ù… Ù„Ù‡ÙŠØ¦Ø§Øª Ø§Ù„Ù†Ø´Ø± Ø§Ù„Ø¯ÙˆÙ„ÙŠØ© Ø£Ùˆ Ø¹Ø¶ÙˆÙŠØ© Ø§Ù„Ø¬Ù…Ø¹ÙŠØ§Øª Ø§Ù„Ø¹Ù„Ù…ÙŠØ© Ø§Ù„Ù…ØªØ®ØµØµØ©", "hint": "Ù‡ÙŠØ¦Ø© ØªØ­Ø±ÙŠØ± Ù…Ø¬Ù„Ø© Ø¯ÙˆÙ„ÙŠØ© Ù…ÙÙ‡Ø±Ø³Ø© ÙÙŠ Scopus/WoS=1ØŒ Ø¹Ø¶ÙˆÙŠØ© Ø¬Ù…Ø¹ÙŠØ© Ø¹Ù„Ù…ÙŠØ© Ù…ØªØ®ØµØµØ©=1ØŒ Ù‡ÙŠØ¦Ø© ØªØ­Ø±ÙŠØ± Ù…Ø¬Ù„Ø© Ù…Ø­Ù„ÙŠØ©=0.5ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 5", "messages": {"required": "Ø§Ù„Ø§Ù†Ø¶Ù…Ø§Ù… Ù„Ù‡ÙŠØ¦Ø§Øª Ø§Ù„Ù†Ø´Ø± Ø§Ù„Ø¯ÙˆÙ„ÙŠØ© Ø£Ùˆ Ø¹Ø¶ÙˆÙŠØ© Ø§Ù„Ø¬Ù…Ø¹ÙŠØ§Øª Ø§Ù„Ø¹Ù„Ù…ÙŠØ© Ø§Ù„Ù…ØªØ®ØµØµØ© مطلوب", "min": "Ø§Ù„Ø§Ù†Ø¶Ù…Ø§Ù… Ù„Ù‡ÙŠØ¦Ø§Øª Ø§Ù„Ù†Ø´Ø± Ø§Ù„Ø¯ÙˆÙ„ÙŠØ© Ø£Ùˆ Ø¹Ø¶ÙˆÙŠØ© Ø§Ù„Ø¬Ù…Ø¹ÙŠØ§Øª Ø§Ù„Ø¹Ù„Ù…ÙŠØ© Ø§Ù„Ù…ØªØ®ØµØµØ© أقل من الحد الأدنى المسموح (0)", "max": "Ø§Ù„Ø§Ù†Ø¶Ù…Ø§Ù… Ù„Ù‡ÙŠØ¦Ø§Øª Ø§Ù„Ù†Ø´Ø± Ø§Ù„Ø¯ÙˆÙ„ÙŠØ© Ø£Ùˆ Ø¹Ø¶ÙˆÙŠØ© Ø§Ù„Ø¬Ù…Ø¹ÙŠØ§Øª Ø§Ù„Ø¹Ù„Ù…ÙŠØ© Ø§Ù„Ù…ØªØ®ØµØµØ© أكبر من الحد الأقصى المسموح (5)", "type": "Ø§Ù„Ø§Ù†Ø¶Ù…Ø§Ù… Ù„Ù‡ÙŠØ¦Ø§Øª Ø§Ù„Ù†Ø´Ø± Ø§Ù„Ø¯ÙˆÙ„ÙŠØ© Ø£Ùˆ Ø¹Ø¶ÙˆÙŠØ© Ø§Ù„Ø¬Ù…Ø¹ÙŠØ§Øª Ø§Ù„Ø¹Ù„Ù…ÙŠØ© Ø§Ù„Ù…ØªØ®ØµØµØ© يجب أن يكون رقمًا"}}, "conferenceParticipation": {"type": "number", "required": true, "min": 0, "max": 5, "label": "Ø§Ù„Ù…Ø´Ø§Ø±ÙƒØ© ÙÙŠ Ø§Ù„Ù…Ø¤ØªÙ…Ø±Ø§Øª Ø§Ù„Ø¯ÙˆÙ„ÙŠØ© ÙˆÙˆØ±Ø´ Ø§Ù„Ø¹Ù…Ù„", "hint": "Ø­Ø¶ÙˆØ± Ù…Ø¤ØªÙ…Ø± Ø¯ÙˆÙ„ÙŠ=1ØŒ Ø­Ø¶ÙˆØ± Ù…Ø¤ØªÙ…Ø± Ù…Ø­Ù„ÙŠ=0.5ØŒ ØªÙ†Ø¸ÙŠÙ… Ù…Ø¤ØªÙ…Ø± Ø£Ùˆ ÙˆØ±Ø´Ø© Ø¹Ù…Ù„ Ø£Ùˆ Ø±Ø¦Ø§Ø³Ø© Ø¬Ù„Ø³Ø§Øª=0.5ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 5", "messages": {"required": "Ø§Ù„Ù…Ø´Ø§Ø±ÙƒØ© ÙÙŠ Ø§Ù„Ù…Ø¤ØªÙ…Ø±Ø§Øª Ø§Ù„Ø¯ÙˆÙ„ÙŠØ© ÙˆÙˆØ±Ø´ Ø§Ù„Ø¹Ù…Ù„ مطلوب", "min": "Ø§Ù„Ù…Ø´Ø§Ø±ÙƒØ© ÙÙŠ Ø§Ù„Ù…Ø¤ØªÙ…Ø±Ø§Øª Ø§Ù„Ø¯ÙˆÙ„ÙŠØ© ÙˆÙˆØ±Ø´ Ø§Ù„Ø¹Ù…Ù„ أقل من الحد الأدنى المسموح (0)", "max": "Ø§Ù„Ù…Ø´Ø§Ø±ÙƒØ© ÙÙŠ Ø§Ù„Ù…Ø¤ØªÙ…Ø±Ø§Øª Ø§Ù„Ø¯ÙˆÙ„ÙŠØ© ÙˆÙˆØ±Ø´ Ø§Ù„Ø¹Ù…Ù„ أكبر من الحد الأقصى المسموح (5)", "type": "Ø§Ù„Ù…Ø´Ø§Ø±ÙƒØ© ÙÙŠ Ø§Ù„Ù…Ø¤ØªÙ…Ø±Ø§Øª Ø§Ù„Ø¯ÙˆÙ„ÙŠØ© ÙˆÙˆØ±Ø´ Ø§Ù„Ø¹Ù…Ù„ يجب أن يكون رقمًا"}}, "thesisSupervision": {"type": "number", "required": true, "min": 0, "max": 5, "label": "Ø§Ù„Ø¥Ø´Ø±Ø§Ù Ø¹Ù„Ù‰ Ø§Ù„Ø±Ø³Ø§Ø¦Ù„ Ø§Ù„Ø¹Ù„Ù…ÙŠØ©", "hint": "Ø¯Ø±Ø¬Ø© ÙˆØ§Ø­Ø¯Ø© Ù„ÙƒÙ„ 3 Ø±Ø³Ø§Ø¦Ù„ Ù…Ø§Ø¬Ø³ØªÙŠØ± Ø£Ùˆ Ø¯ÙƒØªÙˆØ±Ø§Ù‡ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 5", "messages": {"required": "Ø§Ù„Ø¥Ø´Ø±Ø§Ù Ø¹Ù„Ù‰ Ø§Ù„Ø±Ø³Ø§Ø¦Ù„ Ø§Ù„Ø¹Ù„Ù…ÙŠØ© مطلوب", "min": "Ø§Ù„Ø¥Ø´Ø±Ø§Ù Ø¹Ù„Ù‰ Ø§Ù„Ø±Ø³Ø§Ø¦Ù„ Ø§Ù„Ø¹Ù„Ù…ÙŠØ© أقل من الحد الأدنى المسموح (0)", "max": "Ø§Ù„Ø¥Ø´Ø±Ø§Ù Ø¹Ù„Ù‰ Ø§Ù„Ø±Ø³Ø§Ø¦Ù„ Ø§Ù„Ø¹Ù„Ù…ÙŠØ© أكبر من الحد الأقصى المسموح (5)", "type": "Ø§Ù„Ø¥Ø´Ø±Ø§Ù Ø¹Ù„Ù‰ Ø§Ù„Ø±Ø³Ø§Ø¦Ù„ Ø§Ù„Ø¹Ù„Ù…ÙŠØ© يجب أن يكون رقمًا"}}, "publishedWorks": {"type": "number", "required": true, "min": 0, "max": 5, "label": "Ù…Ø¤Ù„ÙØ§Øª Ø¹Ù„Ù…ÙŠØ© Ù†Ø´Ø±ØªÙ‡Ø§ Ø¯ÙˆØ± Ù†Ø´Ø± Ø¯ÙˆÙ„ÙŠØ©", "hint": "ÙƒØªØ§Ø¨ Ø¯ÙˆÙ„ÙŠ=2ØŒ ÙƒØªØ§Ø¨ Ù…Ø­Ù„ÙŠ=1ØŒ ÙØµÙ„ Ù…Ù† ÙƒØªØ§Ø¨=0.5ØŒ ÙˆØ±Ù‚Ø© Ù…Ø±Ø§Ø¬Ø¹Ø©=0.5ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 5", "messages": {"required": "Ù…Ø¤Ù„ÙØ§Øª Ø¹Ù„Ù…ÙŠØ© Ù†Ø´Ø±ØªÙ‡Ø§ Ø¯ÙˆØ± Ù†Ø´Ø± Ø¯ÙˆÙ„ÙŠØ© مطلوب", "min": "Ù…Ø¤Ù„ÙØ§Øª Ø¹Ù„Ù…ÙŠØ© Ù†Ø´Ø±ØªÙ‡Ø§ Ø¯ÙˆØ± Ù†Ø´Ø± Ø¯ÙˆÙ„ÙŠØ© أقل من الحد الأدنى المسموح (0)", "max": "Ù…Ø¤Ù„ÙØ§Øª Ø¹Ù„Ù…ÙŠØ© Ù†Ø´Ø±ØªÙ‡Ø§ Ø¯ÙˆØ± Ù†Ø´Ø± Ø¯ÙˆÙ„ÙŠØ© أكبر من الحد الأقصى المسموح (5)", "type": "Ù…Ø¤Ù„ÙØ§Øª Ø¹Ù„Ù…ÙŠØ© Ù†Ø´Ø±ØªÙ‡Ø§ Ø¯ÙˆØ± Ù†Ø´Ø± Ø¯ÙˆÙ„ÙŠØ© يجب أن يكون رقمًا"}}, "reviewActivities": {"type": "number", "required": true, "min": 0, "max": 5, "label": "Ø§Ù„ØªØ­ÙƒÙŠÙ… Ø§Ù„Ø¹Ù„Ù…ÙŠ Ù„Ù„Ù…Ø¬Ù„Ø§Øª Ø§Ù„Ù…ØªØ®ØµØµØ© ÙˆØ§Ù„ØªØ­ÙƒÙŠÙ… Ø§Ù„Ø®Ø§Ø±Ø¬ÙŠ Ù„Ù„Ø±Ø³Ø§Ø¦Ù„ ÙˆØ§Ù„ÙƒØªØ¨ ÙˆÙ„Ø¬Ø§Ù† Ø§Ù„ØªØ±Ù‚ÙŠØ§Øª", "hint": "0.5 Ù„ÙƒÙ„ Ù…Ø¬Ù„Ø© Ù…ÙÙ‡Ø±Ø³Ø© ÙÙŠ Scopus/WoSØŒ Ùˆ0.5 Ù„ÙƒÙ„ Ø±Ø³Ø§Ù„Ø© Ø£Ùˆ ÙƒØªØ§Ø¨ Ø£Ùˆ Ù„Ø¬Ù†Ø© Ø¹Ù„Ù…ÙŠØ©ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 5", "messages": {"required": "Ø§Ù„ØªØ­ÙƒÙŠÙ… Ø§Ù„Ø¹Ù„Ù…ÙŠ Ù„Ù„Ù…Ø¬Ù„Ø§Øª Ø§Ù„Ù…ØªØ®ØµØµØ© ÙˆØ§Ù„ØªØ­ÙƒÙŠÙ… Ø§Ù„Ø®Ø§Ø±Ø¬ÙŠ Ù„Ù„Ø±Ø³Ø§Ø¦Ù„ ÙˆØ§Ù„ÙƒØªØ¨ ÙˆÙ„Ø¬Ø§Ù† Ø§Ù„ØªØ±Ù‚ÙŠØ§Øª مطلوب", "min": "Ø§Ù„ØªØ­ÙƒÙŠÙ… Ø§Ù„Ø¹Ù„Ù…ÙŠ Ù„Ù„Ù…Ø¬Ù„Ø§Øª Ø§Ù„Ù…ØªØ®ØµØµØ© ÙˆØ§Ù„ØªØ­ÙƒÙŠÙ… Ø§Ù„Ø®Ø§Ø±Ø¬ÙŠ Ù„Ù„Ø±Ø³Ø§Ø¦Ù„ ÙˆØ§Ù„ÙƒØªØ¨ ÙˆÙ„Ø¬Ø§Ù† Ø§Ù„ØªØ±Ù‚ÙŠØ§Øª أقل من الحد الأدنى المسموح (0)", "max": "Ø§Ù„ØªØ­ÙƒÙŠÙ… Ø§Ù„Ø¹Ù„Ù…ÙŠ Ù„Ù„Ù…Ø¬Ù„Ø§Øª Ø§Ù„Ù…ØªØ®ØµØµØ© ÙˆØ§Ù„ØªØ­ÙƒÙŠÙ… Ø§Ù„Ø®Ø§Ø±Ø¬ÙŠ Ù„Ù„Ø±Ø³Ø§Ø¦Ù„ ÙˆØ§Ù„ÙƒØªØ¨ ÙˆÙ„Ø¬Ø§Ù† Ø§Ù„ØªØ±Ù‚ÙŠØ§Øª أكبر من الحد الأقصى المسموح (5)", "type": "Ø§Ù„ØªØ­ÙƒÙŠÙ… Ø§Ù„Ø¹Ù„Ù…ÙŠ Ù„Ù„Ù…Ø¬Ù„Ø§Øª Ø§Ù„Ù…ØªØ®ØµØµØ© ÙˆØ§Ù„ØªØ­ÙƒÙŠÙ… Ø§Ù„Ø®Ø§Ø±Ø¬ÙŠ Ù„Ù„Ø±Ø³Ø§Ø¦Ù„ ÙˆØ§Ù„ÙƒØªØ¨ ÙˆÙ„Ø¬Ø§Ù† Ø§Ù„ØªØ±Ù‚ÙŠØ§Øª يجب أن يكون رقمًا"}}, "fundedResearch": {"type": "number", "required": true, "min": 0, "max": 10, "label": "Ø§Ù„Ø­ØµÙˆÙ„ Ø¹Ù„Ù‰ Ù…Ù†Ø­ Ø§Ù„Ù…Ø´Ø±ÙˆØ¹Ø§Øª Ø§Ù„Ø¨Ø­Ø«ÙŠØ© Ø§Ù„Ù…Ù…ÙˆÙ„Ø© Ø£Ùˆ Ø¥Ù†Ø´Ø§Ø¡ Ø§Ù„Ù…Ø¹Ø§Ù…Ù„ ÙˆØ§Ù„Ù…Ø±Ø§ÙƒØ² Ø§Ù„Ø¨Ø­Ø«ÙŠØ©", "hint": "Ø¨Ø§Ø­Ø« Ø±Ø¦ÙŠØ³ÙŠ Ù„Ù…Ø´Ø±ÙˆØ¹ Ù…Ù…ÙˆÙ„ Ù…Ù† Ø£ÙƒØ§Ø¯ÙŠÙ…ÙŠØ© Ø§Ù„Ø¨Ø­Ø« Ø§Ù„Ø¹Ù„Ù…ÙŠ Ø£Ùˆ Ø¬Ù‡Ø© Ø¯ÙˆÙ„ÙŠØ©=1.5ØŒ Ø¨Ø§Ø­Ø« Ù…Ø´Ø§Ø±Ùƒ=1ØŒ Ù…Ø´Ø±ÙˆØ¹ Ù…Ù…ÙˆÙ„ Ù…Ù† Ø§Ù„Ø¬Ø§Ù…Ø¹Ø©=0.5ØŒ Ø¥Ù†Ø´Ø§Ø¡ Ù…Ø¹Ù…Ù„ ØªØ®ØµØµÙŠ Ø£Ùˆ Ù…Ø±ÙƒØ² Ø¨Ø­Ø«ÙŠ=2ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 10", "messages": {"required": "Ø§Ù„Ø­ØµÙˆÙ„ Ø¹Ù„Ù‰ Ù…Ù†Ø­ Ø§Ù„Ù…Ø´Ø±ÙˆØ¹Ø§Øª Ø§Ù„Ø¨Ø­Ø«ÙŠØ© Ø§Ù„Ù…Ù…ÙˆÙ„Ø© Ø£Ùˆ Ø¥Ù†Ø´Ø§Ø¡ Ø§Ù„Ù…Ø¹Ø§Ù…Ù„ ÙˆØ§Ù„Ù…Ø±Ø§ÙƒØ² Ø§Ù„Ø¨Ø­Ø«ÙŠØ© مطلوب", "min": "Ø§Ù„Ø­ØµÙˆÙ„ Ø¹Ù„Ù‰ Ù…Ù†Ø­ Ø§Ù„Ù…Ø´Ø±ÙˆØ¹Ø§Øª Ø§Ù„Ø¨Ø­Ø«ÙŠØ© Ø§Ù„Ù…Ù…ÙˆÙ„Ø© Ø£Ùˆ Ø¥Ù†Ø´Ø§Ø¡ Ø§Ù„Ù…Ø¹Ø§Ù…Ù„ ÙˆØ§Ù„Ù…Ø±Ø§ÙƒØ² Ø§Ù„Ø¨Ø­Ø«ÙŠØ© أقل من الحد الأدنى المسموح (0)", "max": "Ø§Ù„Ø­ØµÙˆÙ„ Ø¹Ù„Ù‰ Ù…Ù†Ø­ Ø§Ù„Ù…Ø´Ø±ÙˆØ¹Ø§Øª Ø§Ù„Ø¨Ø­Ø«ÙŠØ© Ø§Ù„Ù…Ù…ÙˆÙ„Ø© Ø£Ùˆ Ø¥Ù†Ø´Ø§Ø¡ Ø§Ù„Ù…Ø¹Ø§Ù…Ù„ ÙˆØ§Ù„Ù…Ø±Ø§ÙƒØ² Ø§Ù„Ø¨Ø­Ø«ÙŠØ© أكبر من الحد الأقصى المسموح (10)", "type": "Ø§Ù„Ø­ØµÙˆÙ„ Ø¹Ù„Ù‰ Ù…Ù†Ø­ Ø§Ù„Ù…Ø´Ø±ÙˆØ¹Ø§Øª Ø§Ù„Ø¨Ø­Ø«ÙŠØ© Ø§Ù„Ù…Ù…ÙˆÙ„Ø© Ø£Ùˆ Ø¥Ù†Ø´Ø§Ø¡ Ø§Ù„Ù…Ø¹Ø§Ù…Ù„ ÙˆØ§Ù„Ù…Ø±Ø§ÙƒØ² Ø§Ù„Ø¨Ø­Ø«ÙŠØ© يجب أن يكون رقمًا"}}}, "messages": {"required": "إجمالي الأنشطة العلمية مطلوب"}}, "communityActivity": {"type": "object", "label": "إجمالي الأنشطة الإدارية والمجتمعية", "fields": {"communityActivitySub": {"type": "number", "required": true, "min": 0, "max": 15, "label": "Ø§Ù„Ø£Ù†Ø´Ø·Ø© Ø§Ù„Ø¥Ø¯Ø§Ø±ÙŠØ© ÙˆØ§Ù„Ù…Ø¬ØªÙ…Ø¹ÙŠØ©", "hint": "Ø¯Ø±Ø¬Ø© ÙˆØ§Ø­Ø¯Ø© Ø¹Ù† ÙƒÙ„ Ù†Ø´Ø§Ø· Ù…Ø®ØªÙ„ÙØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 15", "messages": {"required": "Ø§Ù„Ø£Ù†Ø´Ø·Ø© Ø§Ù„Ø¥Ø¯Ø§Ø±ÙŠØ© ÙˆØ§Ù„Ù…Ø¬ØªÙ…Ø¹ÙŠØ© مطلوب", "min": "Ø§Ù„Ø£Ù†Ø´Ø·Ø© Ø§Ù„Ø¥Ø¯Ø§Ø±ÙŠØ© ÙˆØ§Ù„Ù…Ø¬ØªÙ…Ø¹ÙŠØ© أقل من الحد الأدنى المسموح (0)", "max": "Ø§Ù„Ø£Ù†Ø´Ø·Ø© Ø§Ù„Ø¥Ø¯Ø§Ø±ÙŠØ© ÙˆØ§Ù„Ù…Ø¬ØªÙ…Ø¹ÙŠØ© أكبر من الحد الأقصى المسموح (15)", "type": "Ø§Ù„Ø£Ù†Ø´Ø·Ø© Ø§Ù„Ø¥Ø¯Ø§Ø±ÙŠØ© ÙˆØ§Ù„Ù…Ø¬ØªÙ…Ø¹ÙŠØ© يجب أن يكون رقمًا"}}, "administrativePositions": {"type": "number", "required": true, "min": 0, "max": 5, "label": "Ø§Ù„Ù…Ù†Ø§ØµØ¨ Ø§Ù„Ø¥Ø¯Ø§Ø±ÙŠØ©", "hint": "Ø±Ø¦ÙŠØ³ Ø¬Ø§Ù…Ø¹Ø©/Ù†Ø§Ø¦Ø¨ Ø±Ø¦ÙŠØ³ Ø¬Ø§Ù…Ø¹Ø©/Ù…Ù†Ø§ØµØ¨ Ù…Ø±Ù…ÙˆÙ‚Ø© Ø®Ø§Ø±Ø¬ Ø§Ù„Ø¬Ø§Ù…Ø¹Ø©=5ØŒ Ø¹Ù…ÙŠØ¯ ÙƒÙ„ÙŠØ©/ÙˆÙƒÙŠÙ„ ÙƒÙ„ÙŠØ©=4ØŒ Ø±Ø¦ÙŠØ³ Ù‚Ø³Ù…/Ù…Ø¯ÙŠØ± Ø¨Ø±Ù†Ø§Ù…Ø¬ Ø£ÙƒØ§Ø¯ÙŠÙ…ÙŠ=3ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 5", "messages": {"required": "Ø§Ù„Ù…Ù†Ø§ØµØ¨ Ø§Ù„Ø¥Ø¯Ø§Ø±ÙŠØ© مطلوب", "min": "Ø§Ù„Ù…Ù†Ø§ØµØ¨ Ø§Ù„Ø¥Ø¯Ø§Ø±ÙŠØ© أقل من الحد الأدنى المسموح (0)", "max": "Ø§Ù„Ù…Ù†Ø§ØµØ¨ Ø§Ù„Ø¥Ø¯Ø§Ø±ÙŠØ© أكبر من الحد الأقصى المسموح (5)", "type": "Ø§Ù„Ù…Ù†Ø§ØµØ¨ Ø§Ù„Ø¥Ø¯Ø§Ø±ÙŠØ© يجب أن يكون رقمًا"}}}, "messages": {"required": "إجمالي الأنشطة الإدارية والمجتمعية مطلوب"}}}},
  superiorityHumanEvaluation: {"key": "superiorityHumanEvaluation", "title": "تقييم جائزة الجامعة للتفوق (العلوم الإنسانية)", "maxTotal": 100, "groups": [{"key": "councilApprovedResearchScore", "title": "النشر العلمي", "maxTotal": 55}, {"key": "scientificActivity", "title": "الأنشطة العلمية والمجتمعية", "maxTotal": 45}], "fields": {"councilApprovedResearchScore": {"type": "number", "required": true, "min": 0, "max": 55, "label": "النشر العلمي (أبحاث المجلس + الأبحاث الدولية)", "hint": "جدول أبحاث المجلس الأعلى (أ-1 بحد أقصى 20) + جدول الأبحاث الدولية (أ-2 بحد أقصى 35)، لآخر 5 سنوات، بحد أقصى 55", "messages": {"required": "النشر العلمي (أبحاث المجلس + الأبحاث الدولية) مطلوب", "min": "النشر العلمي (أبحاث المجلس + الأبحاث الدولية) أقل من الحد الأدنى المسموح (0)", "max": "النشر العلمي (أبحاث المجلس + الأبحاث الدولية) أكبر من الحد الأقصى المسموح (55)", "type": "النشر العلمي (أبحاث المجلس + الأبحاث الدولية) يجب أن يكون رقمًا"}}, "scientificActivity": {"type": "object", "label": "إجمالي الأنشطة العلمية والمجتمعية", "fields": {"awardsGrantsPatents": {"type": "number", "required": true, "min": 0, "max": 7, "label": "الجوائز والمنح وبراءات الاختراع", "hint": "عالمي=2، إقليمي=1، محلي=0.5، بحد أقصى 7", "messages": {"required": "الجوائز والمنح وبراءات الاختراع مطلوب", "min": "الجوائز والمنح وبراءات الاختراع أقل من الحد الأدنى المسموح (0)", "max": "الجوائز والمنح وبراءات الاختراع أكبر من الحد الأقصى المسموح (7)", "type": "الجوائز والمنح وبراءات الاختراع يجب أن يكون رقمًا"}}, "scientificBodyMembership": {"type": "number", "required": true, "min": 0, "max": 7, "label": "الانضمام لهيئات النشر أو عضوية الجمعيات العلمية المتخصصة", "hint": "هيئة تحرير مجلة دولية في Scopus/WOS=1، جمعية علمية متخصصة=0.5، بحد أقصى 7", "messages": {"required": "الانضمام لهيئات النشر أو عضوية الجمعيات العلمية المتخصصة مطلوب", "min": "الانضمام لهيئات النشر أو عضوية الجمعيات العلمية المتخصصة أقل من الحد الأدنى المسموح (0)", "max": "الانضمام لهيئات النشر أو عضوية الجمعيات العلمية المتخصصة أكبر من الحد الأقصى المسموح (7)", "type": "الانضمام لهيئات النشر أو عضوية الجمعيات العلمية المتخصصة يجب أن يكون رقمًا"}}, "conferenceParticipation": {"type": "number", "required": true, "min": 0, "max": 7, "label": "المشاركة في المؤتمرات الدولية وورش العمل والمعارض الفنية", "hint": "مؤتمر دولي بإلقاء بحث=1، محلي=0.5، تنظيم/رئاسة جلسات=0.5، المعارض الفنية=0.5، بحد أقصى 7", "messages": {"required": "المشاركة في المؤتمرات الدولية وورش العمل والمعارض الفنية مطلوب", "min": "المشاركة في المؤتمرات الدولية وورش العمل والمعارض الفنية أقل من الحد الأدنى المسموح (0)", "max": "المشاركة في المؤتمرات الدولية وورش العمل والمعارض الفنية أكبر من الحد الأقصى المسموح (7)", "type": "المشاركة في المؤتمرات الدولية وورش العمل والمعارض الفنية يجب أن يكون رقمًا"}}, "thesisSupervision": {"type": "number", "required": true, "min": 0, "max": 7, "label": "الإشراف على الرسائل العلمية", "hint": "درجة لكل رسالة ماجستير أو دكتوراه، بحد أقصى 7", "messages": {"required": "الإشراف على الرسائل العلمية مطلوب", "min": "الإشراف على الرسائل العلمية أقل من الحد الأدنى المسموح (0)", "max": "الإشراف على الرسائل العلمية أكبر من الحد الأقصى المسموح (7)", "type": "الإشراف على الرسائل العلمية يجب أن يكون رقمًا"}}, "combinedGroupScore": {"type": "number", "required": true, "min": 0, "max": 7, "label": "المؤلفات العلمية والتحكيم والمشروعات البحثية الممولة وتحقيق وترجمة الكتب", "hint": "كتاب دولي=2، محلي=1، فصل=1؛ تحكيم دولي أو لجان ترقيات=1، تحكيم محلي أو رسائل أو كتب=0.5؛ تحقيق وترجمة=3/كتاب؛ مشروع ممول=2/1/0.5؛ بحد أقصى 7", "messages": {"required": "المؤلفات العلمية والتحكيم والمشروعات البحثية الممولة وتحقيق وترجمة الكتب مطلوب", "min": "المؤلفات العلمية والتحكيم والمشروعات البحثية الممولة وتحقيق وترجمة الكتب أقل من الحد الأدنى المسموح (0)", "max": "المؤلفات العلمية والتحكيم والمشروعات البحثية الممولة وتحقيق وترجمة الكتب أكبر من الحد الأقصى المسموح (7)", "type": "المؤلفات العلمية والتحكيم والمشروعات البحثية الممولة وتحقيق وترجمة الكتب يجب أن يكون رقمًا"}}, "block6": {"type": "number", "required": true, "min": 0, "max": 10, "label": "الأنشطة المجتمعية والمناصب الإدارية", "hint": "برامج دراسية=2، مشاريع قومية=3، استشارات=2، برامج ذات مردود=2، جمعيات خيرية=2، أعمال إنشائية=2، مدير وحدة جودة=3، رئيس معيار=2، عضو معيار=1، أنشطة طلابية ومجتمعية=2، رئيس/نائب/مرموق=5، عميد/وكيل=4، رئيس قسم/مدير برنامج=3، بحد أقصى 10", "messages": {"required": "الأنشطة المجتمعية والمناصب الإدارية مطلوب", "min": "الأنشطة المجتمعية والمناصب الإدارية أقل من الحد الأدنى المسموح (0)", "max": "الأنشطة المجتمعية والمناصب الإدارية أكبر من الحد الأقصى المسموح (10)", "type": "الأنشطة المجتمعية والمناصب الإدارية يجب أن يكون رقمًا"}}}, "messages": {"required": "إجمالي الأنشطة العلمية والمجتمعية مطلوب"}}}},
};

 
const FEMININE_HEADS = new Set([
  "الجائزة",
  "الجوائز",
  "الفئة",
  "الدرجة",
  "درجة",
  "قيمة",
  "العملة",
  "طريقة",
  "قائمة",
  "التفاصيل",
  "بيانات",
  "عضوية",
  "المشاركة",
  "المؤلفات",
  "أنشطة",
  "الأنشطة",
  "المناصب",
  "كلمة",
  "حالة",
  "سنة",
  "الوظيفة",
  "الجامعة",
  "الكلية",
  "مسودة",
]);

const isFeminine = (label) => FEMININE_HEADS.has(String(label).trim().split(/\s+/)[0]);

 
const buildMessages = (rule) => {
  if (!rule || typeof rule !== "object" || !rule.label) return {};

  const { label } = rule;
  const feminine = isFeminine(label);
  const be = feminine ? "يجب أن تكون" : "يجب أن يكون";
  const invalid = feminine ? "غير صالحة" : "غير صالح";
  const tooShort = feminine ? "قصيرة" : "قصير";
  const tooLong = feminine ? "طويلة" : "طويل";
  const include = feminine ? "تتضمن" : "يتضمن";

  
  
  const messages = { required: `${label} ${feminine ? "مطلوبة" : "مطلوب"}` };

  if (rule.minLength !== undefined) {
    messages.minLength = `${label} ${tooShort} جدًا، الحد الأدنى ${rule.minLength} حرف`;
  }
  if (rule.maxLength !== undefined) {
    const unit = rule.lengthUnit || "حرف";
    messages.maxLength = `${label} ${tooLong} جدًا، الحد الأقصى ${rule.maxLength} ${unit}`;
  }
  if (rule.min !== undefined) {
    messages.min = `${label} أقل من الحد الأدنى المسموح (${rule.min})`;
  }
  if (rule.max !== undefined) {
    messages.max = `${label} أكبر من الحد الأقصى المسموح (${rule.max})`;
  }

  if (rule.type === "number") {
    messages.type = `${label} ${be} رقمًا`;
  } else if (["text", "email", "password"].includes(rule.type)) {
    messages.type = `${label} ${be} نصًا`;
  }
  if (rule.integer) {
    messages.integer = `${label} ${be} رقمًا صحيحًا دون كسور`;
  }

  const patternKey = rule.pattern || (rule.type === "objectId" ? "objectId" : undefined);
  if (patternKey && PATTERNS[patternKey]) {
    const { description, example } = PATTERNS[patternKey];
    messages.pattern = `${label} ${invalid}، ${description} (مثال: ${example})`;
  }
  if (rule.allowedValues?.length) {
    messages.allowedValues = `${label} ${invalid}، القيم المسموحة: ${rule.allowedValues.join("، ")}`;
  }
  if (rule.format === "url") {
    messages.format = `${label} ${invalid}، ${be} رابطًا كاملًا يبدأ بـ http:// أو https://`;
  }
  if (rule.format === "YYYY-MM-DD") {
    messages.format = `${label} ${invalid}، الصيغة المطلوبة YYYY-MM-DD (مثال: ${PATTERNS.isoDate.example})`;
  }

  if (rule.rule === "pageRange") {
    messages.pageRange = "رقم الصفحة الابتدائية يجب ألا يتجاوز رقم الصفحة النهائية";
  }
  if (rule.rule === "passwordMatch") {
    messages.passwordMatch = "كلمة المرور وتأكيدها غير متطابقتين";
  }
  if (rule.rule === "unique") {
    messages.duplicate = `${label} ${feminine ? "تحتوي" : "يحتوي"} على تكرار، ويجب كتابة كل عنصر مرة واحدة`;
  }

  if (rule.type === "file") {
    messages.fileType = `${label} ${invalid}، الصيغ المسموحة: PDF أو JPG أو PNG`;
    messages.fileSize = `حجم ${label} أكبر من المسموح (${MAX_FILE_MB} ميجابايت كحد أقصى)`;
  }

  if (rule.type === "array") {
    const minItems = rule.minItems ?? rule.minItemsOnSubmit;
    if (rule.maxItems !== undefined) {
      messages.maxItems = `${label} ${feminine ? "يجب ألا تتجاوز" : "يجب ألا يتجاوز"} ${itemsLabel(rule.maxItems)}`;
    }
    if (minItems !== undefined) {
      messages.minItems = `${label} يجب أن ${include} ${itemsLabel(minItems)} على الأقل`;
    }
    if (rule.minItems !== undefined && rule.minItems === rule.maxItems) {
      messages.exactCount = `${label} يجب أن ${include} ${itemsLabel(rule.minItems)} بالضبط`;
    }
  }

  return messages;
};

 
const withMessages = (rule, seen) => {
  if (!rule || typeof rule !== "object" || seen.has(rule)) return rule;
  seen.add(rule);
  rule.messages = { ...buildMessages(rule), ...rule.messages };
  if (rule.fields) {
    for (const child of Object.values(rule.fields)) withMessages(child, seen);
  }
  return rule;
};

const seenRules = new WeakSet();
for (const form of Object.values(FORMS)) {
  for (const rule of Object.values(form.fields)) withMessages(rule, seenRules);
}

const normalizeRulePath = (path) =>
  String(path ?? "")
    .replace(/\[([^\]]+)\]/g, ".$1")
    .split(".")
    .filter(Boolean)
    .map((part) => (/^\d+$/.test(part) ? "*" : part))
    .join(".");

const buildFieldIndex = () => {
  const index = new Map();
  const walk = (node, prefix) => {
    if (!node || typeof node !== "object") return;
    for (const [name, rule] of Object.entries(node)) {
      if (!rule || typeof rule !== "object") continue;
      const path = prefix ? `${prefix}.${name}` : name;
      if (!index.has(path)) index.set(path, rule);
      if (rule.fields) walk(rule.fields, path);
    }
  };
  for (const form of Object.values(FORMS)) walk(form.fields, "");
  return index;
};

const FIELD_INDEX = buildFieldIndex();

const lastSegment = (path) => normalizeRulePath(path).split(".").pop() || "";

 
const fieldRule = (path) => {
  const normalized = normalizeRulePath(path);
  if (!normalized) return undefined;
  if (FIELD_INDEX.has(normalized)) return FIELD_INDEX.get(normalized);
  
  
  const withoutIndexes = normalized.replace(/\.\*/g, "");
  if (FIELD_INDEX.has(withoutIndexes)) return FIELD_INDEX.get(withoutIndexes);
  return FIELD_INDEX.get(lastSegment(path));
};

 
const fieldLabel = (path) => {
  const rule = fieldRule(path);
  if (rule?.label) return rule.label;
  const leaf = lastSegment(path);
  return LABELS[leaf] || leaf;
};

 
const fieldHint = (path) => {
  const rule = fieldRule(path);
  if (rule?.hint) return rule.hint;
  return HINTS[lastSegment(path)] || "";
};

 
const hintForMessage = (message) => {
  const text = String(message ?? "").trim();
  if (!text) return "";

  let bestLabel = "";
  for (const label of Object.keys(HINT_BY_LABEL)) {
    if (text.startsWith(label) && label.length > bestLabel.length) bestLabel = label;
  }
  return bestLabel ? HINT_BY_LABEL[bestLabel] : "";
};

 
const hintForField = (path, message) => fieldHint(path) || hintForMessage(message) || "";

 
const GLOBAL_ERRORS = {
  UNAUTHENTICATED: {
    message: "تعذّر إتمام العملية لأنكم غير مسجّلين في النظام.",
    hint: "يُرجى تسجيل الدخول بحسابكم الجامعي ثم إعادة المحاولة.",
  },
  SESSION_EXPIRED: {
    message: "انتهت صلاحية الجلسة الحالية.",
    hint: "يُرجى تسجيل الدخول من جديد ثم العودة إلى الصفحة التي كنتم فيها.",
  },
  TOKEN_INVALID: {
    message: "رمز الدخول غير صالح.",
    hint: "يُرجى مسح بيانات الجلسة من المتصفح ثم تسجيل الدخول من جديد.",
  },
  FORBIDDEN: {
    message: "تعذّر الوصول إلى هذا المورد لعدم توافر الصلاحية.",
    hint: "نأمل التواصل مع رئيس اللجنة أو مسؤول النظام إن كنتم ترون أن لديكم الصلاحية.",
  },
  NOT_FOUND: {
    message: "تعذّر العثور على المسار المطلوب.",
    hint: "يُرجى التأكد من صحة الرابط أو العودة إلى الصفحة الرئيسية.",
  },
  RESOURCE_NOT_FOUND: {
    message: "تعذّر العثور على العنصر المطلوب.",
    hint: "يُرجى تحديث الصفحة ثم المحاولة مرة أخرى.",
  },
  INTERNAL_ERROR: {
    message: "تعذّر إتمام العملية بسبب خطأ غير متوقع في الخادم.",
    hint: "نأمل المحاولة بعد قليل، وإن استمرت المشكلة يُرجى إبلاغ مسؤول النظام.",
  },
  RATE_LIMITED: {
    message: "تم استقبال عدد كبير من الطلبات في وقت قصير.",
    hint: "يُرجى الانتظار قليلًا ثم إعادة المحاولة.",
  },
  FILE_TOO_LARGE: {
    message: `حجم الملف أكبر من الحد المسموح (${MAX_FILE_MB} ميجابايت).`,
    hint: `يُرجى تقليل حجم الملف أو ضغطه ليصبح أقل من ${MAX_FILE_MB} ميجابايت.`,
  },
  NETWORK_ERROR: {
    message: "تعذّر الاتصال بالخادم.",
    hint: "يُرجى التأكد من اتصالكم بالإنترنت ثم إعادة المحاولة، وإن استمرت المشكلة نأمل التواصل مع الدعم الفني.",
  },
  TIMEOUT: {
    message: "استغرق تنفيذ الطلب وقتًا أطول من المتوقع.",
    hint: "يُرجى تقليل حجم الطلب أو المحاولة عند تحسّن سرعة الشبكة.",
  },
  CONFLICT: {
    message: "تعذّر تنفيذ العملية لوجود تعارض مع بيانات موجودة.",
    hint: "يُرجى مراجعة القيم المُدخلة وتعديلها ثم إعادة المحاولة.",
  },
  DUPLICATE: {
    message: "هذه البيانات مسجّلة بالفعل.",
    hint: "يُرجى استخدام بيانات أخرى أو تعديل السجل الموجود.",
  },
  INVALID_DATA: {
    message: "تعذّر التحقق من صحة البيانات المُرسلة.",
    hint: "يُرجى مراجعة الحقول المميّزة وتصحيحها ثم إعادة المحاولة.",
  },
  VALIDATION_ERROR: {
    message: "تعذّر التحقق من صحة البيانات المُرسلة.",
    hint: "يُرجى مراجعة الحقول المميّزة وتصحيحها ثم إعادة المحاولة.",
  },
  REQUEST_ERROR: {
    message: "تعذّر تنفيذ الطلب.",
    hint: "يُرجى مراجعة البيانات وإعادة المحاولة، وإن استمرت المشكلة نأمل إبلاغ مسؤول النظام.",
  },
  INVALID_ID: {
    message: "المعرّف المُرسل غير صالح.",
    hint: "يُرجى اختيار عنصر موجود من الصفحة ثم إعادة المحاولة.",
  },
  INVALID_CREDENTIALS: {
    message: "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
    hint: "يُرجى التأكد من بيانات الدخول ثم إعادة المحاولة.",
  },
  ACCOUNT_NOT_ACTIVE: {
    message: "الحساب غير نشط حاليًا.",
    hint: "يُرجى التواصل مع رئيس اللجنة لتفعيل الحساب.",
  },
  EMAIL_NOT_VERIFIED: {
    message: "لم يتم تأكيد البريد الإلكتروني بعد.",
    hint: "يُرجى إكمال تأكيد البريد ثم إعادة المحاولة.",
  },
  EMAIL_ALREADY_EXISTS: {
    message: "البريد الإلكتروني مستخدم بالفعل.",
    hint: "يُرجى استخدام بريد آخر أو تسجيل الدخول إلى الحساب الموجود.",
  },
  VALUE_ALREADY_EXISTS: {
    message: "هذه القيمة مسجّلة بالفعل.",
    hint: "يُرجى استخدام قيمة أخرى أو تعديل السجل الموجود.",
  },
  USER_NOT_FOUND: {
    message: "تعذّر العثور على المستخدم المطلوب.",
    hint: "يُرجى التأكد من الحساب المطلوب ثم إعادة المحاولة.",
  },
  REGISTRATION_INCOMPLETE: {
    message: "لم تكتمل بيانات التسجيل بعد.",
    hint: "يُرجى إكمال بيانات الحساب ثم إعادة المحاولة.",
  },
  REGISTRATION_COMPLETE: {
    message: "اكتمل تسجيل هذا الحساب بالفعل.",
    hint: "يُرجى تسجيل الدخول إلى الحساب بدل إعادة التسجيل.",
  },
  OTP_INVALID: {
    message: "رمز التحقق غير صحيح.",
    hint: "يُرجى التأكد من الرمز المرسل إلى بريدكم ثم إدخاله مرة أخرى.",
  },
  OTP_EXPIRED: {
    message: "انتهت صلاحية رمز التحقق.",
    hint: "يُرجى طلب رمز جديد ثم إدخاله.",
  },
  OTP_ATTEMPTS_EXCEEDED: {
    message: "تم تجاوز عدد المحاولات المسموح به.",
    hint: "يُرجى طلب رمز جديد ثم إدخاله.",
  },
  OTP_SEND_FAILED: {
    message: "تعذّر إرسال رمز التحقق.",
    hint: "نأمل المحاولة بعد قليل، وإن استمرت المشكلة يُرجى التواصل مع الدعم الفني.",
  },
  RESET_SESSION_EXPIRED: {
    message: "انتهت صلاحية جلسة استعادة كلمة المرور.",
    hint: "يُرجى إعادة خطوات استعادة كلمة المرور من البداية.",
  },
  RESET_CODE_USED: {
    message: "تم استخدام رمز الاستعادة من قبل.",
    hint: "يُرجى إعادة خطوات استعادة كلمة المرور من البداية.",
  },
  ROLE_CHANGE_ADMIN_ONLY: {
    message: "تغيير الدور متاح للمدير فقط.",
    hint: "يُرجى التواصل مع المدير لتغيير دور الحساب.",
  },
  CANNOT_CHANGE_OWN_ROLE: {
    message: "تعذّر تغيير دوركم أو تعطيل حسابكم من قِبَلكم.",
    hint: "يُرجى طلب ذلك من مدير آخر.",
  },
  INVALID_ROLE: {
    message: "الدور المُرسل غير صالح.",
    hint: "يُرجى اختيار دور من الأدوار المتاحة ثم إعادة المحاولة.",
  },
  CANNOT_DELETE_SELF: {
    message: "تعذّر حذف حسابكم الشخصي.",
    hint: "يُرجى طلب حذف الحساب من مدير آخر.",
  },
  FORBIDDEN_ACCOUNT_ACCESS: {
    message: "تعذّر الوصول إلى هذا الحساب لعدم توافر الصلاحية.",
    hint: "يُرجى التأكد من الحساب المطلوب أو التواصل مع مسؤول النظام.",
  },
  FORBIDDEN_MANAGE_ACCOUNT: {
    message: "تعذّرت إدارة هذا الحساب لعدم توافر الصلاحية.",
    hint: "نأمل التواصل مع المدير أو رئيس اللجنة حسب الصلاحية المطلوبة.",
  },
  ADMIN_NAME_REQUIRED: {
    message: "الاسم الكامل مطلوب للمدير ورئيس اللجنة.",
    hint: "يُرجى إدخال الاسم الكامل ثم إعادة المحاولة.",
  },
  AUTH_RATE_LIMITED: {
    message: "تم تجاوز عدد محاولات التسجيل أو الدخول المسموح به.",
    hint: "يُرجى الانتظار قليلًا ثم إعادة المحاولة.",
  },
  OTP_RATE_LIMITED: {
    message: "تم تجاوز عدد محاولات التحقق المسموح به.",
    hint: "يُرجى الانتظار قليلًا ثم طلب رمز جديد.",
  },
  WRITE_RATE_LIMITED: {
    message: "تم تجاوز الحد المسموح به من الطلبات.",
    hint: "يُرجى الانتظار قليلًا ثم إعادة المحاولة.",
  },
  FILE_COUNT_EXCEEDED: {
    message: "عدد الملفات أكبر من الحد المسموح به.",
    hint: "يُرجى تقليل عدد الملفات ثم إعادة المحاولة.",
  },
  UNIVERSITY_NOT_FOUND: {
    message: "تعذّر العثور على الجامعة المطلوبة.",
    hint: "يُرجى التأكد من الجامعة ثم إعادة المحاولة.",
  },
  COLLEGE_NOT_FOUND: {
    message: "تعذّر العثور على الكلية المطلوبة.",
    hint: "يُرجى التأكد من الكلية ثم إعادة المحاولة.",
  },
  DEPARTMENT_NOT_FOUND: {
    message: "تعذّر العثور على القسم المطلوب.",
    hint: "يُرجى التأكد من القسم ثم إعادة المحاولة.",
  },
  DUPLICATE_UNIVERSITY: {
    message: "هذه الجامعة مسجّلة بالفعل.",
    hint: "يُرجى استخدام اسم آخر أو تعديل الجامعة الموجودة.",
  },
  DUPLICATE_COLLEGE: {
    message: "هذه الكلية مسجّلة بالفعل.",
    hint: "يُرجى استخدام اسم آخر أو تعديل الكلية الموجودة.",
  },
  DUPLICATE_DEPARTMENT: {
    message: "هذا القسم مسجّل بالفعل.",
    hint: "يُرجى استخدام اسم آخر أو تعديل القسم الموجود.",
  },
  COLLEGE_NOT_IN_UNIVERSITY: {
    message: "الكلية المحددة لا تتبع هذه الجامعة.",
    hint: "يُرجى اختيار كلية تابعة للجامعة ثم إعادة المحاولة.",
  },
  DEPARTMENT_NOT_IN_COLLEGE: {
    message: "القسم المحدد لا يتبع هذه الكلية.",
    hint: "يُرجى اختيار قسم تابع للكلية ثم إعادة المحاولة.",
  },
  UNIVERSITY_HAS_COLLEGES: {
    message: "تعذّر حذف الجامعة لوجود كليات مسجّلة بها.",
    hint: "يُرجى حذف الكليات التابعة لها أولًا ثم إعادة المحاولة.",
  },
  COLLEGE_HAS_DEPARTMENTS: {
    message: "تعذّر حذف الكلية لوجود أقسام مسجّلة بها.",
    hint: "يُرجى حذف الأقسام التابعة لها أولًا ثم إعادة المحاولة.",
  },
  UNIVERSITY_HAS_USERS: {
    message: "تعذّر حذف الجامعة لارتباطها بمستخدمين.",
    hint: "يُرجى نقل المستخدمين إلى جامعة أخرى أولًا.",
  },
  COLLEGE_HAS_USERS: {
    message: "تعذّر حذف الكلية لارتباطها بمستخدمين.",
    hint: "يُرجى نقل المستخدمين إلى كلية أخرى أولًا.",
  },
  DEPARTMENT_HAS_USERS: {
    message: "تعذّر حذف القسم لارتباطه بمستخدمين.",
    hint: "يُرجى نقل المستخدمين إلى قسم آخر أولًا.",
  },
  PRIZE_NOT_FOUND: {
    message: "تعذّر العثور على نوع الجائزة المطلوب.",
    hint: "يُرجى التأكد من النوع ثم إعادة المحاولة.",
  },
  CATEGORY_NOT_FOUND: {
    message: "تعذّر العثور على الفئة المطلوبة.",
    hint: "يُرجى التأكد من الفئة ثم إعادة المحاولة.",
  },
  CATEGORY_NOT_IN_PRIZE: {
    message: "الفئة المحددة لا تنتمي إلى نوع الجائزة.",
    hint: "يُرجى اختيار فئة تابعة للنوع ثم إعادة المحاولة.",
  },
  CATEGORY_NOT_ALLOWED: {
    message: "تعذّر إضافة فئة لهذه الجائزة.",
    hint: "نأمل اختيار نوع جائزة آخر يقبل إضافة الفئات.",
  },
  CATEGORY_EXISTS_FOR_PRIZE: {
    message: "هذه الفئة مضافة بالفعل لهذه الجائزة.",
    hint: "يُرجى اختيار فئة أخرى أو تعديل الفئة الموجودة.",
  },
  PRIZE_EXISTS: {
    message: "هذا النوع مضاف بالفعل.",
    hint: "يُرجى استخدام اسم آخر أو تعديل النوع الموجود.",
  },
  PRIZE_TYPE_IN_USE: {
    message: "تعذّر حذف النوع لاستخدامه في جوائز موجودة.",
    hint: "يُرجى حذف الجوائز المرتبطة به أولًا.",
  },
  CATEGORY_IN_USE: {
    message: "تعذّر حذف الفئة لاستخدامها في جوائز موجودة.",
    hint: "يُرجى حذف الجوائز المرتبطة بها أولًا.",
  },
  AWARD_NOT_FOUND: {
    message: "تعذّر العثور على الجائزة المطلوبة.",
    hint: "يُرجى التأكد من الجائزة ثم إعادة المحاولة.",
  },
  AWARD_NOT_OPEN: {
    message: "باب التقديم على الجائزة غير مفتوح حاليًا.",
    hint: "يُرجى إعادة المحاولة أثناء فترة فتح باب التقديم.",
  },
  AWARD_STILL_OPEN: {
    message: "تعذّر تنفيذ العملية ما دام باب التقديم على الجائزة مفتوحًا.",
    hint: "يُرجى إغلاق باب التقديم على الجائزة أولًا ثم إعادة المحاولة.",
  },
  AWARD_INVALID_STATUS: {
    message: "حالة الجائزة المُرسلة غير صالحة.",
    hint: "يُرجى اختيار حالة من الحالات المتاحة ثم إعادة المحاولة.",
  },
  AWARD_INVALID_DATE_RANGE: {
    message: "تاريخ بداية الجائزة يجب أن يسبق تاريخ نهايتها.",
    hint: "يُرجى تصحيح التواريخ ثم إعادة المحاولة.",
  },
  AWARD_SAME_STATUS: {
    message: "الجائزة في هذه الحالة بالفعل.",
    hint: "يُرجى اختيار حالة مختلفة إن كنتم ترغبون في التغيير.",
  },
  AWARD_HAS_APPLICATIONS: {
    message: "تعذّر حذف الجائزة لوجود طلبات تقديم مرتبطة بها.",
    hint: "يُرجى حذف الطلبات المرتبطة بها أولًا.",
  },
  AWARD_TYPE_NOT_FOUND: {
    message: "تعذّر العثور على نوع الجائزة المطلوب.",
    hint: "يُرجى التأكد من النوع ثم إعادة المحاولة.",
  },
  AWARD_CATEGORY_NOT_FOUND: {
    message: "تعذّر العثور على فئة الجائزة المطلوبة.",
    hint: "يُرجى التأكد من الفئة ثم إعادة المحاولة.",
  },
  AWARD_CATEGORY_MISMATCH: {
    message: "الفئة المحددة لا تنتمي إلى نوع الجائزة.",
    hint: "يُرجى اختيار فئة تابعة للنوع ثم إعادة المحاولة.",
  },
  GRIEVANCE_STATUS_SP_ONLY: {
    message: "حالة «قيد تظلم» متاحة لجوائز النشر العلمي فقط.",
    hint: "يُرجى اختيار حالة أخرى لهذا النوع من الجوائز.",
  },
  APPLICATION_NOT_FOUND: {
    message: "تعذّر العثور على الطلب المطلوب.",
    hint: "يُرجى تحديث الصفحة ثم المحاولة مرة أخرى.",
  },
  APPLICATION_LOCKED: {
    message: "تعذّر تعديل الطلب في حالته الحالية.",
    hint: "يُرجى المحاولة أثناء فتح باب التقديم أو فترة التظلم.",
  },
  INVALID_STATUS: {
    message: "حالة الطلب المُرسلة غير صالحة.",
    hint: "يُرجى اختيار حالة من الحالات المتاحة ثم إعادة المحاولة.",
  },
  APPLICATION_SAME_STATUS: {
    message: "الطلب في هذه الحالة بالفعل.",
    hint: "يُرجى اختيار حالة مختلفة إن كنتم ترغبون في التغيير.",
  },
  CANNOT_SET_DRAFT: {
    message: "تعذّر إرجاع الطلب إلى حالة مسودة.",
    hint: "يُرجى اختيار حالة أخرى من الحالات المتاحة.",
  },
  CANNOT_REVERT_DRAFT: {
    message: "تعذّر إرجاع الطلب إلى حالة مسودة بعد تقديمه.",
    hint: "يُرجى تعديل الطلب في حالته الحالية بدل إرجاعه إلى مسودة.",
  },
  CANNOT_CHANGE_UNSUBMITTED: {
    message: "تعذّر تغيير حالة طلب لم يُقدَّم بعد.",
    hint: "يُرجى تقديم الطلب أولًا ثم تغيير حالته.",
  },
  CANNOT_CHANGE_STATUS_HERE: {
    message: "تعذّر تغيير حالة الطلب من هذا المسار.",
    hint: "يُرجى استخدام مسار تغيير الحالة المخصص لذلك.",
  },
  CANNOT_EDIT_AFTER_REVIEW: {
    message: "تعذّر تعديل الطلب بعد بدء المراجعة.",
    hint: "نأمل التواصل مع المشرف إن كنتم بحاجة إلى تعديل.",
  },
  CANNOT_DELETE_SUBMITTED: {
    message: "تعذّر حذف طلب تم تقديمه.",
    hint: "نأمل التواصل مع المشرف لحذف الطلب.",
  },
  CANNOT_DELETE_ENTRY_AFTER_REVIEW: {
    message: "تعذّر حذف البحث بعد بدء المراجعة.",
    hint: "نأمل التواصل مع المشرف إن كنتم بحاجة إلى حذفه.",
  },
  CANNOT_DELETE_LAST_ENTRY: {
    message: "تعذّر حذف البحث الأخير في الطلب.",
    hint: "يُرجى إضافة بحث آخر أولًا ثم حذف البحث المطلوب.",
  },
  FORBIDDEN_EDIT: {
    message: "تعذّر تعديل هذا الطلب لعدم توافر الصلاحية.",
    hint: "نأمل التأكد من أنكم صاحب الطلب أو المشرف، ثم إعادة المحاولة.",
  },
  FORBIDDEN_VIEW: {
    message: "تعذّر عرض هذا الطلب لعدم توافر الصلاحية.",
    hint: "نأمل التأكد من أنكم صاحب الطلب أو المشرف، ثم إعادة المحاولة.",
  },
  FORBIDDEN_VIEW_USER: {
    message: "تعذّر عرض طلبات هذا المستخدم لعدم توافر الصلاحية.",
    hint: "يُرجى طلب العرض من صاحب الحساب أو التواصل مع المشرف.",
  },
  FORBIDDEN_DELETE: {
    message: "تعذّر حذف هذا الطلب لعدم توافر الصلاحية.",
    hint: "نأمل التأكد من أنكم صاحب الطلب أو المشرف، ثم إعادة المحاولة.",
  },
  FORBIDDEN_DELETE_ENTRY: {
    message: "تعذّر حذف هذا البحث لعدم توافر الصلاحية.",
    hint: "نأمل التأكد من أنكم صاحب الطلب أو المشرف، ثم إعادة المحاولة.",
  },
  FORBIDDEN_DELETE_SUBMITTED: {
    message: "تعذّر حذف طلب تم تقديمه لعدم توافر الصلاحية.",
    hint: "نأمل التواصل مع المشرف لحذف الطلب.",
  },
  INCOMPLETE_PENDING: {
    message: "بيانات الطلب غير مكتملة لتحويله إلى معلّق.",
    hint: "يُرجى إكمال الحقول والملفات المطلوبة ثم إعادة المحاولة.",
  },
  FIELD_REQUIRED: {
    message: "هذا الحقل مطلوب.",
    hint: "يُرجى إدخال قيمة للحقل ثم إعادة المحاولة.",
  },
  FILE_REQUIRED: {
    message: "ملف الإثبات مطلوب.",
    hint: "يُرجى إرفاق الملف المطلوب ثم إعادة المحاولة.",
  },
  AT_LEAST_ONE_ENTRY: {
    message: "يجب إضافة بحث واحد على الأقل.",
    hint: "يُرجى إضافة بحث ثم إعادة المحاولة.",
  },
  ENTRY_INCOMPLETE: {
    message: "بيانات البحث غير مكتملة.",
    hint: "يُرجى إكمال حقول البحث وملفاته ثم إعادة المحاولة.",
  },
  ENTRY_NOT_FOUND: {
    message: "تعذّر العثور على البحث المطلوب.",
    hint: "يُرجى تحديث الصفحة ثم اختيار البحث مرة أخرى.",
  },
  ENTRY_STATUS_DRAFT_BLOCKED: {
    message: "تعذّر تغيير حالة البحث في طلب مسودة.",
    hint: "يُرجى تقديم الطلب أولًا ثم تغيير حالة البحث.",
  },
  INVALID_ENTRY_STATUS: {
    message: "حالة البحث المُرسلة غير صالحة.",
    hint: "يُرجى اختيار حالة بحث من الحالات المتاحة ثم إعادة المحاولة.",
  },
  ENTRY_REVERT_AFTER_GRIEVANCE: {
    message: "تعذّر إرجاع نتيجة البحث إلى معلّق بعد التظلم.",
    hint: "يُرجى اختيار «مقبول» أو «مرفوض» ثم إعادة المحاولة.",
  },
  ENTRY_DECIDED: {
    message: "تعذّر حذف البحث لصدور قرار نهائي بشأنه.",
    hint: "يُرجى التواصل مع المشرف إن كنتم بحاجة إلى إعادة النظر في القرار.",
  },
  INVALID_PAGE_RANGE: {
    message: "رقم الصفحة الابتدائية يجب ألا يتجاوز رقم الصفحة النهائية.",
    hint: "يُرجى تصحيح أرقام الصفحات ثم إعادة المحاولة.",
  },
  ADMINISTRATIVE_POSITION_REQUIRED: {
    message: "الوظيفة الإدارية مطلوبة.",
    hint: "يُرجى إدخال الوظيفة الإدارية ثم إعادة المحاولة.",
  },
  ADMINISTRATIVE_POSITION_INVALID: {
    message: "الوظيفة الإدارية المُرسلة غير صالحة.",
    hint: "يُرجى اختيار وظيفة إدارية من القائمة ثم إعادة المحاولة.",
  },
  INVALID_JUDGES_LIST: {
    message: "قائمة المحكّمين مطلوبة.",
    hint: "يُرجى إرسال قائمة المحكّمين ثم إعادة المحاولة.",
  },
  INVALID_JUDGES: {
    message: "بعض المحكّمين غير موجودين أو غير نشطين.",
    hint: "يُرجى اختيار محكّمين نشطين ثم إعادة المحاولة.",
  },
  JUDGES_COUNT_INVALID: {
    message: "عدد المحكّمين المُرسل غير صالح.",
    hint: "يُرجى اختيار العدد المسموح به من المحكّمين ثم إعادة المحاولة.",
  },
  CANNOT_ASSIGN_ON_DRAFT: {
    message: "تعذّر تعيين محكّمين على طلب مسودة.",
    hint: "يُرجى تقديم الطلب أولًا ثم تعيين المحكّمين.",
  },
  CANNOT_ASSIGN_APPLICANT: {
    message: "تعذّر تعيين مقدّم الطلب محكّمًا على طلبه.",
    hint: "يُرجى اختيار محكّم آخر ثم إعادة المحاولة.",
  },
  NOT_ASSIGNED_JUDGE: {
    message: "تعذّر تنفيذ العملية لعدم تعيينكم محكّمًا على هذا الطلب.",
    hint: "نأمل التواصل مع المشرف إن كنتم ترون أن التعيين لم يكتمل.",
  },
  CANNOT_JUDGE_DRAFT: {
    message: "تعذّر التحكيم في طلب لم يُقدَّم بعد.",
    hint: "يُرجى الانتظار حتى تقديم الطلب ثم بدء التحكيم.",
  },
  JUDGING_NOT_STARTED: {
    message: "لم يبدأ التحكيم بعد.",
    hint: "يُرجى بدء التحكيم ثم إعادة المحاولة.",
  },
  JUDGE_PROGRESS_NOT_FOUND: {
    message: "تعذّر العثور على سجل تقدّم المحكّم.",
    hint: "يُرجى إعادة تحميل الصفحة ثم بدء التحكيم من جديد.",
  },
  JUDGING_ALREADY_STARTED: {
    message: "بدأ التحكيم بالفعل.",
    hint: "يُرجى إكمال التقييم ثم إنهاء التحكيم.",
  },
  JUDGING_ALREADY_FINISHED: {
    message: "تم إنهاء التحكيم بالفعل.",
    hint: "نأمل التواصل مع المشرف إن كنتم بحاجة إلى تعديل بعد الإنهاء.",
  },
  JUDGING_EVALUATION_REQUIRED: {
    message: "يجب حفظ التقييم قبل إنهاء التحكيم.",
    hint: "يُرجى حفظ التقييم ثم إنهاء التحكيم.",
  },
  EVALUATION_NOT_FOUND: {
    message: "تعذّر العثور على التقييم المطلوب.",
    hint: "يُرجى تحديث الصفحة ثم إعادة المحاولة.",
  },
  EVALUATION_LOCKED: {
    message: "تم إنهاء التحكيم على هذا الطلب، ولا يمكن تعديل التقييم.",
    hint: "نأمل التواصل مع المشرف إن كنتم بحاجة إلى تعديل التقييم.",
  },
  ALREADY_EVALUATED: {
    message: "تم تسجيل تقييمكم لهذا الطلب من قبل.",
    hint: "يُرجى تعديل التقييم من صفحة التقييم إن كنتم بحاجة إلى ذلك.",
  },
  CANNOT_EVALUATE_DRAFT: {
    message: "تعذّر تقييم طلب لم يُقدَّم بعد.",
    hint: "يُرجى الانتظار حتى تقديم الطلب ثم إعادة المحاولة.",
  },
  GRIEVANCE_NO_DELETE: {
    message: "تعذّر حذف البحث لوجود تظلم قائم على الطلب.",
    hint: "يُرجى الانتظار حتى انتهاء التظلم ثم إعادة المحاولة.",
  },
  GRIEVANCE_NOT_ALLOWED: {
    message: "تعذّر تقديم تظلم على هذا الطلب.",
    hint: "يُرجى التأكد من وجود بحث مرفوض ومن فتح فترة التظلم.",
  },
  GRIEVANCE_AWARD_CLOSED: {
    message: "فترة التظلم على الجائزة غير مفتوحة حاليًا.",
    hint: "يُرجى إعادة المحاولة أثناء فترة التظلم.",
  },
  GRIEVANCE_ALREADY_SUBMITTED: {
    message: "تم تقديم تظلم على هذا الطلب من قبل.",
    hint: "نأمل التواصل مع المشرف إن كنتم بحاجة إلى متابعة التظلم.",
  },
  GRIEVANCE_EDITING_NO_GRIEVANCE: {
    message: "تعذّر فتح الطلب للتعديل لعدم وجود تظلم مفتوح.",
    hint: "يُرجى تقديم تظلم أولًا ثم إعادة المحاولة.",
  },
  GRIEVANCE_EDITING_AWARD_CLOSED: {
    message: "تعذّر فتح الطلب للتعديل لأن فترة تظلم الجائزة انتهت.",
    hint: "يُرجى المحاولة في فترة التظلم التالية إن كانت متاحة.",
  },
  REPORT_NOT_FOUND: {
    message: "تعذّر العثور على التقرير المطلوب.",
    hint: "يُرجى تحديث الصفحة ثم إعادة المحاولة.",
  },
  REPORT_FORBIDDEN: {
    message: "تعذّر عرض هذا التقرير لعدم توافر الصلاحية.",
    hint: "نأمل التأكد من أنكم صاحب الطلب أو المشرف، ثم إعادة المحاولة.",
  },
  REPORTS_FORBIDDEN: {
    message: "تعذّر عرض التقارير لعدم توافر الصلاحية.",
    hint: "نأمل التأكد من صلاحيتكم؛ فهذه الصفحة متاحة للمشرف ولأصحاب الطلبات والمحكّمين المعيّنين.",
  },
  REPORT_FORBIDDEN_DELETE: {
    message: "تعذّر حذف هذا التقرير لعدم توافر الصلاحية.",
    hint: "نأمل التواصل مع المشرف لتنفيذ هذه العملية.",
  },
  REPORT_FORBIDDEN_UPLOAD: {
    message: "تعذّر رفع تقرير لهذا الطلب لعدم توافر الصلاحية.",
    hint: "نأمل التأكد من أنكم صاحب الطلب أو المشرف، ثم إعادة المحاولة.",
  },
  REPORT_NOT_GENERATED: {
    message: "لم يتم توليد التقرير بعد.",
    hint: "يُرجى توليد التقرير أولًا ثم رفع النسخة الموقّعة.",
  },
  REPORT_UPLOAD_META_MISSING: {
    message: "بيانات رفع التقرير غير مكتملة.",
    hint: "يُرجى إعادة المحاولة من صفحة التقرير.",
  },
  REPORT_FILE_REQUIRED: {
    message: "ملف التقرير الموقّع مطلوب.",
    hint: "يُرجى إرفاق ملف التقرير ثم إعادة المحاولة.",
  },
  APPLICATION_HAS_NO_AWARD: {
    message: "الطلب غير مرتبط بجائزة.",
    hint: "نأمل التواصل مع المشرف لتصحيح بيانات الطلب.",
  },
  AWARD_DATA_INCOMPLETE: {
    message: "بيانات الجائزة غير مكتملة.",
    hint: "نأمل التواصل مع مسؤول النظام لاستكمال بيانات الجائزة.",
  },
  FCM_TOKEN_REQUIRED: {
    message: "معرّف الجهاز مطلوب لتفعيل الإشعارات.",
    hint: "يُرجى إعادة تسجيل الدخول ثم تفعيل الإشعارات.",
  },
  NOTIFICATION_NOT_FOUND: {
    message: "تعذّر العثور على الإشعار المطلوب.",
    hint: "يُرجى تحديث الصفحة ثم إعادة المحاولة.",
  },
  NOTIFICATION_FIELDS_REQUIRED: {
    message: "بيانات الإشعار غير مكتملة.",
    hint: "يُرجى إدخال المستخدم والعنوان والنص والنوع ثم إعادة المحاولة.",
  },
  FILE_NOT_FOUND: {
    message: "تعذّر العثور على الملف على الخادم.",
    hint: "يُرجى رفع الملف مرة أخرى ثم إعادة المحاولة.",
  },
  REPORT_FILE_NOT_FOUND: {
    message: "تعذّر العثور على ملف التقرير على الخادم.",
    hint: "يُرجى إعادة توليد التقرير ثم رفع النسخة الموقّعة من جديد.",
  },
  FILE_URL_REQUIRED: {
    message: "رابط الملف أو معرّفه مطلوب.",
    hint: "يُرجى تحديد الملف المطلوب من الصفحة ثم إعادة المحاولة.",
  },
  FILE_FORBIDDEN: {
    message: "تعذّر الوصول إلى هذا الملف لعدم توافر الصلاحية.",
    hint: "نأمل التأكد من صلاحيتكم؛ فالملف متاح لصاحب الطلب أو المحكّم المعيّن أو المشرف.",
  },
  REPORT_UPLOAD_FAILED: {
    message: "تعذّر رفع التقرير الموقّع.",
    hint: "نأمل المحاولة مرة أخرى، وإن استمرت المشكلة يُرجى إبلاغ مسؤول النظام.",
  },
  APPLICATION_ID_REQUIRED: {
    message: "معرّف الطلب مطلوب.",
    hint: "يُرجى فتح الطلب من الصفحة المطلوبة ثم إعادة المحاولة.",
  },
  PRIZE_UNSUPPORTED: {
    message: "هذا النوع من الجوائز غير مدعوم في الاستمارة.",
    hint: "يُرجى التأكد من نوع الجائزة ثم إعادة المحاولة.",
  },
  PRIZE_FORM_MISMATCH: {
    message: "نوع الجائزة لا يطابق هذه الاستمارة.",
    hint: "يُرجى فتح الاستمارة من داخل الطلب الصحيح ثم إعادة المحاولة.",
  },
  REPORT_GENERATE_FORBIDDEN: {
    message: "تعذّر إنشاء تقرير لهذا الطلب لعدم توافر الصلاحية.",
    hint: "نأمل التأكد من صلاحيتكم؛ فهذه العملية متاحة لصاحب الطلب أو المحكّم المعيّن أو المشرف.",
  },
  REPORT_GENERATE_FAILED: {
    message: "تعذّر إنشاء التقرير.",
    hint: "نأمل المحاولة مرة أخرى، وإن استمرت المشكلة يُرجى إبلاغ مسؤول النظام.",
  },
  AWARD_TYPE_INVALID: {
    message: "نوع الجائزة المُرسل غير صالح.",
    hint: "يُرجى اختيار جائزة من الأنواع المتاحة ثم إعادة المحاولة.",
  },
  FILE_TYPE_UNSUPPORTED: {
    message: "نوع الملف غير مدعوم.",
    hint: "يُرجى استخدام ملف PDF أو صورة JPG/PNG.",
  },
  FILE_SIGNATURE_MISMATCH: {
    message: "الملف المرفوع لا يطابق نوعه الحقيقي.",
    hint: "يُرجى رفع ملف صحيح من النوع المسموح به ثم إعادة المحاولة.",
  },
  REPORT_FILE_TYPE_INVALID: {
    message: "يجب أن يكون التقرير الموقّع بصيغة PDF.",
    hint: "يُرجى تحويل التقرير إلى PDF ثم رفعه مرة أخرى.",
  },
  JUDGE_EVALUATED_ADMIN_ONLY: {
    message: "تعيين حالة الطلب إلى «تم التقييم» متاح للإدارة فقط في هذه الجائزة.",
    hint: "نأمل أن ينهي المحكّم تحكيمه من شاشة التقييم، ويتولّى المشرف أو المدير تغيير حالة الطلب.",
  },
  APPLICANT_PARTICIPATION_RESTRICTED: {
    message:
      "نعتذر منكم، لا يمكن تقديم طلب جديد قبل انقضاء فترة الانتظار المقرَّرة بعد المشاركة السابقة.",
    hint:
      "تُطبَّق فترة انتظار مدتها خمس سنوات على جوائز الجامعة الثلاث، ويمكنكم متابعة طلبكم السابق من صفحة «طلباتي».",
  },
  FOURTH_ARBITRATOR_NOT_ELIGIBLE: {
    message: "لا يمكن تفعيل المحكم الرابع قبل اكتمال تحكيم المحكّمين الأساسيين الثلاثة.",
    hint:
      "يُرجى التأكد من تعيين المحكّمين الثلاثة، وإنهاء كلٍّ منهم تحكيمه، وحفظ تقييمه بشكل مكتمل، وإغلاق باب التقديم.",
  },
  FOURTH_ARBITRATOR_ALREADY_ACTIVE: {
    message: "المحكم الرابع مفعَّل على هذا الطلب بالفعل.",
    hint: "يمكنكم متابعة تحكيمه من شاشة التقييم دون إعادة التفعيل.",
  },
  FOURTH_ARBITRATOR_NOT_ACTIVE: {
    message: "لا يمكن للمحكم الرابع إدخال تقييمه قبل تفعيله رسميًا.",
    hint: "يُرجى التواصل مع رئيس اللجنة أو المشرف لتفعيل المحكم الرابع بعد اكتمال تحكيم المحكّمين الثلاثة.",
  },
  FOURTH_ARBITRATOR_INVALID_JUDGE: {
    message: "المستخدم المحدَّد ليس محكمًا نشطًا، أو لا يجوز تعيينه على هذا الطلب.",
    hint: "يُرجى اختيار محكم نشط غير معيّن ضمن المحكّمين الأساسيين وغير مرتبط بالطلب كمتقدّم.",
  },
  FOURTH_JUDGE_CONFLICT: {
    message: "لا يجوز أن يكون المحكم الرابع أحد المحكّمين الأساسيين الثلاثة.",
    hint: "يُرجى اختيار محكم آخر غير معيّن على الطلب.",
  },
};

 
const VALIDATION_MODES = {
  draft: {
    key: "draft",
    label: "حفظ كمسودة",
    description:
      "المسودة تقبل بيانات ناقصة، لكن يجب أن تكون الصيغة صحيحة (رقم، تاريخ، رابط).",
    requireRequiredFields: false,
    enforceFormats: true,
    enforceRanges: true,
    requireFiles: false,
  },
  submit: {
    key: "submit",
    label: "تقديم الطلب",
    description:
      "التقديم يشغّل كل القواعد: الحقول المطلوبة، والصيغ الصحيحة، والحدود، وملفات الإثبات.",
    requireRequiredFields: true,
    enforceFormats: true,
    enforceRanges: true,
    requireFiles: true,
  },
};

const getFormRules = () => ({
  researchScoreMax: RESEARCH_SCORE_MAX,
  researcherRoleScoreMax: RESEARCHER_ROLE_SCORE_MAX,
  judgesCount: JUDGES_COUNT,
  minJudgesCount: 1,
  scientificPublishingJudgesCount: SCIENTIFIC_PUBLISHING_JUDGES_COUNT,
  maxScientificEntries: MAX_ENTRIES,
  maxSuperiorityEntries: MAX_GENERAL_RESEARCH_ENTRIES,
  maxEncouragingEntries: MAX_ENCOURAGING_RESEARCH_ENTRIES,
  passwordMinLength: PASSWORD_MIN,
  passwordMaxBytes: PASSWORD_MAX_BYTES,
  patterns: PATTERNS,
  file: FILE_RULES,
  globalErrors: GLOBAL_ERRORS,
  validationModes: VALIDATION_MODES,
  judgeProgress: getJudgeProgressRules(),
  judgmentStatus: getJudgmentStatusRules(),
  communityActivityTitles: COMMUNITY_ACTIVITY_TITLES,
  administrativePositions: ADMINISTRATIVE_POSITIONS,
  administrativePositionParent: ADMINISTRATIVE_POSITION_PARENT,
  forms: FORMS,
});

module.exports = {
  JUDGES_COUNT,
  SCIENTIFIC_PUBLISHING_JUDGES_COUNT,
  MAX_ENTRIES,
  MAX_GENERAL_RESEARCH_ENTRIES,
  MAX_ENCOURAGING_RESEARCH_ENTRIES,
  FILE_RULES,
  LABELS,
  HINTS,
  PATTERNS,
  CURRENCIES,
  PAYMENT_METHODS,
  PUBLICATION_SCOPES,
  VALIDATION_MODES,
  judgesCountLabel,
  judgesCountMessage,
  judgesRangeMessage,
  COMMUNITY_ACTIVITY_TITLES,
  ADMINISTRATIVE_POSITIONS,
  ADMINISTRATIVE_POSITION_PARENT,
  SCIENTIFIC_DEGREES,
  PRIZE_TITLES,
  CATEGORY_TITLES,
  AWARD_STATUS_VALUES,
  USER_ROLES,
  GLOBAL_ERRORS,
  SCIENTIFIC_REQUIRED_TEXT_FIELDS,
  SUPERIORITY_REQUIRED_TEXT_FIELDS,
  SUPERIORITY_REQUIRED_ITEM_FILES,
  ENCOURAGING_REQUIRED_TEXT_FIELDS,
  ENCOURAGING_REQUIRED_ITEM_FILES,
  HUMAN_REQUIRED_TEXT_FIELDS,
  HUMAN_REQUIRED_ITEM_FILES,
  RESEARCH_SCORE_MAX,
  RESEARCHER_ROLE_SCORE_MAX,
  GENERAL_REQUIRED_ITEM_FILES,
  FORMS,
  normalizeRulePath,
  fieldRule,
  fieldLabel,
  fieldHint,
  hintForMessage,
  hintForField,
  getFormRules,
};