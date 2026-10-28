/**
 * مصدر الحقيقة الوحيد لقواعد فورمات جائزتي النشر العلمي والتفوق.
 *
 * - الباك اند يستورد من هنا: حدود الملفات والمحكّمين والأبحاث، وتسميات الحقول،
 *   والحقول المطلوبة عند التقديم، ومفاتيح بنود النشاط التي تحتاج ملف إثبات.
 * - الفرونت اند يقرأ نفس البيانات من GET /api/config/form-rules، فلا توجد
 *   نسخة ثانية مكتوبة يدويًا في الواجهة.
 *
 * أي تعديل في القواعد أو الرسائل يتم هنا فقط.
 *
 * أسلوب الرسائل (موحّد في الملف كله):
 *   - اللغة: عربية فصحى مبسّطة، بدون عامية.
 *   - الرسالة (message): تذكر المشكلة، ثم الشرط عند الحاجة: «{الحقل} غير صالح، ...».
 *   - التلميح (hint): جملة أمرية تذكر المطلوب، وتنتهي بنقطة،
 *     ومعها مثال بالصيغة «(مثال: ...)» عند الحاجة.
 *   - الأرقام والحدود تأتي من الثوابت (LIMITS وغيرها) ولا تُكتب يدويًا داخل النص.
 */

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
const { EVALUATION_LIMITS } = require("../utils/superiority/general/evaluationLimits");
const { EVALUATION_LIMITS: ENCOURAGING_EVALUATION_LIMITS } = require("../utils/encouraging/general/evaluationLimits");
const { EVALUATION_LIMITS: APPRECIATION_EVALUATION_LIMITS } = require("../utils/appreciation/general/evaluationLimits");
const {
  ADMINISTRATIVE_POSITION_PARENT,
  ADMINISTRATIVE_POSITIONS,
  COMMUNITY_ACTIVITY_TITLES,
} = require("../utils/communityActivities");
const { getJudgeProgressRules } = require("../utils/superiority/general/judgeProgress");
const { getJudgmentStatusRules } = require("../utils/superiority/general/judgmentStatus");

/* ───────────────────────── ثوابت عامة ───────────────────────── */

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

/* حدود الأطوال والأعداد — تُستخدم في القواعد وفي نصوص التلميحات معًا. */
const LIMITS = {
  longTitle: 500,
  url: 2048,
  issn: 100,
  pageNumber: 20,
  doi: 255,
  text: 255,
  receipt: 100,
  fullName: 150,
  authorsPerResearch: 50,
  publishedWorks: 100,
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
  replacementReason: 500,
  publishYearMin: 1900,
  publishYearMax: 2100,
};

const ACTIVE_LABEL = "مفعّل";

/* ───────────────────────── صياغة الأعداد ───────────────────────── */

/* صياغة عربية سليمة لعدد المحكّمين: محكّم واحد / محكّمين / 3 محكّمين */
const judgesCountLabel = (count) => {
  if (count === 1) return "محكّم واحد";
  if (count === 2) return "محكّمين";
  return `${count} محكّمين`;
};

/* الرسالة الموحّدة لخطأ عدد المحكّمين (عدد ثابت) — تستخدمها طلبات النشر العلمي */
const judgesCountMessage = (count) =>
  `يجب تعيين ${judgesCountLabel(count)} بالضبط (لا أكثر ولا أقل)`;

/* رسالة نطاق المحكّمين (من محكّم واحد إلى الحد الأقصى) — تستخدمها طلبات التفوق */
const judgesRangeMessage = (max) =>
  `يجب تعيين محكّم واحد على الأقل وبحد أقصى ${judgesCountLabel(max)}`;

/* صياغة عدد العناصر في رسائل المصفوفات: عنصر واحد / عنصرين / 3 عناصر / 11 عنصرًا */
const itemsLabel = (count) => {
  if (count === 1) return "عنصر واحد";
  if (count === 2) return "عنصرين";
  return count <= 10 ? `${count} عناصر` : `${count} عنصرًا`;
};

/* ───────────────────────── الأنماط (Regex) ─────────────────────────
 * مصدر واحد: الباك يستخدمها في الـvalidators، والفرونت يقرؤها عبر
 * GET /api/config/form-rules فلا توجد نسخة Regex ثانية في الواجهة.
 * بجانب كل نمط مثال حتى يقول التلميح «ما الصحيح» مع مثال.
 */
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
  allowedMimeTypes: ["application/pdf", "image/jpeg", "image/png"],
  allowedExtensions: [".pdf", ".jpg", ".jpeg", ".png"],
  hint: `الملفات المسموحة: PDF أو صورة JPG/PNG، بحد أقصى ${MAX_FILE_MB} ميجابايت.`,
};

/* ───────────────────────── تسميات الحقول ─────────────────────────
 * مستخدمة في رسائل الباك وفي الفرونت.
 */
const LABELS = {
  awardId: "الجائزة",
  status: "حالة الطلب",
  judgeIds: "قائمة المحكّمين",
  replacementReason: "سبب استبدال المحكّم",
  internationalResearchEvaluation: "قائمة الأبحاث العلمية",
  journalTitle: "عنوان المجلة",
  journalUrl: "رابط المجلة",
  isDrafted: "مسودة",
  wosClassification: "تصنيف WOS",
  scopusClassification: "تصنيف Scopus",
  journalRole: "دور الباحث",
  researchTitle: "عنوان البحث",
  researchUrl: "رابط البحث",
  researchAuthors: "قائمة المؤلفين",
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
  administrativePositions: "المناصب الإدارية",
  title: "نوع النشاط",
  count: "العدد",
  pdf: "ملف الإثبات",
  image: "صورة الإثبات",
  administrativePosition: "المنصب الإداري",
  scope: "نوع النشر",
  link: "الرابط",
  publishingHousesName: "اسم دار النشر",
  publisherName: "اسم الناشر",
  publishYear: "سنة النشر",

  /* ── الحساب وكلمة المرور ── */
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

  /* ── إدارة الجوائز والفئات وأنواع الجوائز ── */
  awardTitle: "عنوان الجائزة",
  description: "وصف الجائزة",
  prize: "نوع الجائزة",
  category: "الفئة",
  startDate: "تاريخ البداية",
  endDate: "تاريخ النهاية",
  awardStatus: "حالة الجائزة",
  categoryTitle: "اسم الفئة",
  prizeTitle: "اسم الجائزة",

  /* ── الهيكل الأكاديمي ── */
  structureTitle: "الاسم",

  /* ── إدارة المؤلفين ── */
  belongsToQU: "المؤلف من جامعة قنا",
  nationalId: "الرقم القومي",
  nameAr: "الاسم بالعربية",
  nameEn: "الاسم بالإنجليزية",
  authorEmail: "البريد الإلكتروني للمؤلف",
  job: "الوظيفة",

  /* ── التظلم ومراجعة الطلبات ── */
  reason: "السبب",
  referenceCode: "الرقم المرجعي",
  journalStatus: "حالة البحث",
  journalRejectionReason: "سبب رفض البحث",
  isSpecialized: "متخصصة",
  councilRatingBand: "تقييم المجلس الأعلى",
  quartile: "الربع (Quartile)",
  researcherRole: "دور الباحث",

  /* ── تقييم التفوق ── */
  hindexScore: "درجة h-index",
  citationsScore: "درجة الاقتباسات",
  researchRoleScore: "درجة دور الباحث",
  quartileScore: "درجة الربع (Quartile)",
};

/* ───────────────────────── التلميحات ─────────────────────────
 * المبدأ: الناقص → ما المطلوب، والغلط → ما الصحيح مع مثال.
 */
const DATE_HINT = `استخدم الصيغة YYYY-MM-DD (مثال: ${PATTERNS.isoDate.example}).`;
const URL_HINT = "أدخل رابطًا كاملًا يبدأ بـ http:// أو https://.";
const urlHint = (what) => `أدخل رابط ${what} كاملًا، على أن يبدأ بـ http:// أو https://.`;
const uploadHint = (what) =>
  `ارفع ${what} بصيغة PDF أو JPG/PNG، بحد أقصى ${MAX_FILE_MB} ميجابايت.`;
const oneOfHint = (verb, what, values) => `${verb} ${what} من: ${values.join("، ")}.`;
const scoreRangeHint = (max, example) =>
  `أدخل عددًا صحيحًا من 0 إلى ${max} (مثال: ${example}).`;

const HINTS = {
  /* ── طلبات الجوائز ── */
  awardId: "اختر الجائزة المتاحة للتقديم من القائمة.",
  status: "اختر «مسودة» للحفظ دون تقديم، أو «معلّق» لتقديم الطلب.",
  reviewStatus: oneOfHint("اختر", "حالة الطلب", REVIEW_STATUSES),
  judgeIds: `اختر من محكّم واحد إلى ${judgesCountLabel(JUDGES_COUNT)} نشطين. لاستبدال محكّم أو إزالته، احذفه من القائمة واكتب السبب، وسيُسجَّل المحكّم السابق في سجل الاستبدالات.`,
  scientificPublishingJudgeIds: `عدد المحكّمين المطلوب لطلبات النشر العلمي: ${judgesCountLabel(SCIENTIFIC_PUBLISHING_JUDGES_COUNT)} بالضبط.`,
  replacementReason: "اكتب سبب استبدال المحكّم أو إزالته (مثال: اعتذار المحكّم أو طلبه إنهاء عمله).",
  journalTitle: `اكتب الاسم الكامل للمجلة كما هو منشور (حتى ${LIMITS.longTitle} حرف).`,
  journalUrl: urlHint("المجلة"),
  journalRole: oneOfHint("اختر", "دورك في البحث", JOURNAL_ROLES),
  researchTitle: `اكتب عنوان البحث كاملًا كما هو منشور (حتى ${LIMITS.longTitle} حرف).`,
  researchUrl: urlHint("البحث"),
  researchAuthors: `أضف مؤلفًا واحدًا على الأقل إن كان دورك «مراسل» أو «مشارك»، أو اترك القائمة فارغة إن كنت «وحيد» (حتى ${LIMITS.authorsPerResearch} مؤلفًا).`,
  publishDate: DATE_HINT,
  journal_ISSN: `أدخل رقم ISSN كما هو مكتوب على المجلة (حتى ${LIMITS.issn} حرف).`,
  pageCountFrom: `أدخل رقم الصفحة الابتدائية بالأرقام الإنجليزية (حتى ${LIMITS.pageNumber} خانة).`,
  pageCountTo: "أدخل رقم الصفحة النهائية بالأرقام الإنجليزية، على ألا يقل عن رقم الصفحة الابتدائية.",
  DOIFactor: `أدخل معرّف DOI كاملًا (حتى ${LIMITS.doi} حرفًا).`,
  impactFactor: "أدخل معامل التأثير كرقم غير سالب (مثال: 2.5).",
  isSpecialized: "حدد إذا كانت المجلة متخصصة (نعم) أو عامة (لا).",
  councilRatingBand: oneOfHint("اختر", "تقييم المجلس الأعلى", ["7", "5-6", "3-4", "1-2"]),
  quartile: oneOfHint("اختر", "الربع (Quartile)", ["q1", "q2", "q3", "q4"]),
  researcherRole: oneOfHint("اختر", "دورك في البحث", ["وحيد", "مراسل", "مشارك"]),
  wosQuartile: oneOfHint("اختر", "ربع WOS", QUARTILES),
  scopusQuartile: oneOfHint("اختر", "ربع Scopus", QUARTILES),
  valueNumber: "أدخل قيمة الدفع كرقم غير سالب.",
  valueWords: "اكتب قيمة الدفع بالحروف كما هي مكتوبة في الإيصال.",
  currency: oneOfHint("اختر", "العملة", CURRENCIES),
  date: DATE_HINT,
  name: "اكتب اسم المستلم كما هو مكتوب في الإيصال.",
  receiptNumber: `أدخل رقم الإيصال (حتى ${LIMITS.receipt} حرف).`,
  method: oneOfHint("اختر", "طريقة الدفع", PAYMENT_METHODS),
  hIndex: "أدخل معامل h-index كرقم صحيح غير سالب.",
  citations: "أدخل عدد الاقتباسات كرقم صحيح غير سالب.",
  count: "أدخل عددًا صحيحًا غير سالب.",
  academicActivities:
    "أضف الإشراف على الرسائل والمؤلفات العلمية والتحكيم الخارجي في مكان واحد، مع رفع إثبات لكل بند.",
  administrativePosition: oneOfHint("اختر", "المنصب الإداري", ADMINISTRATIVE_POSITIONS),
  title: `اختر نوع النشاط من القائمة (حتى ${LIMITS.activityTypes} نوعًا).`,
  pdf: FILE_RULES.hint,
  image: FILE_RULES.hint,
  link: URL_HINT,
  publishingHousesName: `اكتب اسم دار النشر (حتى ${LIMITS.text} حرفًا).`,
  publisherName: `اكتب اسم الناشر (حتى ${LIMITS.text} حرفًا).`,
  publishYear: `أدخل سنة النشر بين ${LIMITS.publishYearMin} و${LIMITS.publishYearMax}.`,
  scope: oneOfHint("اختر", "نوع النشر", PUBLICATION_SCOPES),

  /* ── الحساب وكلمة المرور ── */
  email: `أدخل بريدك الجامعي الذي ينتهي بـ svu.edu.eg أو svnu.edu.eg (مثال: ${PATTERNS.universityEmail.example}).`,
  password: `أدخل كلمة مرور من ${PASSWORD_MIN} أحرف على الأقل، ولا يجوز أن تتكوّن من مسافات فقط (مثال: J3za@2026).`,
  newPassword: `أدخل كلمة مرور جديدة من ${PASSWORD_MIN} أحرف على الأقل، ولا يجوز أن تتكوّن من مسافات فقط (مثال: J3za@2026).`,
  confirmPassword: "أعد كتابة كلمة المرور نفسها تمامًا.",
  otp: `أدخل رمز التحقق المكوّن من 6 أرقام إنجليزية (مثال: ${PATTERNS.otp.example}).`,
  userId: "يُرسَل المعرّف من النظام تلقائيًا ولا يمكن تعديله يدويًا.",
  fullName: `اكتب اسمك الكامل كما في البطاقة (حتى ${LIMITS.fullName} حرفًا، مثال: أحمد محمد علي حسن).`,
  phoneNumber: `أدخل رقم هاتف من 11 رقمًا إنجليزيًا يبدأ بـ 010 أو 011 أو 012 أو 015 (مثال: ${PATTERNS.phone.example}).`,
  NID: `أدخل الرقم القومي المكوّن من 14 رقمًا إنجليزيًا (مثال: ${PATTERNS.nid.example}).`,
  scientificDegree: oneOfHint("اختر", "الدرجة العلمية", SCIENTIFIC_DEGREES),
  university: "اختر الجامعة من القائمة.",
  college: "اختر الكلية من القائمة (بعد اختيار الجامعة).",
  department: "اختر القسم من القائمة (بعد اختيار الكلية).",
  role: oneOfHint("اختر", "الدور", USER_ROLES),

  /* ── الجوائز والفئات والهيكل والمؤلفون والتظلم ── */
  awardTitle: `اكتب اسم الجائزة (${LIMITS.awardTitleMin} أحرف على الأقل، مثال: جائزة النشر العلمي 2026).`,
  description: `اكتب وصف الجائزة (${LIMITS.awardDescriptionMin} أحرف على الأقل، مثال: جائزة تشجيعية للباحثين في علوم الحاسوب).`,
  prize: oneOfHint("اختر", "نوع الجائزة", PRIZE_TITLES),
  category: `اختر الفئة المناسبة (إلزامية لكل الجوائز عدا «${SCIENTIFIC_PUBLISHING_TITLE}»).`,
  startDate: DATE_HINT,
  endDate: `أدخل تاريخًا بعد تاريخ البداية بالصيغة YYYY-MM-DD (مثال: 2026-12-31).`,
  awardStatus: oneOfHint("اختر", "حالة الجائزة", AWARD_STATUS_VALUES),
  categoryTitle: oneOfHint("اختر", "اسم الفئة", CATEGORY_TITLES),
  prizeTitle: oneOfHint("اختر", "اسم الجائزة", PRIZE_TITLES),
  structureTitle: `اكتب الاسم (حتى ${LIMITS.structureTitle} حرف، مثال: كلية علوم الحاسبات).`,
  belongsToQU:
    "اختر «نعم» إن كان المؤلف من جامعة قنا، وعندها يلزم إدخال الكلية والقسم والرقم القومي.",
  nationalId: `أدخل الرقم القومي المكوّن من 14 رقمًا إنجليزيًا (مثال: ${PATTERNS.nid.example}).`,
  nameAr: `اكتب اسم المؤلف بالعربية (${LIMITS.personNameMin} أحرف على الأقل).`,
  nameEn: `اكتب اسم المؤلف بالإنجليزية (${LIMITS.personNameMin} أحرف على الأقل).`,
  authorEmail: `أدخل بريد المؤلف الإلكتروني (مثال: ${PATTERNS.email.example}).`,
  job: `اكتب الوظيفة الحالية (حتى ${LIMITS.job} حرف، مثال: associate professor).`,
  reason: `اكتب السبب (من ${LIMITS.reasonMin} إلى ${LIMITS.reasonMax} حرف).`,
  referenceCode: "الرقم المرجعي للطلب يُولَّد تلقائيًا من النظام.",
  journalStatus: oneOfHint("اختر", "حالة البحث", JOURNAL_STATUSES),
  journalRejectionReason: "اكتب سبب رفض البحث (إلزامي عندما تكون الحالة «rejected»).",

  /* ── تقييم التفوق (تلميحات عامة للرسائل؛ قواعد الاحتساب في فورم التقييم) ── */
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

/*
 * عكس LABELS → HINTS.
 * المصانع (textField/urlField/dateField/...) تأخذ التسمية فتجد التلميح الغني
 * تلقائيًا بدل كتابة نسخة ثانية منه.
 */
const HINT_BY_LABEL = Object.fromEntries(
  Object.entries(LABELS)
    .map(([key, label]) => [label, HINTS[key]])
    .filter(([, hint]) => Boolean(hint)),
);

const hintForLabel = (label) => HINT_BY_LABEL[label] || "";

/* ───────────────────────── مصانع الحقول ───────────────────────── */

/* حقل بتسمية وتلميح من LABELS/HINTS بمفتاحه (أو بمفتاح تلميح مختلف). */
const f = (key, rule, hintKey = key) => ({
  ...rule,
  label: LABELS[key],
  hint: HINTS[hintKey],
});

const textField = (label, maxLength, hint) => ({
  type: "text",
  label,
  maxLength,
  hint: hint || hintForLabel(label) || `أدخل ${label}.`,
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
  hint: hint || hintForLabel(label) || "أدخل رقمًا غير سالب.",
});

const booleanField = (label, hint) => ({
  type: "boolean",
  label,
  hint: hint || hintForLabel(label) || "فعّل الخيار إن كان ينطبق عليك.",
});

const enumField = (label, allowedValues, hint) => ({
  type: "enum",
  label,
  allowedValues,
  hint: hint || hintForLabel(label) || oneOfHint("اختر", label, allowedValues),
});

const fileField = (label, hint) => ({
  type: "file",
  label,
  hint: hint || FILE_RULES.hint,
});

/* بند نشاط: مفعّل + عدد + ملف إثبات (PDF) + صورة إثبات */
const flagField = (label) => ({
  type: "object",
  label,
  fields: {
    active: booleanField(ACTIVE_LABEL),
    count: numberField(LABELS.count, { min: 0, integer: true, hint: HINTS.count }),
    pdf: fileField(LABELS.pdf),
    image: fileField(LABELS.image),
  },
});

const objectField = (label, fields) => ({
  type: "object",
  label,
  fields: { active: booleanField(ACTIVE_LABEL), ...fields },
});

/* مجموعة بنود جوائز/منح: كل عنصر زوج [مفتاح، تسمية] */
const awardScope = (label, entries) =>
  objectField(
    label,
    Object.fromEntries(entries.map(([key, entryLabel]) => [key, flagField(entryLabel)])),
  );

/* تصنيف المجلة (WOS / Scopus) */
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

/* ───────── حقول الأبحاث (مشتركة بين فورمَي النشر العلمي والتفوق) ───────── */
const RESEARCH_PATH = "internationalResearchEvaluation.*";
const researchPath = (name) => `${RESEARCH_PATH}.${name}`;

const researchListField = (max) => ({
  type: "array",
  label: LABELS.internationalResearchEvaluation,
  maxItems: max,
  minItemsOnSubmit: 1,
  hint: `أضف بحثًا واحدًا على الأقل، وبحد أقصى ${max} أبحاث.`,
});

const researchEntryFields = ({
  withDraftFlag = false,
  withScopus = false,
  impactFactorRequired = false,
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
  [researchPath("researchAuthors")]: {
    type: "array",
    label: LABELS.researchAuthors,
    maxItems: LIMITS.authorsPerResearch,
    minItemsOnSubmit: 0,
    rule: "unique",
    hint: HINTS.researchAuthors,
  },
  [researchPath("publishDate")]: {
    ...dateField(LABELS.publishDate),
    requiredOnSubmit: true,
  },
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
    ...enumField(LABELS.researcherRole, ["وحيد", "مراسل", "مشارك"], HINTS.researcherRole),
    requiredOnSubmit: true,
  },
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
    ...(impactFactorRequired && { requiredOnSubmit: true }),
  },
});

/* ───────────────────────── فورم النشر العلمي ───────────────────────── */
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

/* ───────────────────────── فورم التفوق ───────────────────────── */
const superiority = {
  key: "superiority",
  title: SUPERIORITY_TITLE,
  maxEntries: MAX_GENERAL_RESEARCH_ENTRIES,
  fields: {
    awardId: awardIdField(),
    status: statusField(),
    internationalResearchEvaluation: researchListField(MAX_GENERAL_RESEARCH_ENTRIES),
    ...researchEntryFields({ impactFactorRequired: true }),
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
        image: fileField(LABELS.image),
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
            ]),
            isRegional: awardScope("جوائز إقليمية", [
              ["award", "جوائز"],
              ["grants", "منح"],
            ]),
            isLocal: awardScope("جوائز محلية", [["award", "جوائز"]]),
          },
        },
        scientificBodyMembership: {
          type: "object",
          label: LABELS.scientificBodyMembership,
          fields: {
            isInternational: flagField("عضوية هيئة علمية دولية"),
            isSpecial: flagField("عضوية جمعية علمية متخصصة"),
            isLocal: flagField("عضوية هيئة علمية محلية"),
          },
        },
        conferenceParticipation: {
          type: "object",
          label: LABELS.conferenceParticipation,
          fields: {
            isInternationalConference: flagField("مؤتمر دولي"),
            isLocalConference: flagField("مؤتمر محلي"),
            isParticipatingConference: flagField("مشاركة في مؤتمر"),
            isInternationalArtsExhibition: flagField("معرض فني دولي"),
            isLocalArtsExhibition: flagField("معرض فني محلي"),
          },
        },
        thesisSupervision: {
          type: "object",
          label: LABELS.thesisSupervision,
          fields: { isSupervised: flagField("الإشراف على رسائل علمية") },
        },
        publishedWorks: {
          type: "array",
          label: LABELS.publishedWorks,
          maxItems: LIMITS.publishedWorks,
          hint: `أضف المؤلفات العلمية (حتى ${LIMITS.publishedWorks} مؤلف).`,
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
            pdf: fileField(LABELS.pdf),
            image: fileField(LABELS.image),
          },
        },
        reviewActivities: {
          type: "object",
          label: LABELS.reviewActivities,
          fields: {
            isInternational: flagField("تحكيم مجلات دولية"),
            isThesis: flagField("تحكيم رسائل علمية"),
            isBook: flagField("تحكيم كتب"),
          },
        },
        fundedResearch: {
          type: "object",
          label: LABELS.fundedResearch,
          fields: {
            isMain: flagField("باحث رئيسي في بحث ممول"),
            isParticipant: flagField("مشارك في بحث ممول"),
            isCenterOrLab: flagField("عمل في مركز أو معمل بحثي"),
            isUni: flagField("بحث ممول من الجامعة"),
          },
        },
        communityActivities: {
          type: "array",
          label: LABELS.communityActivities,
          maxItems: LIMITS.communityActivities,
          hint: `أضف الأنشطة المجتمعية (حتى ${LIMITS.communityActivities} نشاط). ملف الإثبات اختياري.`,
          fields: {
            title: f("title", {
              type: "array",
              maxItems: LIMITS.activityTypes,
              allowedValues: COMMUNITY_ACTIVITY_TITLES,
            }),
            /* القائمة الثانية: تظهر فقط عندما يكون النوع «مناصب إدارية» */
            administrativePosition: f("administrativePosition", {
              type: "enum",
              allowedValues: ADMINISTRATIVE_POSITIONS,
              requiredWhen: {
                field: "title",
                value: ADMINISTRATIVE_POSITION_PARENT,
              },
            }),
            count: numberField(LABELS.count, { min: 0, integer: true, hint: HINTS.count }),
            /* ملف الإثبات: ظاهر ومتاح لكل أنواع الأنشطة */
            pdf: { ...fileField(LABELS.pdf), alwaysVisible: true },
          },
        },
      },
    },
  },
};

/* ───────────────────── فورم جائزة الجامعة التشجيعية ───────────────────── */
const encouraging = {
  key: "encouraging",
  title: ENCOURAGING_TITLE,
  maxEntries: MAX_ENCOURAGING_RESEARCH_ENTRIES,
  fields: {
    awardId: awardIdField(),
    status: statusField(),
    internationalResearchEvaluation: researchListField(
      MAX_ENCOURAGING_RESEARCH_ENTRIES,
    ),
    /* تصنيف WOS فقط (بدون Scopus) وبدون إلزام معامل التأثير */
    ...researchEntryFields({ impactFactorRequired: false }),
    /*
     * تاريخ النشر إلزامي عند التقديم، لكن بدون فحص نطاق: أي تاريخ قديم يُحفظ كما هو،
     * والتقييم وحده يستبعد ما هو خارج نافذة آخر 5 سنوات.
     */
    [researchPath("publishDate")]: {
      ...dateField(LABELS.publishDate),
      requiredOnSubmit: true,
    },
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
        image: fileField(LABELS.image),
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
            ]),
            isRegional: awardScope("جوائز إقليمية", [
              ["award", "جوائز"],
              ["grants", "منح"],
            ]),
            isLocal: awardScope("جوائز محلية", [["award", "جوائز"]]),
          },
        },
        scientificBodyMembership: {
          type: "object",
          label: LABELS.scientificBodyMembership,
          fields: {
            isInternational: flagField("عضوية هيئة علمية دولية"),
            isSpecial: flagField("عضوية جمعية علمية متخصصة"),
            isLocal: flagField("عضوية هيئة علمية محلية"),
          },
        },
        conferenceParticipation: {
          type: "object",
          label: LABELS.conferenceParticipation,
          fields: {
            isInternationalConference: flagField("مؤتمر دولي"),
            isLocalConference: flagField("مؤتمر محلي"),
            isParticipatingConference: flagField("مشاركة في مؤتمر"),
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
              fields: { isSupervised: flagField("الإشراف على رسائل علمية") },
            },
            publishedWorks: {
              type: "array",
              label: LABELS.publishedWorks,
              maxItems: LIMITS.publishedWorks,
              hint: `أضف المؤلفات العلمية (حتى ${LIMITS.publishedWorks} مؤلف).`,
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
                pdf: fileField(LABELS.pdf),
                image: fileField(LABELS.image),
              },
            },
            reviewActivities: {
              type: "object",
              label: LABELS.reviewActivities,
              fields: {
                isInternational: flagField("تحكيم مجلات دولية"),
              },
            },
          },
        },
        fundedResearch: {
          type: "object",
          label: LABELS.fundedResearch,
          fields: {
            isMain: flagField("باحث رئيسي في بحث ممول"),
            isParticipant: flagField("مشارك في بحث ممول"),
            isCenterOrLab: flagField("عمل في مركز أو معمل بحثي"),
          },
        },
        communityActivities: {
          type: "array",
          label: LABELS.communityActivities,
          maxItems: LIMITS.communityActivities,
          hint: `أضف الأنشطة المجتمعية (حتى ${LIMITS.communityActivities} نشاط). ملف الإثبات اختياري.`,
          fields: {
            title: f("title", {
              type: "array",
              maxItems: LIMITS.activityTypes,
              allowedValues: COMMUNITY_ACTIVITY_TITLES,
            }),
            /* القائمة الثانية: تظهر فقط عندما يكون النوع «مناصب إدارية» */
            administrativePosition: f("administrativePosition", {
              type: "enum",
              allowedValues: ADMINISTRATIVE_POSITIONS,
              requiredWhen: {
                field: "title",
                value: ADMINISTRATIVE_POSITION_PARENT,
              },
            }),
            count: numberField(LABELS.count, { min: 0, integer: true, hint: HINTS.count }),
            /* ملف الإثبات: ظاهر ومتاح لكل أنواع الأنشطة */
            pdf: { ...fileField(LABELS.pdf), alwaysVisible: true },
          },
        },
      },
    },
  },
};

/* الحقول النصية المطلوبة عند التقديم (pending) — الباك والفرونت يستوردانها */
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

/* الملفات المطلوبة لبنود النشاط عند التقديم (التفوق) */
const SUPERIORITY_REQUIRED_ITEM_FILES = [
  ["scientificActivity.awardsGrantsPatents.isGlobal.award", "جوائز عالمية"],
  ["scientificActivity.awardsGrantsPatents.isGlobal.grants", "منح عالمية"],
  ["scientificActivity.awardsGrantsPatents.isGlobal.patents", "براءات اختراع عالمية"],
  ["scientificActivity.awardsGrantsPatents.isRegional.award", "جوائز إقليمية"],
  ["scientificActivity.awardsGrantsPatents.isRegional.grants", "منح إقليمية"],
  ["scientificActivity.awardsGrantsPatents.isLocal.award", "جوائز محلية"],
  ["scientificActivity.scientificBodyMembership.isInternational", "عضوية هيئة علمية دولية"],
  ["scientificActivity.scientificBodyMembership.isSpecial", "عضوية جمعية علمية متخصصة"],
  ["scientificActivity.scientificBodyMembership.isLocal", "عضوية هيئة علمية محلية"],
  ["scientificActivity.conferenceParticipation.isInternationalConference", "مؤتمر دولي"],
  ["scientificActivity.conferenceParticipation.isLocalConference", "مؤتمر محلي"],
  ["scientificActivity.conferenceParticipation.isParticipatingConference", "مشاركة في مؤتمر"],
  [
    "scientificActivity.conferenceParticipation.isInternationalArtsExhibition",
    "معرض فني دولي",
  ],
  ["scientificActivity.conferenceParticipation.isLocalArtsExhibition", "معرض فني محلي"],
  ["scientificActivity.thesisSupervision.isSupervised", "الإشراف على رسائل علمية"],
  ["scientificActivity.reviewActivities.isInternational", "تحكيم مجلات دولية"],
  ["scientificActivity.reviewActivities.isThesis", "تحكيم رسائل علمية"],
  ["scientificActivity.reviewActivities.isBook", "تحكيم كتب"],
  ["scientificActivity.fundedResearch.isMain", "باحث رئيسي في بحث ممول"],
  ["scientificActivity.fundedResearch.isParticipant", "مشارك في بحث ممول"],
  ["scientificActivity.fundedResearch.isCenterOrLab", "عمل في مركز أو معمل بحثي"],
  ["scientificActivity.fundedResearch.isUni", "بحث ممول من الجامعة"],
];

/* الملفات المطلوبة لبنود النشاط عند التقديم (التشجيعية) */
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
  ["scientificActivity.scientificBodyMembership.isLocal", "عضوية هيئة علمية محلية"],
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

/* ───────── فورم الحساب وكلمة المرور (تسجيل / دخول / استعادة) ───────── */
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

/* ───────── فورم الملف الشخصي (تعديل بيانات الحساب) ───────── */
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
    // كلمة المرور اختيارية في التعديل (للمستخدم أن يغيّرها أو لا).
    password: { ...auth.fields.password, required: false },
    confirmPassword: { ...auth.fields.confirmPassword, required: false },
  },
};

/* ───────── فورم إدارة المستخدمين (إنشاء / تعديل) ───────── */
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

/* ───────── فورم إدارة الجوائز ───────── */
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

/* ───────── فورم إدارة الفئات ───────── */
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

/* ───────── فورم إدارة أنواع الجوائز ───────── */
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

/* ───────── فورم الهيكل الأكاديمي (جامعة / كلية / قسم) ───────── */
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

/* ───────── فورم إدارة المؤلفين ───────── */
const authorManagement = {
  key: "authorManagement",
  title: "إدارة المؤلفين",
  fields: {
    belongsToQU: f("belongsToQU", { type: "boolean", required: true }),
    nationalId: f("nationalId", { type: "text", pattern: "nid" }),
    nameAr: f("nameAr", { type: "text", required: true, minLength: LIMITS.personNameMin }),
    nameEn: f("nameEn", { type: "text", required: true, minLength: LIMITS.personNameMin }),
    email: f("authorEmail", { type: "email", required: true, pattern: "email" }),
    job: f("job", { type: "text", required: true, maxLength: LIMITS.job }),
    academicDegree: f("scientificDegree", {
      type: "enum",
      required: true,
      allowedValues: SCIENTIFIC_DEGREES,
    }),
    university: f("university", { type: "text", maxLength: LIMITS.affiliation }),
    college: f("college", { type: "text", maxLength: LIMITS.affiliation }),
    department: f("department", { type: "text", maxLength: LIMITS.affiliation }),
  },
};

/* ───────── فورم التظلم ───────── */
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

/* ───────── فورم تعيين المحكّمين (من محكّم واحد إلى JUDGES_COUNT) ───────── */
const judgeAssignment = {
  key: "judgeAssignment",
  title: "تعيين المحكّمين",
  /* الحد الأقصى للمحكّمين النشطين؛ يجوز تعيين أقل (محكّم واحد على الأقل). الاستبدال مسموح (عدا النشر العلمي). */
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
    reason: f("replacementReason", {
      type: "text",
      maxLength: LIMITS.replacementReason,
    }),
  },
};

/* ───────── تعيين محكّم طلبات النشر العلمي: عدد ثابت ───────── */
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

/* ───────── فورم مراجعة الطلب (الأدمن / المحكّم) ───────── */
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

/* ───────── فورم تقييم التفوق (المحكّم) ───────── */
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

const appreciationLimits = APPRECIATION_EVALUATION_LIMITS;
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
        hIndex: { type: "number", label: LABELS.hIndex, min: 0, integer: true, hint: HINTS.hIndex },
        citations: { type: "number", label: LABELS.citations, min: 0, integer: true, hint: HINTS.citations },
        image: { type: "file", label: LABELS.image },
      },
    },
    scientificActivity: {
      type: "object",
      label: LABELS.scientificActivity,
      fields: {
        awardsGrantsPatents: { type: "object", label: LABELS.awardsGrantsPatents },
        scientificBodyMembership: { type: "object", label: LABELS.scientificBodyMembership },
        conferenceParticipation: { type: "object", label: LABELS.conferenceParticipation },
        thesisSupervision: { type: "object", label: LABELS.thesisSupervision },
        publishedWorks: { type: "array", label: LABELS.publishedWorks },
        reviewActivities: { type: "object", label: LABELS.reviewActivities },
        fundedResearch: { type: "object", label: LABELS.fundedResearch },
        communityActivities: { type: "array", label: LABELS.communityActivities },
        administrativePositions: { type: "array", label: LABELS.administrativePositions },
      },
    },
  },
};

const appreciationEvaluation = {
  key: "appreciationEvaluation",
  title: "تقييم جائزة التقديرية",
  maxTotal: appreciationLimits.finalScore,
  groups: [
    { key: "scipScore", title: "النشر العلمي الدولي", maxTotal: appreciationLimits.scipScore.total },
    { key: "scientificActivity", title: "النشاط العلمي", maxTotal: appreciationLimits.scientificActivity.total },
    { key: "communityActivity", title: "النشاط المجتمعي والمناصب", maxTotal: appreciationLimits.communityActivity.total },
  ],
  fields: {
    hindexScore: { type: "number", required: true, min: 0, max: appreciationLimits.scipScore.hindexScore, integer: true, label: LABELS.hindexScore },
    citationsScore: { type: "number", required: true, min: 0, max: appreciationLimits.scipScore.citationsScore, integer: true, label: LABELS.citationsScore },
    awardsGrantsPatents: { type: "number", required: true, min: 0, max: appreciationLimits.scientificActivity.awardsGrantsPatents, integer: true, label: LABELS.awardsGrantsPatents },
    scientificBodyMembership: { type: "number", required: true, min: 0, max: appreciationLimits.scientificActivity.scientificBodyMembership, label: LABELS.scientificBodyMembership },
    conferenceParticipation: { type: "number", required: true, min: 0, max: appreciationLimits.scientificActivity.conferenceParticipation, label: LABELS.conferenceParticipation },
    thesisSupervision: { type: "number", required: true, min: 0, max: appreciationLimits.scientificActivity.thesisSupervision, label: LABELS.thesisSupervision },
    publishedWorks: { type: "number", required: true, min: 0, max: appreciationLimits.scientificActivity.publishedWorks, label: LABELS.publishedWorks },
    reviewActivities: { type: "number", required: true, min: 0, max: appreciationLimits.scientificActivity.reviewActivities, label: LABELS.reviewActivities },
    fundedResearch: { type: "number", required: true, min: 0, max: appreciationLimits.scientificActivity.fundedResearch, label: LABELS.fundedResearch },
    communityActivitySub: { type: "number", required: true, min: 0, max: appreciationLimits.communityActivity.communityActivitySub, label: LABELS.communityActivitySub },
    administrativePositions: { type: "number", required: true, min: 0, max: appreciationLimits.communityActivity.administrativePositions, label: LABELS.administrativePositions },
  },
};

const FORMS = {
  scientificPublishing,
  superiority,
  auth,
  profile,
  usersManagement,
  awardManagement,
  categoryManagement,
  prizeManagement,
  academicStructure,
  authorManagement,
  grievance,
  judgeAssignment,
  scientificPublishingJudgeAssignment,
  applicationReview,
  superiorityEvaluation,
  encouraging,
  encouragingEvaluation,
  appreciation,
  appreciationEvaluation,
};

/* ───────────────────────── رسائل الأخطاء ─────────────────────────
 * التذكير والتأنيث: الرسالة تُبنى حسب أول كلمة في التسمية.
 * أسماء التسميات المؤنثة (أو الجمع لغير العاقل) تُضاف هنا فقط.
 */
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

/*
 * بناء رسائل الخطأ لكل حقل من قواعده.
 * النتيجة: الفرونت لا يكتب أي رسالة، بل يقرأ `rule.messages[kind]` جاهزة.
 * يمكن لأي قاعدة أن تحدد `messages` خاصة بها، وتتغلّب على المولَّدة.
 */
const buildMessages = (rule) => {
  if (!rule || typeof rule !== "object" || !rule.label) return {};

  const { label } = rule;
  const feminine = isFeminine(label);
  const be = feminine ? "يجب أن تكون" : "يجب أن يكون";
  const invalid = feminine ? "غير صالحة" : "غير صالح";
  const tooShort = feminine ? "قصيرة" : "قصير";
  const tooLong = feminine ? "طويلة" : "طويل";
  const include = feminine ? "تتضمن" : "يتضمن";

  // رسالة «مطلوب» متاحة لكل حقل (حتى لو لم يكن إلزاميًا دائمًا) حتى يبنيها
  // الفرونت من الباك بدل كتابتها يدويًا.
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

/* يضيف `messages` لكل قاعدة (مولّدة من القواعد نفسها) مع احترام الرسائل المحددة يدويًا. */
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

/* ───────────────────────── فهرس الحقول (مسار → قاعدة) ───────────────────────── */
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

/**
 * يرجّع قاعدة الحقل من مساره (مثل `internationalResearchEvaluation.0.journalTitle`).
 * إن لم يوجد المسار يحاول بآخر جزء فيه (مثل `journalTitle`).
 */
const fieldRule = (path) => {
  const normalized = normalizeRulePath(path);
  if (!normalized) return undefined;
  if (FIELD_INDEX.has(normalized)) return FIELD_INDEX.get(normalized);
  return FIELD_INDEX.get(lastSegment(path));
};

/** تسمية الحقل من مصدر القواعد (غير مكتوبة يدويًا في أي مكان آخر). */
const fieldLabel = (path) => {
  const rule = fieldRule(path);
  if (rule?.label) return rule.label;
  const leaf = lastSegment(path);
  return LABELS[leaf] || leaf;
};

/** تلميح الحقل من مصدر القواعد، وفيه ما الصحيح + مثال. */
const fieldHint = (path) => {
  const rule = fieldRule(path);
  if (rule?.hint) return rule.hint;
  return HINTS[lastSegment(path)] || "";
};

/*
 * استرجاع التلميح من نص الرسالة نفسها.
 * رسائل الباك مبنية على الصيغة «{التسمية} {السبب}»، فنبحث عن أطول تسمية
 * معروفة تبدأ بها الرسالة ونجلب تلميحها. هذا يعطي تلميحًا دقيقًا حتى لو
 * لم يكن لمسار الحقل قاعدة مسجّلة.
 */
const hintForMessage = (message) => {
  const text = String(message ?? "").trim();
  if (!text) return "";

  let bestLabel = "";
  for (const label of Object.keys(HINT_BY_LABEL)) {
    if (text.startsWith(label) && label.length > bestLabel.length) bestLabel = label;
  }
  return bestLabel ? HINT_BY_LABEL[bestLabel] : "";
};

/**
 * تلميح الخطأ بالترتيب: مسار الحقل ← آخر جزء في المسار ← التسمية داخل الرسالة.
 * يرجّع نصًا فارغًا إن لم يوجد تلميح مخصص (والـmiddleware يرجع للتلميح العام).
 */
const hintForField = (path, message) => fieldHint(path) || hintForMessage(message) || "";

/*
 * الأخطاء العامة (403 / 404 / 500 / شبكة / تسجيل دخول).
 * كل خطأ عام يُرسل بالشكل { code, field, message, hint }، والفرونت يعرض
 * الرسالة والتلميح كما هما من هذا المصدر (بلا نسخة يدوية في الواجهة).
 */
const GLOBAL_ERRORS = {
  UNAUTHENTICATED: {
    message: "يجب تسجيل الدخول أولًا",
    hint: "سجّل الدخول بحسابك الجامعي ثم أعد المحاولة.",
  },
  SESSION_EXPIRED: {
    message: "انتهت صلاحية الجلسة",
    hint: "سجّل الدخول مجددًا ثم عد إلى الصفحة التي كنت فيها.",
  },
  TOKEN_INVALID: {
    message: "رمز الدخول غير صالح",
    hint: "امسح بيانات الجلسة من المتصفح ثم سجّل الدخول مجددًا.",
  },
  FORBIDDEN: {
    message: "غير مسموح لك بالوصول إلى هذا المورد",
    hint: "إن كنت ترى أن لديك الصلاحية، فتواصل مع رئيس اللجنة أو مسؤول النظام.",
  },
  NOT_FOUND: {
    message: "المسار غير موجود",
    hint: "تأكد من صحة الرابط، أو عد إلى الصفحة الرئيسية.",
  },
  RESOURCE_NOT_FOUND: {
    message: "العنصر المطلوب غير موجود",
    hint: "ربما حُذف أو تغيّر. حدّث الصفحة وحاول مجددًا.",
  },
  INTERNAL_ERROR: {
    message: "حدث خطأ في الخادم",
    hint: "المشكلة من جهة الخادم وليست من بياناتك. حاول مجددًا بعد قليل، وإن استمرت فأبلغ مسؤول النظام.",
  },
  RATE_LIMITED: {
    message: "عدد الطلبات كبير جدًا",
    hint: "انتظر قليلًا ثم حاول مجددًا.",
  },
  FILE_TOO_LARGE: {
    message: `حجم الملف أكبر من المسموح (${MAX_FILE_MB} ميجابايت كحد أقصى)`,
    hint: `قلّل حجم الملف أو اضغطه ليصبح أقل من ${MAX_FILE_MB} ميجابايت.`,
  },
  NETWORK_ERROR: {
    message: "تعذّر الاتصال بالخادم",
    hint: "تأكد من اتصالك بالإنترنت وحاول مجددًا، وإن استمرت المشكلة فتواصل مع الدعم الفني.",
  },
  TIMEOUT: {
    message: "استغرق الطلب وقتًا طويلًا",
    hint: "قد يكون الطلب كبيرًا أو الشبكة بطيئة. قلّل حجم الطلب وحاول مجددًا.",
  },
  CONFLICT: {
    message: "يوجد تعارض مع بيانات موجودة",
    hint: "راجع القيم المُدخلة وعدّلها ثم حاول مجددًا.",
  },
  DUPLICATE: {
    message: "هذه البيانات مسجّلة من قبل",
    hint: "استخدم بيانات أخرى أو عدّل السجل الموجود.",
  },
  INVALID_DATA: {
    message: "البيانات المُدخلة غير صحيحة",
    hint: "راجع الحقول المطلوبة في النموذج وحاول مجددًا.",
  },
};

/*
 * أوضاع التحقق:
 *  - draft : حفظ كمسودة — تُقبل بيانات ناقصة، لكن تُرفض القيم ذات الصيغة الخاطئة.
 *  - submit: تقديم الطلب — كل القواعد الكاملة (حقول مطلوبة + صيغ + حدود + ملفات).
 * الباك والفرونت يستخدمان الوضعين نفسيهما.
 */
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
  FORMS,
  normalizeRulePath,
  fieldRule,
  fieldLabel,
  fieldHint,
  hintForMessage,
  hintForField,
  getFormRules,
};