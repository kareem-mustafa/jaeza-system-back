"use strict";

// استمارة تقييم الجوائز (Appreciation | Encouraging | Superiority) -> PDF
// الاستدعاء: generateEvaluationReportPDF(req, res, prizeKey)

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const puppeteer = require("puppeteer");
const mongoose = require("mongoose");
const { GLOBAL_ERRORS } = require("../config/formRules");

const Report = require("../models/global/Report");
const { applicantPopulate, judgePopulate, academicTitle, withApplicantFirst } = require("../utils/academicRefs");
const { safeUnlink } = require("../utils/files");
const { STATUS } = require("../utils/applicationStatus");
const { calculatePublicationTierScore, calculateResearchRoleScore } = require("../utils/superiority/human/humanCScoring");

const PROJECT_ROOT = path.join(__dirname, "../");
const EMPTY = "—";

// ───────── الإعدادات ─────────

const PRIZES = {
  "جائزة الجامعة التقديرية": { key: "Appreciation", short: "التقديرية" },
  "جائزة الجامعة التشجيعية": { key: "Encouraging", short: "التشجيعية" },
  "جائزة الجامعة للتفوق": { key: "Superiority", short: "للتفوق" },
};

const SECTORS = ["General", "Human"];

// مثال: Appreciation_General -> generated-files/appreciation/general
const layoutKey = (prizeKey, sector) => `${prizeKey}_${sector}`;
const OUTPUT_DIRS = Object.fromEntries(
  Object.values(PRIZES).flatMap(({ key }) =>
    SECTORS.map((sector) => [
      layoutKey(key, sector),
      `generated-files/${key.toLowerCase()}/${sector.toLowerCase()}`,
    ]),
  ),
);

const JUDGE_SIGNATURE_TITLE = "توقيع المحكّم";
const HEAD_SIGNATURE_TITLE = "توقيع رئيس اللجنة";
const CATEGORY_BY_SECTOR = {
  General: "العلوم والبحث العلمى التطبيقى",
  Human: "العلوم الإنسانية والتربوية والتجارية",
};

const REPLACED_STATUS = "مستبدل";
const SUPERVISOR_ROLES = ["supervisor", "admin"];

const modelName = (prizeKey, kind, sector) => `${prizeKey}${kind}${sector}Sector`;
const tryModel = (name) => mongoose.models[name] || null;

// ───────── تخطيط الاستمارة ─────────

// المفتاح = آخر جزء من مسار الدرجة
const LABELS = {
  hindexScore: "عدد H-index",
  citationsScore: "معدل عدد الاستشهادات Citations",
  researchRoleScore: "دور الباحث (باحث أول / باحث مراسل)",
  quartileScore: "تصنيف المجلة (Quartile)",
  publicationTierScore: "مستوى النشر الدولي",
  awardsGrantsPatents: "الجوائز والمنح وبراءات الاختراع",
  scientificBodyMembership: "عضوية الهيئات العلمية",
  conferenceParticipation: "المشاركة في المؤتمرات والمعارض",
  thesisSupervision: "الإشراف على الرسائل العلمية",
  publishedWorks: "المؤلفات العلمية المنشورة",
  reviewActivities: "التحكيم العلمي",
  fundedResearch: "البحوث الممولة",
  academicActivities: "الأنشطة الأكاديمية (إشراف / مؤلفات / تحكيم)",
  communityActivities: "الأنشطة المجتمعية",
  communityActivitySub: "الأنشطة المجتمعية",
  communityActivitiesSub: "الأنشطة المجتمعية",
  administrativePositions: "المناصب الإدارية",
  combinedGroupScore: "المجموعة المجمعة (المؤلفات + التحكيم + الترجمة + المشروعات)",
  publicationsScore: "المؤلفات العلمية",
  reviewActivitiesScore: "أنشطة التحكيم",
  translationWorksScore: "تحقيق وترجمة كتب",
  fundedResearchScore: "المشروعات البحثية الممولة",
  fundedResearchProjects: "المشروعات البحثية الممولة",
  studyPrograms: "إعداد وتنفيذ البرامج الدراسية",
  nationalProjects: "المشاريع القومية",
  caravansConsultations: "القوافل / الاستشارات / الخدمات",
  communityPrograms: "برامج ذات مردود مجتمعي",
  charitableAssociations: "الجمعيات الخيرية / المنظمات المدنية",
  publicServiceWorks: "أعمال الخدمة العامة",
  qualityActivities: "أعمال الجودة",
  universityActivities: "الأنشطة الجامعية",
  studentCommunityActivities: "الأنشطة الطلابية والمجتمعية",
  publishedWorks_reviewActivities_fundedResearch_bookTranslation:
    "المؤلفات والتحكيم والبحوث الممولة وترجمة الكتب",
  publishedWorks_reviewActivities_thesisSupervision: "المؤلفات والتحكيم والإشراف على الرسائل",
};

const sci = (...keys) => keys.map((k) => `scientificActivity.${k}`);
const ACTIVITY_8 = [
  "awardsGrantsPatents", "scientificBodyMembership", "conferenceParticipation",
  "thesisSupervision", "publishedWorks", "reviewActivities", "fundedResearch",
  "communityActivities",
];

const ACTIVITY_HUMAN = [
  "awardsGrantsPatents", "scientificBodyMembership", "conferenceParticipation",
  "thesisSupervision", "combinedGroupScore", "fundedResearchProjects",
  "studyPrograms", "nationalProjects", "caravansConsultations",
  "communityPrograms", "charitableAssociations", "publicServiceWorks",
  "qualityActivities", "universityActivities", "studentCommunityActivities",
  "administrativePositions",
];

const SCIP = {
  title: "النشر العلمي الدولي (Scopus)",
  total: "scipScore.total",
  rows: ["scipScore.hindexScore", "scipScore.citationsScore"],
};
const COUNCIL = { title: "الأبحاث المعتمدة من المجلس", total: "councilApprovedResearchScore", rows: [] };
const intl = (lastRow) => ({
  title: "التقييم العلمي للبحوث الدولية",
  total: "internationalResearchEvaluationScore.total",
  rows: [
    "internationalResearchEvaluationScore.researchRoleScore",
    `internationalResearchEvaluationScore.${lastRow}`,
  ],
});
const activity = (rows) => ({ title: "النشاط العلمي", total: "scientificActivity.total", rows });
const activityHuman = (rows) => ({ title: "النشاط العلمي", total: "scientificActivityTotal", rows });

const HUMAN_LIMITS_V2 = require("../utils/superiority/human/evaluationLimits").HUMAN_LIMITS_V2;

const HUMAN_BLOCKS = [
  { key: "block1", label: "الجوائز والمنح وبراءات الاختراع", max: HUMAN_LIMITS_V2.awardsGrantsPatents.total || HUMAN_LIMITS_V2.awardsGrantsPatents, parts: ["awardsGrantsPatents"] },
  { key: "block2", label: "الانضمام لهيئات النشر الدولية او عضوية الجمعيات العلمية الدولية المتخصصة", max: HUMAN_LIMITS_V2.scientificBodyMembership.total || HUMAN_LIMITS_V2.scientificBodyMembership, parts: ["scientificBodyMembership"] },
  { key: "block3", label: "المشاركة في المؤتمرات الدولية او ورش العمل والمشاركة في المعارض الفنية", max: HUMAN_LIMITS_V2.conferenceParticipation.total || HUMAN_LIMITS_V2.conferenceParticipation, parts: ["conferenceParticipation"] },
  { key: "block4", label: "الإشراف على الرسائل العلمية", max: HUMAN_LIMITS_V2.thesisSupervision.total || HUMAN_LIMITS_V2.thesisSupervision, parts: ["thesisSupervision"] },
  { key: "block5", label: "مؤلفات علمية منشورة في دور نشر دولية، والتحكيم الخارجي للرسائل والكتب، والمشاركة في المشروعات البحثية الممولة، وتحقيق وترجمة الكتب", max: HUMAN_LIMITS_V2.combinedGroupScore.total || HUMAN_LIMITS_V2.combinedGroupScore, parts: ["combinedGroupScore"] },
  { key: "block6", label: "المشاركة في إعداد وتنفيذ البرامج الدراسية والمشروعات القومية، والقوافل والاستشارات والخدمات المجتمعية والثقافية، وأنشطة الجودة والمناصب الإدارية", max: HUMAN_LIMITS_V2.block6.total || HUMAN_LIMITS_V2.block6,
    parts: ["studyPrograms", "nationalProjects", "caravansConsultations", "communityPrograms", "charitableAssociations", "publicServiceWorks", "qualityActivities", "studentCommunityActivities", "administrativePositions"] },
];
const BLOCK6_UNSCORED_NOTES = [
  "عضوية لجان علمية بالجامعة او خارجها: — (من غير درجة)",
  "المشاركة في الانشطة الجامعية المختلفة: — (من غير درجة)",
];

const LAYOUTS = {
  Appreciation_General: [
    SCIP,
    activity(sci("awardsGrantsPatents", "scientificBodyMembership", "conferenceParticipation",
      "thesisSupervision", "publishedWorks", "reviewActivities", "fundedResearch")),
    {
      title: "النشاط المجتمعي والمناصب الإدارية",
      total: "communityActivity.total",
      rows: ["communityActivity.communityActivitySub", "communityActivity.administrativePositions"],
    },
  ],
  Appreciation_Human: [
    COUNCIL,
    activity(sci("awardsGrantsPatents", "scientificBodyMembership", "conferenceParticipation",
      "thesisSupervision", "publishedWorks_reviewActivities_fundedResearch_bookTranslation")),
    {
      title: "النشاط المجتمعي والمناصب الإدارية",
      total: "communityActivities.total",
      rows: ["communityActivities.communityActivitiesSub", "communityActivities.administrativePositions"],
    },
  ],
  Encouraging_General: [
    SCIP,
    intl("quartileScore"),
    activity(sci("awardsGrantsPatents", "scientificBodyMembership", "conferenceParticipation",
      "academicActivities", "fundedResearch", "communityActivities")),
  ],
  Encouraging_Human: [
    COUNCIL,
    intl("publicationTierScore"),
    activity(sci("awardsGrantsPatents", "scientificBodyMembership", "conferenceParticipation",
      "publishedWorks_reviewActivities_thesisSupervision", "fundedResearch", "communityActivities")),
  ],
  Superiority_General: [SCIP, intl("quartileScore"), activity(sci(...ACTIVITY_8))],
  Superiority_Human: [COUNCIL, intl("publicationTierScore"), activityHuman(sci(...ACTIVITY_HUMAN))],
};

const ARABIC_LETTERS = ["أ", "ب", "ج", "د", "هـ", "و"];

// ───────── عمود "ملاحظات" ─────────

const getPath = (obj, dotted) => dotted.split(".").reduce((value, key) => value?.[key], obj);
const countAt = (obj, dotted) => getPath(obj, dotted)?.count || 0;
// قد يكون النشاط مباشرة على scientificActivity أو داخل academicActivities
const activityOf = (a, name) => a?.[name] ?? a?.academicActivities?.[name];
const activityCount = (a, name, sub) => activityOf(a, name)?.[sub]?.count || 0;

// "label: n، label: n" للقيم الأكبر من صفر فقط
const joinPairs = (pairs) =>
  pairs.filter(([, v]) => v > 0).map(([label, v]) => `${label}: ${v}`).join("، ");

const scopeLine = (label, pairs) => {
  const joined = joinPairs(pairs);
  return joined ? `${label} — ${joined}` : "";
};

// لا يُترك عمود الملاحظات فارغًا أبدًا
const orDash = (lines) => {
  const clean = lines.filter(Boolean);
  return clean.length ? clean : [EMPTY];
};

const TIER_LABEL = {
  isFromOneToThree: "من 1 إلى 3",
  isFromFourToSeven: "من 4 إلى 7",
  isGlobalOrInternational: "عالمي / دولي",
  isScopusDrafted: "Scopus",
  isWosDrafted: "Web of Science",
};
const SCOPE_LABEL = { international: "دولي", local: "محلي", chapter: "فصل في كتاب", review: "مراجعة" };
const isFirstOrCorresponding = (research) =>
  ["باحث اول", "باحث مراسل"].includes(research?.journalRole);

const intlResearch = (app) => {
  const value = app.internationalResearchEvaluation;
  return Array.isArray(value) ? value : value?.journals || [];
};

const researchLine = (research, extra) =>
  `${research.researchTitle || EMPTY} — ${research.journalTitle || EMPTY}${extra ? ` (${extra})` : ""}`;

const quartiles = (journal) => {
  const out = [];
  if (journal.wosClassification?.active && journal.wosClassification.wosQuartile) {
    out.push(`WOS: ${journal.wosClassification.wosQuartile.toUpperCase()}`);
  }
  if (journal.scopusClassification?.active && journal.scopusClassification.scopusQuartile) {
    out.push(`Scopus: ${journal.scopusClassification.scopusQuartile.toUpperCase()}`);
  }
  return out.join(" | ");
};

const publishedLines = (a) => {
  const counts = {};
  (activityOf(a, "publishedWorks") || []).forEach((work) => {
    counts[work.scope] = (counts[work.scope] || 0) + 1;
  });
  const joined = joinPairs(Object.entries(SCOPE_LABEL).map(([key, label]) => [label, counts[key] || 0]));
  return joined ? [`مؤلفات — ${joined}`] : [];
};

const reviewLines = (a) => {
  const joined = joinPairs([
    ["مجلات", activityCount(a, "reviewActivities", "isInternational")],
    ["رسائل", activityCount(a, "reviewActivities", "isThesis")],
    ["كتب", activityCount(a, "reviewActivities", "isBook")],
  ]);
  return joined ? [`تحكيم — ${joined}`] : [];
};

const fundedLines = (a) => {
  const joined = joinPairs([
    ["باحث رئيسي", countAt(a, "fundedResearch.isMain")],
    ["مشارك", countAt(a, "fundedResearch.isParticipant")],
    ["مركز/معمل", countAt(a, "fundedResearch.isCenterOrLab")],
    ["جامعة", countAt(a, "fundedResearch.isUni")],
  ]);
  return joined ? [`بحوث ممولة — ${joined}`] : [];
};

const thesisLines = (a) => {
  const count = activityCount(a, "thesisSupervision", "isSupervised");
  return count ? [`إشراف على ${count} رسالة`] : [];
};

const communityEntries = (app, a) =>
  a?.communityActivities?.length ? a.communityActivities : app.communityActivity || [];

// single = يعرض العناوين كلها كما هي (بدون استبعاد المناصب الإدارية أو عدّاد التكرار)
const communityLines = (app, a, { single = false } = {}) =>
  communityEntries(app, a)
    .map((entry) => {
      const allTitles = Array.isArray(entry?.title) ? entry.title : [];
      const titles = single ? allTitles : allTitles.filter((t) => t !== "مناصب إدارية");
      if (!titles.length) return "";
      if (single) return titles.join("، ");
      const count = Number(entry.count) || 1;
      return titles.join("، ") + (count > 1 ? ` (×${count})` : "");
    })
    .filter(Boolean);

const adminTitles = (app, a) => [
  ...(app.administrativePosition?.title || []),
  ...(a?.administrativePositions || []).flatMap((entry) => entry?.title || []),
];

const communityNotes = ({ app, a, single }) => orDash(communityLines(app, a, { single }));

// خريطة تفصيل درجات الأبحاث (عند إرسالها من المحكّم)
const researchScoresMap = (evaluation) =>
  new Map(
    (evaluation?.researchScores || []).map((item) => [
      String(item?.researchId),
      item,
    ]),
  );

const NOTES = {
  hindexScore: ({ app }) => [`H-index = ${app.internationalPublishing?.hIndex ?? 0}`],
  citationsScore: ({ app }) => [`عدد الاستشهادات = ${app.internationalPublishing?.citations ?? 0}`],
  councilApprovedResearchScore: ({ app }) =>
    orDash((app.councilApprovedResearch || []).map((r) => researchLine(r, TIER_LABEL[r.tier]))),
  researchRoleScore: ({ app, evaluation }) => {
    const scores = researchScoresMap(evaluation);
    if (scores.size) {
      return orDash(
        intlResearch(app).map((research) => {
          const score = scores.get(String(research?._id));
          return `${researchLine(research)} — ${score?.researcherRoleScore ?? 0} درجة`;
        }),
      );
    }
    const list = intlResearch(app);
    return [`باحث أول / مراسل في ${list.filter(isFirstOrCorresponding).length} من ${list.length} بحث`];
  },
  quartileScore: ({ app, evaluation }) => {
    const scores = researchScoresMap(evaluation);
    return orDash(
      intlResearch(app).map((research) => {
        const score = scores.get(String(research?._id));
        const extra = [
          quartiles(research),
          score ? `الدرجة: ${score.quartileScore}` : "",
        ]
          .filter(Boolean)
          .join(" | ");
        return researchLine(research, extra);
      }),
    );
  },
  publicationTierScore: ({ app }) =>
    orDash(intlResearch(app).map((r) => researchLine(r, TIER_LABEL[r.tier]))),
  awardsGrantsPatents: ({ a }) =>
    orDash([
      scopeLine("عالمي", [
        ["جوائز", countAt(a, "awardsGrantsPatents.isGlobal.award")],
        ["منح", countAt(a, "awardsGrantsPatents.isGlobal.grants")],
        ["براءات", countAt(a, "awardsGrantsPatents.isGlobal.patents")],
      ]),
      scopeLine("إقليمي", [
        ["جوائز", countAt(a, "awardsGrantsPatents.isRegional.award")],
        ["منح", countAt(a, "awardsGrantsPatents.isRegional.grants")],
      ]),
      scopeLine("محلي", [["جوائز", countAt(a, "awardsGrantsPatents.isLocal.award")]]),
    ]),
  scientificBodyMembership: ({ a }) =>
    orDash([
      joinPairs([
        ["دولية", countAt(a, "scientificBodyMembership.isInternational")],
        ["متخصصة", countAt(a, "scientificBodyMembership.isSpecial")],
        ["محلية", countAt(a, "scientificBodyMembership.isLocal")],
      ]),
    ]),
  conferenceParticipation: ({ a }) =>
    orDash([
      joinPairs([
        ["مؤتمر دولي", countAt(a, "conferenceParticipation.isInternationalConference")],
        ["مؤتمر محلي", countAt(a, "conferenceParticipation.isLocalConference")],
        ["مشاركة/إدارة جلسات", countAt(a, "conferenceParticipation.isParticipatingConference")],
        ["معرض فني دولي", countAt(a, "conferenceParticipation.isInternationalArtsExhibition")],
        ["معرض فني محلي", countAt(a, "conferenceParticipation.isLocalArtsExhibition")],
      ]),
    ]),
  thesisSupervision: ({ a }) => orDash(thesisLines(a)),
  publishedWorks: ({ a }) => orDash(publishedLines(a)),
  reviewActivities: ({ a }) => orDash(reviewLines(a)),
  fundedResearch: ({ a }) => orDash(fundedLines(a)),
  academicActivities: ({ a }) => orDash([...thesisLines(a), ...publishedLines(a), ...reviewLines(a)]),
  publishedWorks_reviewActivities_fundedResearch_bookTranslation: ({ a }) => {
    const translations = a?.academicActivities?.bookTranslation?.count || 0;
    return orDash([
      ...publishedLines(a),
      ...reviewLines(a),
      ...fundedLines(a),
      translations ? `ترجمة كتب: ${translations}` : "",
    ]);
  },
  publishedWorks_reviewActivities_thesisSupervision: ({ a }) =>
    orDash([...publishedLines(a), ...reviewLines(a), ...thesisLines(a)]),
  communityActivities: communityNotes,
  communityActivitySub: communityNotes,
  communityActivitiesSub: communityNotes,
  administrativePositions: ({ app, a }) => orDash(adminTitles(app, a)),
  combinedGroupScore: ({ a }) =>
    orDash([
      ...publishedLines(a),
      ...reviewLines(a),
      ...fundedLines(a),
      (a?.academicActivities?.bookTranslation?.count || 0)
        ? `ترجمة كتب: ${a.academicActivities.bookTranslation.count}`
        : "",
    ]),
};

const summarizeCouncilResearch = (entries) => {
  const list = Array.isArray(entries) ? entries : [];
  if (!list.length) return [];

  const n = list.length;
  const indexed = list.filter((entry) => entry && (entry.tier === "isScopusDrafted" || entry.tier === "isWosDrafted")).length;
  const fromOneToThree = list.filter((entry) => entry && entry.tier === "isFromOneToThree").length;
  const fromFourToSeven = list.filter((entry) => entry && entry.tier === "isFromFourToSeven").length;
  const specialized = list.filter((entry) => entry && entry.tier === "isGlobalOrInternational").length;

  const parts = [];
  if (indexed > 0) parts.push(`دولية مفهرسة: ${indexed}`);
  if (fromOneToThree > 0) parts.push(`مجلس أعلى 1-3: ${fromOneToThree}`);
  if (fromFourToSeven > 0) parts.push(`مجلس أعلى 4-7: ${fromFourToSeven}`);
  if (specialized > 0) parts.push(`إقليمية/دولية متخصصة: ${specialized}`);

  return parts.length
    ? [`عدد الأبحاث: ${n} — ${parts.join("، ")}`]
    : [`عدد الأبحاث: ${n}`];
};

const summarizeIntlResearch = (app) => {
  const list = intlResearch(app);
  const total = list.length;
  const recent = list.filter((entry) =>
    calculatePublicationTierScore([entry]) > 0 || calculateResearchRoleScore([entry]) > 0
  );
  const n = recent.length;

  const indexed = recent.filter((entry) => entry && (entry.tier === "isScopusDrafted" || entry.tier === "isWosDrafted")).length;
  const fromOneToThree = recent.filter((entry) => entry && entry.tier === "isFromOneToThree").length;
  const fromFourToSeven = recent.filter((entry) => entry && entry.tier === "isFromFourToSeven").length;

  const parts = [];
  if (indexed > 0) parts.push(`دولية مفهرسة: ${indexed}`);
  if (fromOneToThree > 0) parts.push(`مجلس 1-3: ${fromOneToThree}`);
  if (fromFourToSeven > 0) parts.push(`مجلس 4-7: ${fromFourToSeven}`);

  const lines = [];
  if (n > 0) {
    lines.push(parts.length ? `عدد الأبحاث: ${n} — ${parts.join("، ")}` : `عدد الأبحاث: ${n}`);
  }
  const oldCount = total - n;
  if (oldCount > 0) {
    lines.push(`مستبعد لقدمه (أكثر من 5 سنين): ${oldCount}`);
  }
  return lines.length ? lines : [];
};

const summarizeBlock6 = (app, a) => {
  const countsByTitle = new Map();
  for (const entry of communityEntries(app, a)) {
    const titles = Array.isArray(entry?.title) ? entry.title : [entry?.title].filter(Boolean);
    const count = Number(entry?.count);
    const safeCount = Number.isFinite(count) && count > 0 ? count : 1;
    for (const title of titles) {
      if (title) countsByTitle.set(title, (countsByTitle.get(title) || 0) + safeCount);
    }
  }

  const typeLabels = [
    ["المشاركة في إعداد وتنفيذ البرامج الدراسية", "برامج دراسية"],
    ["المشاريع القومية", "مشاريع قومية"],
    ["القوافل", "قوافل"],
    ["استشارات وخدمات مجتمعية", "استشارات"],
    ["برامج ذات مردود مجتمعي", "برامج ذات مردود مجتمعي"],
    ["الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني", "جمعيات خيرية"],
    ["مشاركة في أعمال إنسانية", "أعمال إنسانية"],
    ["مشاركة في أعمال إنشائية", "أعمال إنسانية"],
    ["أعمال الجودة", "جودة"],
    ["المشاركة في أعمال الجودة", "جودة"],
    ["مدير وحدة الجودة بالكلية", "جودة"],
    ["رئيس معيار", "جودة"],
    ["عضو بأحد المعايير", "جودة"],
    ["أنشطة طلابية ومجتمعية", "أنشطة طلابية"],
  ];

  const typeCounts = new Map();
  for (const [title, label] of typeLabels) {
    const count = countsByTitle.get(title);
    if (count > 0) {
      typeCounts.set(label, (typeCounts.get(label) || 0) + count);
    }
  }

  const lines = [];
  const summaryParts = [...typeCounts.entries()].map(([label, count]) => `${label}: ${count}`);
  if (summaryParts.length) {
    lines.push(summaryParts.join("، "));
  }

  const adminCounts = new Map();
  for (const title of adminTitles(app, a).filter(Boolean)) {
    adminCounts.set(title, (adminCounts.get(title) || 0) + 1);
  }
  if (adminCounts.size) {
    const adminParts = [...adminCounts.entries()].map(([title, count]) =>
      count > 1 ? `${title} (×${count})` : title
    );
    lines.push(`مناصب: ${adminParts.join("، ")}`);
  }

  const unscored = [];
  if (countsByTitle.has("الأنشطة الجامعية")) {
    unscored.push("الأنشطة الجامعية (بدون درجة)");
  }
  if (countsByTitle.has("عضوية لجان علمية بالجامعة أو خارجها")) {
    unscored.push("عضوية لجان علمية بالجامعة أو خارجها (بدون درجة)");
  }
  lines.push(...unscored);

  return lines.length ? lines : [EMPTY];
};
const notesFor = (dottedPath, app, single = false, evaluation) => {
  const buildNotes = NOTES[dottedPath.split(".").pop()];
  return buildNotes
    ? buildNotes({ app, a: app.scientificActivity || {}, single, evaluation })
    : [];
};

// ───────── Helpers عامة ─────────

const httpError = (status, code) =>
  Object.assign(new Error(GLOBAL_ERRORS[code]?.message || code), { status, code });

const round2 = (n) => Math.round(n * 100) / 100;
const sid = (value) => String(value?._id ?? value?.id ?? value ?? "");
const personName = (person) => person?.fullName || person?.name || "";

const fileExists = (filePath) =>
  fs.promises.access(filePath).then(
    () => true,
    () => false,
  );

// ───────── الـ HTML (اللوجو والخط مضمّنين base64، بدون شبكة) ─────────

// ينفّذ escape للنص، وتظهر القيمة الفاضية "—"
const escapeHtml = (value) => {
  if (value === null || value === undefined || value === "") return EMPTY;
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
};

const formatNumber = (value) =>
  value === null || value === undefined || Number.isNaN(value)
    ? EMPTY
    : Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 });

const ARABIC_MONTHS = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];
const formatArabicDate = (raw) => {
  const date = new Date(raw);
  return Number.isNaN(date.getTime())
    ? EMPTY
    : `${date.getDate()} ${ARABIC_MONTHS[date.getMonth()]} ${date.getFullYear()}`;
};

// يُقرأ اللوجو مرة واحدة عند تحميل الملف؛ وإذا لم يوجد تُعاد سلسلة فارغة ""
const loadLogoDataUri = () => {
  try {
    const logoPath = process.env.REPORT_LOGO_PATH || path.join(__dirname, "assets/logo.png");
    return `data:image/png;base64,${fs.readFileSync(logoPath).toString("base64")}`;
  } catch {
    return "";
  }
};
const LOGO_DATA_URI = loadLogoDataUri();

// ───────── خط Cairo ─────────
// يُحمّل من Google مرة واحدة ويُخزّن في الذاكرة مضمّنًا كـbase64، فكل PDF بعد ذلك
// يستخدمه بدون انتظار شبكة. إذا فشل التحميل نحاول مرة أخرى بعد دقيقة.

const FONT_CSS_URL = "https://fonts.googleapis.com/css2?family=Cairo:wght@200..1000&display=swap";
const FONT_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const FONT_FETCH_TIMEOUT_MS = 8000;
const FONT_RETRY_MS = 60000;
const FONT_URL_PATTERN = /url\((https:[^)]+)\)/g;

let fontCssPromise = null;
let fontFailedAt = 0;

const fetchFontCss = async () => {
  const options = { headers: { "User-Agent": FONT_UA }, signal: AbortSignal.timeout(FONT_FETCH_TIMEOUT_MS) };
  const fetchOk = async (url) => {
    const response = await fetch(url, options);
    if (!response.ok) throw new Error(`HTTP ${response.status} من ${new URL(url).host}`);
    return response;
  };

  const css = await (await fetchOk(FONT_CSS_URL)).text();
  const urls = [...new Set([...css.matchAll(FONT_URL_PATTERN)].map((m) => m[1]))];
  if (!urls.length) throw new Error("لا توجد ملفات خط في رد Google Fonts");

  const dataUris = new Map(
    await Promise.all(
      urls.map(async (url) => {
        const buffer = Buffer.from(await (await fetchOk(url)).arrayBuffer());
        return [url, `data:font/woff2;base64,${buffer.toString("base64")}`];
      }),
    ),
  );
  return css.replace(FONT_URL_PATTERN, (_, url) => `url(${dataUris.get(url)})`);
};

// لا يرفع خطأ أبدًا: إذا فشل يُعاد بإرجاع "" ويعود الـHTML إلى الـlink العادي
const loadFontCss = async () => {
  if (!fontCssPromise && Date.now() - fontFailedAt > FONT_RETRY_MS) {
    fontCssPromise = fetchFontCss().catch((err) => {
      console.warn(`⚠️ فشل تحميل خط Cairo: ${err.message}`);
      fontCssPromise = null;
      fontFailedAt = Date.now();
      return "";
    });
  }
  return fontCssPromise ?? "";
};

loadFontCss(); // تسخين مبكر

// احتياطي في حال فشل تحميل الخط (أبطأ لأن الصفحة تنتظر الشبكة)
const REMOTE_FONT_LINKS = `
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700&display=swap" rel="stylesheet" />`;

// يضيف "د/" قبل الاسم إذا لم يكن له لقب
const docName = (rawName) => {
  const name = (rawName || "").trim();
  if (!name) return "";
  return /^(أ\.?\s?)?د[\s./]/.test(name) ? name : `د/ ${name}`;
};

const REPORT_STYLES = `
  * { margin: 0; padding: 0; box-sizing: border-box; }
  @page { size: A4 portrait; margin: 28px 34px 34px 34px; }
  body {
    font-family: 'Cairo', 'Tahoma', 'Arial', sans-serif; direction: rtl; color: #1a202c;
    background: #fff; font-size: 11.5px; line-height: 1.55;
    overflow-wrap: anywhere; word-break: break-word;
  }
  .report-header {
    display: flex; flex-direction: column; align-items: center; text-align: center;
    border-bottom: 2px solid #1e293b; padding-bottom: 0.8rem; margin-bottom: 1rem; gap: 0.3rem;
  }
  .header-logo-row { display: flex; align-items: center; justify-content: center; gap: 0.6rem; }
  .university-logo { width: 46px; height: 46px; }
  .university-logo img { width: 100%; height: 100%; object-fit: contain; }
  .university-logo.placeholder {
    border: 1px dashed #9ca3af; border-radius: 50%; display: flex; align-items: center;
    justify-content: center; font-size: 9px; color: #9ca3af;
  }
  .logo-text { display: flex; flex-direction: column; align-items: flex-start; text-align: right; }
  .university-name { font-size: 1.05rem; font-weight: 800; color: #1e293b; line-height: 1.3; }
  .department-name { margin-top: 0.1rem; font-size: 0.78rem; font-weight: 700; color: #475569; }
  .report-title { margin-top: 0.35rem; font-size: 1.2rem; font-weight: 800; color: #0f172a; line-height: 1.5; }
  .report-sub { margin-top: 0.1rem; font-size: 0.85rem; font-weight: 600; color: #374151; }
  .report-date { margin-top: 0.2rem; font-size: 0.8rem; font-weight: 600; color: #475569; }

  .info-table { margin-bottom: 12px; font-size: 12.5px; }
  .info-table td { padding: 9px 10px; vertical-align: middle; line-height: 1.7; }
  .info-table td.lbl {
    width: 17%; font-weight: 700; color: #1f2937; background: #f1f4f9;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .info-table td.val { width: 33%; font-weight: 700; }
  .info-table .ltr { direction: ltr; unicode-bidi: isolate; display: inline-block; }
  .caption { font-size: 10.5px; color: #6b7280; margin: -4px 0 8px; }

  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th, td { border: 1px solid #333; padding: 5px 7px; vertical-align: top; text-align: right; }
  thead th {
    background: #e5e9f0; text-align: center;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  col.c1 { width: 32%; } col.c2 { width: 12%; } col.c3 { width: 12%; } col.c4 { width: 44%; }
  tr { page-break-inside: avoid; break-inside: avoid; }
  td.score {
    text-align: center; white-space: nowrap; font-weight: 700;
    direction: ltr; unicode-bidi: isolate;
  }
  td.notes { font-size: 10.5px; color: #374151; }
  tr.section td, tr.total td { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  tr.section td { background: #f1f4f9; font-weight: 700; }
  tr.total td { background: #1f2937; color: #fff; font-weight: 700; font-size: 13px; }

  .last-block { page-break-inside: avoid; break-inside: avoid; }
  .total-table { margin-top: -1px; }
  .total-table tbody tr:first-child td { border-top: 0; }
  .sigs {
    display: flex; justify-content: space-around; gap: 20px; margin-top: 38px;
    page-break-inside: avoid; break-inside: avoid;
  }
  .sig { flex: 1 1 0; max-width: 30%; text-align: center; }
  .sig-title { font-weight: 800; font-size: 13px; }
  .sig-line { border-top: 1px solid #111; margin: 44px 12px 6px; }
  .sig-name { font-weight: 700; min-height: 18px; }
`;

const renderRow = (row) => `
  <tr class="${row.isSection ? "section" : ""}">
    <td>${escapeHtml(row.label)}</td>
    <td class="score">${formatNumber(row.max)}</td>
    <td class="score">${formatNumber(row.score)}</td>
    <td class="notes">${(row.notes || []).map(escapeHtml).join("<br>")}</td>
  </tr>`;

const COLGROUP = `<colgroup><col class="c1" /><col class="c2" /><col class="c3" /><col class="c4" /></colgroup>`;
const HEAD_ROW = `<tr><th>عناصر التحكيم</th><th>الدرجة النهائية</th><th>الدرجة</th><th>ملاحظات</th></tr>`;

const renderTotal = (total) => `<tr class="total">
          <td>الإجمالي</td>
          <td class="score">${formatNumber(total.max)}</td>
          <td class="score">${formatNumber(total.score)}</td>
          <td></td>
        </tr>`;

const renderSignature = ({ name, title }) => `
  <div class="sig">
    <div class="sig-title">${escapeHtml(title)}</div>
    <div class="sig-line"></div>
    <div class="sig-name">${name ? escapeHtml(docName(name)) : ""}</div>
  </div>`;

const buildReportHtml = (d) => `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
  <meta charset="UTF-8" />
  ${d.fontCss ? `<style>${d.fontCss}</style>` : REMOTE_FONT_LINKS}
  <style>${REPORT_STYLES}</style>
</head>
<body>
  <div class="report-header">
    <div class="header-logo-row">
      ${
        LOGO_DATA_URI
          ? `<div class="university-logo"><img src="${LOGO_DATA_URI}" alt="شعار جامعة قنا" /></div>`
          : `<div class="university-logo placeholder">الشعار</div>`
      }
      <div class="logo-text">
        <h3 class="university-name">جامعة قنا</h3>
        <h4 class="department-name">إدارة الدراسات العليا والبحوث</h4>
      </div>
    </div>
    <h2 class="report-title">${escapeHtml(d.reportTitle || `استمارة تقييم لنيل جائزة الجامعة ${d.prizeShort}`)}</h2>
    <h4 class="report-sub">في مجال العلوم: ${escapeHtml(d.categoryTitle)}</h4>
    <h4 class="report-sub">دورة الجائزة: ${escapeHtml(d.cycleName)}</h4>
    <h4 class="report-date">التاريخ: ${escapeHtml(d.today)}</h4>
  </div>

  <table class="info-table">
    <tbody>
      <tr>
        <td class="lbl">اسم المتقدم:</td>
        <td class="val">${escapeHtml(d.applicantName)}</td>
        <td class="lbl">رقم الطلب:</td>
        <td class="val"><span class="ltr">${escapeHtml(d.referenceCode)}</span></td>
      </tr>
      <tr>
        <td class="lbl">الكلية:</td>
        <td class="val">${escapeHtml(d.applicantCollege)}</td>
        <td class="lbl">القسم:</td>
        <td class="val">${escapeHtml(d.applicantDepartment)}</td>
      </tr>
      <tr>
        <td class="lbl">الرقم القومي:</td>
        <td class="val" colspan="3"><span class="ltr">${escapeHtml(d.applicantNID)}</span></td>
      </tr>
    </tbody>
  </table>
  ${d.isSupervisor ? `<div class="caption">الدرجات هي متوسط تقييم ${escapeHtml(d.judgesCount)} محكّم</div>` : ""}

  <table>
    ${COLGROUP}
    <thead>${HEAD_ROW}</thead>
    <tbody>${d.rows.slice(0, -2).map(renderRow).join("")}</tbody>
  </table>

  <!-- آخر صفين + الإجمالي + التوقيعات في كتلة واحدة حتى لا يبقى التوقيع وحده في صفحة -->
  <div class="last-block">
    <table class="total-table">
      ${COLGROUP}
      <tbody>
        ${d.rows.slice(-2).map(renderRow).join("")}
        ${renderTotal(d.total)}
      </tbody>
    </table>
    <div class="sigs">${d.signatures.map(renderSignature).join("")}</div>
  </div>
</body>
</html>`;

// ───────── الداتا ─────────

// متوسط كل القيم الرقمية (حتى المتداخلة) بين أكثر من تقييم
const deepAverage = (objects) => {
  const list = objects.filter(Boolean);
  if (!list.length) return undefined;

  const result = {};
  for (const key of new Set(list.flatMap((o) => Object.keys(o)))) {
    const values = list.map((o) => o[key]).filter((v) => v !== undefined && v !== null);
    if (!values.length) continue;

    if (values.every((v) => typeof v === "number")) {
      result[key] = round2(values.reduce((sum, v) => sum + v, 0) / values.length);
    } else if (values.every((v) => v && typeof v === "object" && !Array.isArray(v))) {
      result[key] = deepAverage(values);
    } else if (values.every((v) => Array.isArray(v))) {
      // متوسط العناصر المرتبطة بنفس المعرّف (مثل researchScores لكل بحث)
      const groups = new Map();
      for (const list of values) {
        for (const item of list) {
          if (!item || typeof item !== "object") continue;
          const id = String(item.researchId ?? item._id ?? "");
          if (!id) continue;
          if (!groups.has(id)) groups.set(id, []);
          groups.get(id).push(item);
        }
      }
      result[key] = [...groups.values()].map((items) => ({
        researchId: items[0].researchId ?? items[0]._id,
        ...deepAverage(items),
      }));
    }
  }
  return result;
};

const buildRows = ({ layout, evaluation, maxOf, app, single = false, noScoreItems = [] }) => {
  const scoreAt = (dottedPath) => {
    if (noScoreItems.includes(dottedPath)) return null;
    const value = evaluation ? getPath(evaluation, dottedPath) : null;
    return typeof value === "number" ? value : null;
  };

  return layout.flatMap((section, index) => [
    {
      isSection: true,
      label: `${ARABIC_LETTERS[index]}- ${section.title}`,
      score: scoreAt(section.total),
      max: maxOf(section.total),
      notes: notesFor(section.total, app, single, evaluation),
    },
    ...section.rows.map((rowPath) => ({
      label: LABELS[rowPath.split(".").pop()] || rowPath,
      score: scoreAt(rowPath),
      max: maxOf(rowPath),
      notes: notesFor(rowPath, app, single, evaluation),
    })),
  ]);
};

const buildHumanRows = ({ evaluation, app }) => {
  const sa = evaluation?.scientificActivity || {};
  const num = (v) => (typeof v === "number" ? v : 0);
  const numOrNull = (v) => (typeof v === "number" ? v : null);
  const a = app.scientificActivity || {};
  const intlEval = evaluation?.internationalResearchEvaluationScore;

  // أ: النشر العلمي = مجلس (20) + دولية (35)، مقصوص عند 55
  const councilScore = numOrNull(evaluation?.councilApprovedResearchScore);
  const intlScore = numOrNull(intlEval?.total);
  const sectionA = evaluation ? Math.min((councilScore || 0) + (intlScore || 0), 55) : null;

  // ب: بنود 1-6 (كل بند مقصوص عند max الخاص به)
  let blockSum = 0;
  const blockRows = HUMAN_BLOCKS.map((block, i) => {
    const raw = block.parts.reduce((s, k) => s + num(sa[k]), 0);
    const score = evaluation ? Math.min(raw, block.max) : null;
    if (typeof score === "number") blockSum += score;

    let notes;
    if (block.key === "block6") {
      notes = summarizeBlock6(app, a);
    } else {
      const collected = block.parts.flatMap((k) => {
        const fn = NOTES[k];
        return fn ? fn({ app, a, single: false }).filter((n) => n !== EMPTY) : [];
      });
      notes = collected.length ? collected : [EMPTY];
    }
    return { label: `${i + 1}. ${block.label}`, score, max: block.max, notes };
  });
  const sectionB = evaluation ? Math.min(blockSum, 45) : null;

  const rows = [
    { isSection: true, label: "أ- النشر العلمي (55)", score: sectionA, max: 55, notes: [] },
    {
      label: "1. أبحاث منشورة في مجلات مقيمة من المجلس الأعلى للجامعات (اخر 5 سنوات)",
      score: councilScore, max: 20,
      notes: (app.councilApprovedResearch || []).map((e) => `${e.researchTitle || ""} — ${e.journalTitle || ""} (${e.isSpecialized === true ? "متخصصة" : (e.isSpecialized === false ? "غير متخصصة" : "")}, تقييم المجلس: ${e.councilRatingBand || ""})`).filter(Boolean) || [EMPTY],
    },
    {
      label: "2. أبحاث منشورة في مجلات دولية (اخر 5 سنوات)",
      score: intlScore, max: 35,
      notes: (app.internationalResearchEvaluation || []).map((e) => `${e.researchTitle || ""} — ${e.journalTitle || ""} (الربع: ${e.quartile || ""}, الدور: ${e.researcherRole || ""}, ${e.isSpecialized === true ? "متخصصة" : (e.isSpecialized === false ? "غير متخصصة" : "")})`).filter(Boolean) || [EMPTY],
    },
    { isSection: true, label: "ب- الأنشطة العلمية والأنشطة الإدارية والمجتمعية (45)", score: sectionB, max: 45, notes: [] },
    ...blockRows,
  ];

  // الإجمالي = أ + ب من نفس الأرقام المعروضة في صفوف أ و ب (مقصوص عند 100)
  const total = sectionA !== null && sectionB !== null ? Math.min(sectionA + sectionB, 100) : null;
  return { rows, sectionA, sectionB, total };
};

/* ───────── جوائز العلوم الإنسانية (التشجيعية والتقديرية) ───────── */

// قسمة درجة النشر بين أبحاث المجلس والأبحاث الدولية:
// نستخدم درجات المحكّم لكل بحث لو موجودة، وإلا نستخدم نسبة الدرجات المقترحة.
const humanPublishingSplit = ({ app, evaluation, prizeKey }) => {
  const total =
    typeof evaluation?.councilApprovedResearchScore === "number"
      ? evaluation.councilApprovedResearchScore
      : null;
  if (total === null) return { council: null, intl: null };

  const councilIds = new Set(
    (app.councilApprovedResearch || []).map((entry) => String(entry?._id)),
  );
  const intlIds = new Set(
    (app.internationalResearchEvaluation || []).map((entry) => String(entry?._id)),
  );

  const scores = Array.isArray(evaluation?.researchScores)
    ? evaluation.researchScores
    : [];
  // درجات المحكّم لكل بحث تصلح للتقسيم فقط لما تكون درجات نشر فعلية (التقديرية)،
  // أما في التشجيعية فهي درجات نوع البحث ولا تصلح لتقسيم درجة النشر.
  let scoresArePublishing = false;
  try {
    const cfg =
      prizeKey === "Encouraging"
        ? require("./encouraging/human/scoringConfig")
        : require("./appreciation/human/scoringConfig");
    scoresArePublishing = cfg.researchDetail?.target === "publishing";
  } catch {
    scoresArePublishing = false;
  }
  if (scores.length && scoresArePublishing) {
    let council = 0;
    let intl = 0;
    for (const item of scores) {
      const id = String(item?.researchId);
      if (councilIds.has(id)) council += Number(item.researchScore) || 0;
      else if (intlIds.has(id)) intl += Number(item.researchScore) || 0;
    }
    const sum = council + intl;
    if (sum > 0) {
      return {
        council: round2((council * total) / sum),
        intl: round2((intl * total) / sum),
      };
    }
  }

  try {
    // تقسيم احتياطي من الدرجات المقترحة (محسوبة على آخر 5 سنوات فقط)
    const grades =
      prizeKey === "Encouraging"
        ? require("./encouraging/human/humanGrades")
        : require("./appreciation/human/humanGrades");
    const { scoreDetails } = grades.calculateGrades(app);
    const detail = scoreDetails.find(
      (item) => item.key === "councilApprovedResearchScore",
    );
    const council = Number(detail?.councilScore) || 0;
    const intl = Number(detail?.internationalScore) || 0;
    const sum = council + intl;
    if (sum > 0) {
      return {
        council: round2((total * council) / sum),
        intl: round2((total * intl) / sum),
      };
    }
  } catch {
    // لو الحساب فشل لأي سبب نعرض الإجمالي في صف المجلس
  }

  return { council: total, intl: 0 };
};

const councilNotes = (app) =>
  orDash(
    (app.councilApprovedResearch || []).map((entry) => {
      const extra = [
        entry?.isSpecialized === true
          ? "متخصصة"
          : entry?.isSpecialized === false
            ? "غير متخصصة"
            : "",
        entry?.councilRatingBand ? `فئة المجلس: ${entry.councilRatingBand}` : "",
        entry?.isScopusIndexed ? "Scopus" : "",
      ]
        .filter(Boolean)
        .join("، ");
      return researchLine(entry, extra);
    }),
  );

const intlHumanNotes = (app) =>
  orDash(
    (app.internationalResearchEvaluation || []).map((entry) => {
      const extra = [
        entry?.quartile ? `الربع: ${entry.quartile.toUpperCase()}` : "",
        entry?.researcherRole ? `الدور: ${entry.researcherRole}` : "",
        entry?.isSpecialized === true
          ? "متخصصة"
          : entry?.isSpecialized === false
            ? "غير متخصصة"
            : "",
        entry?.isScopusIndexed ? "Scopus" : "",
      ]
        .filter(Boolean)
        .join("، ");
      return researchLine(entry, extra);
    }),
  );

const humanAdminLines = (a) =>
  (a?.communityActivities || [])
    .filter((entry) =>
      (Array.isArray(entry?.title) ? entry.title : []).includes("مناصب إدارية"),
    )
    .map((entry) => entry?.administrativePosition)
    .filter(Boolean);

const translationLines = (a) => {
  const count = a?.academicActivities?.bookTranslation?.count || 0;
  return count ? [`ترجمة كتب: ${count}`] : [];
};

const notesForActivityItem = (key, { app, a }) => {
  if (key === "communityActivities") {
    return orDash([
      ...communityLines(app, a),
      ...humanAdminLines(a).map((title) => `منصب إداري — ${title}`),
    ]);
  }
  const fn = NOTES[key];
  const lines = fn ? fn({ app, a }).filter((note) => note !== EMPTY) : [];
  return orDash(lines);
};

// التشجيعية (Z2): أ = 45، ب = 15، ج = 40
const buildEncouragingHumanRows = ({ evaluation, app }) => {
  const cfg = require("./encouraging/human/scoringConfig");
  const ev = evaluation || {};
  const sa = ev.scientificActivity || {};
  const a = app.scientificActivity || {};
  const split = humanPublishingSplit({
    app,
    evaluation: ev,
    prizeKey: "Encouraging",
  });

  const researchEval = ev.internationalResearchEvaluationScore;
  const typeScore =
    typeof researchEval?.researchTypeScore === "number"
      ? researchEval.researchTypeScore
      : null;
  const roleScore =
    typeof researchEval?.researchRoleScore === "number"
      ? researchEval.researchRoleScore
      : null;
  const researchEvalTotal =
    typeof researchEval?.total === "number"
      ? researchEval.total
      : typeScore !== null || roleScore !== null
        ? round2((typeScore || 0) + (roleScore || 0))
        : null;

  const itemRows = cfg.activityItems.map((item, index) => ({
    label: `${index + 1}. ${
      cfg.scoreInfo?.[`scientificActivity.${item.key}`]?.label || item.key
    }`,
    score: typeof sa[item.key] === "number" ? sa[item.key] : null,
    max: item.max,
    notes:
      item.key === "publishedWorks_reviewActivities_thesisSupervision"
        ? orDash([
            ...notesForActivityItem(item.key, { app, a }),
            ...translationLines(a),
          ])
        : notesForActivityItem(item.key, { app, a }),
  }));

  const rows = [
    {
      isSection: true,
      label: "أ- النشر العلمي (45)",
      score:
        typeof ev.councilApprovedResearchScore === "number"
          ? ev.councilApprovedResearchScore
          : null,
      max: cfg.limits.publishing,
      notes: [],
    },
    {
      label:
        "1. أبحاث منشورة في مجلات مقيمة من المجلس الأعلى للجامعات (آخر 5 سنوات)",
      score: split.council,
      max: null,
      notes: councilNotes(app),
    },
    {
      label: "2. أبحاث منشورة في مجلات دولية (آخر 5 سنوات)",
      score: split.intl,
      max: null,
      notes: intlHumanNotes(app),
    },
    {
      isSection: true,
      label: "ب- التقييم العلمي للبحوث الدولية (15)",
      score: researchEvalTotal,
      max: cfg.limits.researchEvaluation.total,
      notes: [],
    },
    {
      label:
        cfg.researchDetail?.kind === "table"
          ? "1. درجة جدول الربع لكل بحث (Q1/وحيد/متخصص = 7 — الدور داخل الجدول)"
          : "1. درجة نوع البحث (Scopus = 3، مجلس 4-7 = 2، مجلس 1-3 = 1)",
      score: typeScore,
      max: cfg.limits.researchEvaluation.researchTypeScore,
      notes: orDash([
        ...councilNotes(app).filter((note) => note !== EMPTY),
        ...intlHumanNotes(app).filter((note) => note !== EMPTY),
      ]),
    },
    ...(cfg.limits.researchEvaluation.researchRoleScore > 0
      ? [
          {
            label: "2. دور الباحث (أول ومراسل في نفس البحث = 0.5)",
            score: roleScore,
            max: cfg.limits.researchEvaluation.researchRoleScore,
            notes: orDash([
              `عدد الأبحاث التي المتقدم فيها باحث أول ومراسل: ${[
                ...(app.councilApprovedResearch || []),
                ...(app.internationalResearchEvaluation || []),
              ].filter(
                require("./humanAwards/scoringCore").isFirstAndCorresponding,
              ).length}`,
            ]),
          },
        ]
      : []),
    {
      isSection: true,
      label: "ج- النشاط العلمي والمجتمعي (40)",
      score: typeof sa.total === "number" ? sa.total : null,
      max: cfg.limits.activity.total,
      notes: [],
    },
    ...itemRows,
  ];

  const total =
    typeof ev.finalScore === "number"
      ? ev.finalScore
      : rows.some((row) => row.isSection && typeof row.score === "number")
        ? round2(
            rows
              .filter((row) => row.isSection)
              .reduce((sum, row) => sum + (row.score || 0), 0),
          )
        : null;

  return { rows, total };
};

// التقديرية (Y2): أ = 40، ب = 35، ج = 25
const buildAppreciationHumanRows = ({ evaluation, app }) => {
  const cfg = require("./appreciation/human/scoringConfig");
  const ev = evaluation || {};
  const sa = ev.scientificActivity || {};
  const ca = ev.communityActivities || {};
  const a = app.scientificActivity || {};
  const split = humanPublishingSplit({
    app,
    evaluation: ev,
    prizeKey: "Appreciation",
  });

  const itemRows = cfg.activityItems.map((item, index) => ({
    label: `${index + 1}. ${
      cfg.scoreInfo?.[`scientificActivity.${item.key}`]?.label || item.key
    }`,
    score: typeof sa[item.key] === "number" ? sa[item.key] : null,
    max: item.max,
    notes: notesForActivityItem(item.key, { app, a }),
  }));

  const rows = [
    {
      isSection: true,
      label: "أ- النشر العلمي (40)",
      score:
        typeof ev.councilApprovedResearchScore === "number"
          ? ev.councilApprovedResearchScore
          : null,
      max: cfg.limits.publishing,
      notes: [],
    },
    {
      label:
        "1. أبحاث منشورة في مجلات مقيمة من المجلس الأعلى للجامعات (آخر 5 سنوات)",
      score: split.council,
      max: null,
      notes: councilNotes(app),
    },
    {
      label: "2. أبحاث منشورة في مجلات دولية (آخر 5 سنوات)",
      score: split.intl,
      max: null,
      notes: intlHumanNotes(app),
    },
    {
      isSection: true,
      label: "ب- الأنشطة العلمية والمجتمعية (35)",
      score: typeof sa.total === "number" ? sa.total : null,
      max: cfg.limits.activity.total,
      notes: [],
    },
    ...itemRows,
    {
      isSection: true,
      label: "ج- الأنشطة الإدارية والمجتمعية (25)",
      score: typeof ca.total === "number" ? ca.total : null,
      max: cfg.limits.community.total,
      notes: [],
    },
    {
      label: "1. الأنشطة المجتمعية",
      score:
        typeof ca.communityActivitiesSub === "number"
          ? ca.communityActivitiesSub
          : null,
      max: cfg.limits.community.communityActivitiesSub,
      notes: orDash(communityLines(app, a)),
    },
    {
      label: "2. المناصب الإدارية",
      score:
        typeof ca.administrativePositions === "number"
          ? ca.administrativePositions
          : null,
      max: cfg.limits.community.administrativePositions,
      notes: orDash(humanAdminLines(a)),
    },
  ];

  const total =
    typeof ev.finalScore === "number"
      ? ev.finalScore
      : rows.some((row) => row.isSection && typeof row.score === "number")
        ? round2(
            rows
              .filter((row) => row.isSection)
              .reduce((sum, row) => sum + (row.score || 0), 0),
          )
        : null;

  return { rows, total };
};

const APPLICATION_POPULATE = {
  path: "awardId",
  select: "title type category startDate year",
  populate: [{ path: "type", select: "title" }, { path: "category", select: "title" }],
};


// الطلب والتقييمات بالتوازي لكل قطاع (القطاع الخاطئ يُعاد في null/[] سريعًا)
const loadFromDb = async ({ applicationId, prizeKey }) => {
  const results = await Promise.all(
    SECTORS.map(async (sector) => {
      const Application = tryModel(modelName(prizeKey, "Application", sector));
      if (!Application) return null;
      const Evaluation = tryModel(modelName(prizeKey, "Evaluation", sector));

      const [app, evals] = await Promise.all([
        Application.findById(applicationId)
          .populate(APPLICATION_POPULATE)
          .populate(applicantPopulate("fullName name NID college department"))
          .populate(judgePopulate("fullName name"))
          .lean(),
        Evaluation
          ? Evaluation.find({ application: applicationId })
              .select("statusOfJudgment evaluation judgmentId updatedAt")
              .populate("judgmentId", "fullName name")
              .lean()
          : [],
      ]);
      return app ? { app, sector, evals, Evaluation } : null;
    }),
  );

  const found = results.find(Boolean);
  if (!found) throw httpError(404, "APPLICATION_NOT_FOUND");
  if (!found.Evaluation) throw httpError(500, "INTERNAL_ERROR");

  const { app, sector, evals, Evaluation } = found;
  const evaluationSchema = Evaluation.schema.path("evaluation").schema;
  const maxOf = (dottedPath) => evaluationSchema.path(dottedPath)?.options?.max ?? null;
  return { app, sector, evals, maxOf };
};

const safeSegment = (value) =>
  String(value).replace(/[^\w\u0600-\u06FF-]+/g, "_").replace(/^_+|_+$/g, "");

// يحدد مَن يطلب التقرير: المشرف يرى المتوسط، والمحكّم يرى تقييمه هو فقط
const resolveViewer = ({ isSupervisor, user, userId, app, active }) => {
  if (isSupervisor) {
    return {
      evaluation: deepAverage(active.map((e) => e.evaluation)),
      judgesCount: active.length,
      judgeName: "",
      signatures: [{ name: personName(user), title: HEAD_SIGNATURE_TITLE }],
    };
  }

  const mine = active.find((e) => sid(e.judgmentId) === userId);
  const assigned = (app.judgmentIds || []).find((j) => sid(j) === userId);
  if (!mine && !assigned) throw httpError(403, "REPORT_GENERATE_FORBIDDEN");

  const judgeName = personName(mine?.judgmentId) || personName(assigned) || personName(user);
  return {
    evaluation: mine?.evaluation,
    judgesCount: 1,
    judgeName,
    signatures: [{ name: judgeName, title: JUDGE_SIGNATURE_TITLE }],
  };
};

const buildEvaluationHtml = async ({ applicationId, user, prizeKey, evaluationOverride }) => {
  const userId = sid(user?._id || user?.id);
  const isSupervisor = SUPERVISOR_ROLES.includes(user?.role);
  if (!isSupervisor && user?.role !== "judge") throw httpError(403, "REPORT_GENERATE_FORBIDDEN");
  if (!mongoose.Types.ObjectId.isValid(applicationId)) throw httpError(400, "INVALID_ID");

  // الخط غير مضمّن في الداتا، فنبدأ تحميله بالتوازي مع الـqueries
  const fontCssPromise = loadFontCss();

  const { app, sector, evals, maxOf } = await loadFromDb({ applicationId, prizeKey });

  if (app.status === STATUS.DRAFT) throw httpError(403, "REPORT_GENERATE_FORBIDDEN");

  const award = app.awardId || {};
  if (app.applicantId) {
    const applicant = await mongoose.model("User").findById(app.applicantId).select("fullName email NID scientificDegree university college department").lean().catch(() => null);
    if (applicant) {
      for (const entry of app.internationalResearchEvaluation || []) {
        withApplicantFirst(entry, applicant);
      }
      for (const entry of app.councilApprovedResearch || []) {
        withApplicantFirst(entry, applicant);
      }
    }
  }
  const prize = PRIZES[award.type?.title];
  if (!prize) throw httpError(400, "PRIZE_UNSUPPORTED");
  if (prize.key !== prizeKey) throw httpError(400, "PRIZE_FORM_MISMATCH");

  // المحكّم "المستبدل" يُستبعد من المتوسط
  const active = evals.filter((e) => e.statusOfJudgment !== REPLACED_STATUS);
  const viewer = resolveViewer({
    isSupervisor,
    user,
    userId,
    app,
    active,
  });
  const { judgesCount, judgeName, signatures } = viewer;
  // تمرّر المعاينة (previewHumanPdf) تقييمًا محسوبًا حالًّا بدل المخزّن حتى لا يحتوي finalScore قديمًا
  const evaluation = evaluationOverride ?? viewer.evaluation;

  const applicantInfo = app.applicantInfo || app.applicantId || {};
  const year = award.startDate ? new Date(award.startDate).getFullYear() : "";
  const fontCss = await fontCssPromise;

  const humanBuilder =
    sector !== "Human"
      ? null
      : prizeKey === "Superiority"
        ? buildHumanRows
        : prizeKey === "Encouraging"
          ? buildEncouragingHumanRows
          : prizeKey === "Appreciation"
            ? buildAppreciationHumanRows
            : null;
  const human = humanBuilder ? humanBuilder({ evaluation, app }) : null;
  const reportTitle =
    sector === "Human" && prizeKey === "Superiority"
      ? "استمارة تقييم لنيل جائزة الجامعة للتفوق لعام ( )"
      : sector === "Human" && prizeKey === "Encouraging"
        ? `استمارة تقييم لنيل جائزة الجامعة التشجيعية للعلوم الإنسانية والتربوية والتجارية لعام (${award.year || "2025-2026"})`
        : sector === "Human" && prizeKey === "Appreciation"
          ? `استمارة تقييم لنيل جائزة الجامعة التقديرية للعلوم الإنسانية والتربوية والتجارية لعام (${award.year || ""})`
          : undefined;
  const rows = human
    ? human.rows
    : buildRows({
        layout: LAYOUTS[layoutKey(prizeKey, sector)],
        evaluation,
        maxOf,
        app,
        single: (prizeKey === "Superiority" || prizeKey === "Encouraging") && sector === "General",
        noScoreItems: sector === "Human" ? ["scientificActivity.universityActivities"] : [],
      });
    // الإجمالي من نفس أ + ب المعروضين فوق (مقصوص عند 100)؛ والغير الإنساني يأخذ finalScore المخزّن
    const totalScore = human
    ? human.total
    : (typeof evaluation?.finalScore === "number" ? evaluation.finalScore : null);
    
  const html = buildReportHtml({
    fontCss,
    prizeShort: prize.short,
    reportTitle,
    categoryTitle: sector === "Human" ? CATEGORY_BY_SECTOR[sector] : (award.category?.title || CATEGORY_BY_SECTOR[sector]),
    cycleName: award.title?.trim() || [award.type?.title, award.year || year].filter(Boolean).join(" — "),
    today: formatArabicDate(new Date()),
    applicantName: personName(applicantInfo),
    applicantCollege: applicantInfo.college ? academicTitle(applicantInfo.college) : "",
    applicantDepartment: applicantInfo.department ? academicTitle(applicantInfo.department) : "",
    applicantNID: applicantInfo.NID || "",
    referenceCode: app.referenceCode || "",
    isSupervisor,
    judgesCount,
    rows,
    total: {
      score: totalScore,
      max: maxOf("finalScore") ?? 100,
    },
    signatures,
  });

  // slot = اسم الملف بدون الامتداد: «{رقم الطلب}-{نوع التقرير}»
  // لا timestamps ولا hashes؛ إعادة التوليد تستبدل الملف نفسه.
  const ref = safeSegment(app.referenceCode || app._id || applicationId);
  const kind = isSupervisor ? "supervisor" : "judge";
  const slot = isSupervisor
    ? `${ref}-supervisor`
    : `${ref}-judge-${safeSegment(judgeName) || safeSegment(userId)}`;

  // أحدث وقت لتغيّر الطلب أو التقييمات — يُقارن بوقت الملف لإعادة استخدامه
  const applicantUpdated = (applicantInfo && typeof applicantInfo === "object" && applicantInfo.updatedAt)
    ? new Date(applicantInfo.updatedAt).getTime()
    : 0;
  const stamp = Math.max(
    new Date(app.updatedAt || 0).getTime(),
    ...active.map((e) => new Date(e.updatedAt || 0).getTime()),
    applicantUpdated,
  );

  return {
    html,
    waitForNetwork: !fontCss,
    filename: `${slot}.pdf`,
    meta: { app, sector, kind, slot, prizeKey, stamp },
  };
};

// ───────── Puppeteer: متصفح واحد مشترك ─────────

const CHROME_PATH = [
  process.env.PUPPETEER_EXECUTABLE_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
]
  .filter(Boolean)
  .find((p) => fs.existsSync(p)); // undefined = يختار puppeteer بنفسه (يُنفّذ مرة واحدة عند التحميل)

const BASE_CHROME_ARGS = [
  "--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu",
  "--disable-extensions", "--disable-background-networking", "--font-render-hinting=none",
];

const launchBrowser = async () => {
  const headless = process.env.PUPPETEER_HEADLESS === "shell" ? "shell" : true;
  // المحاولة الثانية بدون pipe ومع --no-zygote للبيئات التي تفشل فيها الأولى
  const attempts = [
    { headless, pipe: true, args: BASE_CHROME_ARGS },
    { headless, pipe: false, args: [...BASE_CHROME_ARGS, "--no-zygote"] },
  ];

  let lastError;
  for (const options of attempts) {
    try {
      return await puppeteer.launch({ ...options, executablePath: CHROME_PATH, timeout: 60000 });
    } catch (err) {
      lastError = err;
      console.warn(`⚠️ فشل تشغيل Chrome (pipe=${options.pipe}): ${err.message}`);
    }
  }
  throw lastError;
};

let browserPromise = null;

const getBrowser = async () => {
  if (!browserPromise) {
    browserPromise = launchBrowser().then(
      (browser) => {
        browser.once("disconnected", () => {
          browserPromise = null;
        });
        return browser;
      },
      (err) => {
        browserPromise = null;
        throw err;
      },
    );
  }
  const browser = await browserPromise;
  if (browser.connected) return browser;

  browserPromise = null;
  return getBrowser();
};

const closeBrowser = async () => {
  const pending = browserPromise;
  browserPromise = null;
  const browser = await pending?.catch(() => null);
  await browser?.close().catch(() => {});
};

// نغلق Chrome عند إيقاف السيرفر (الـguard كي لا يُسجّل الـhot reload الـhooks مرتين)
if (!process.__evaluationPdfShutdownHooked) {
  process.__evaluationPdfShutdownHooked = true;
  const onSignal = (code) => {
    const forceExit = setTimeout(() => process.exit(code), 5000);
    closeBrowser().finally(() => {
      clearTimeout(forceExit);
      process.exit(code);
    });
  };
  process.once("SIGINT", () => onSignal(130));
  process.once("SIGTERM", () => onSignal(143));
}

// تشغيل Chrome مقدمًا (عطّله بـ PDF_PREWARM=0)
if (process.env.PDF_PREWARM !== "0") getBrowser().catch(() => {});

// ───────── التحكم في التوازي ─────────

const CONCURRENCY = Math.max(
  1,
  Number.parseInt(process.env.PDF_CONCURRENCY, 10) || Math.min(4, os.cpus().length),
);
const waiting = [];
let running = 0;

// يحدّ عدد الصفحات المفتوحة في الوقت نفسه، وينتظر الباقي في الطابور
const withSlot = async (task) => {
  if (running >= CONCURRENCY) await new Promise((resolve) => waiting.push(resolve));
  else running += 1;

  try {
    return await task();
  } finally {
    // إذا كان هناك مُنتظر نسلّمه الـslot مباشرة بدون تقليل العدّاد
    const next = waiting.shift();
    if (next) next();
    else running -= 1;
  }
};

// ───────── التحويل لـ PDF (صفحة واحدة) + الكاش ─────────

const PAGE_W = 726;
const PAGE_H = 1061;
const MIN_ZOOM = 0.75;

const countPages = (buffer) => (buffer.toString("latin1").match(/\/Type\s*\/Page(?!s)/g) || []).length;

const pageToPdf = async (page, zoom) => {
  await page.evaluate((z) => {
    document.body.style.zoom = String(z);
  }, zoom);
  return Buffer.from(await page.pdf({ printBackground: true, preferCSSPageSize: true }));
};

// يحاول ضغط الاستمارة في صفحة واحدة (زووم حتى MIN_ZOOM) وإلّا يتركها صفحتين
const fitToSinglePage = async (page) => {
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  if (height <= PAGE_H) return pageToPdf(page, 1);

  const zoom = Math.floor((PAGE_H / height) * 0.98 * 100) / 100;
  if (zoom < MIN_ZOOM) return pageToPdf(page, 1);

  const fitted = await pageToPdf(page, zoom);
  if (countPages(fitted) <= 1) return fitted;

  const smallest = await pageToPdf(page, MIN_ZOOM);
  return countPages(smallest) <= 1 ? smallest : pageToPdf(page, 1);
};

// waitForNetwork = true فقط عندما لا يكون الخط مضمّنًا (نحتاج انتظار تحميله من Google)
const renderPdf = (html, waitForNetwork) =>
  withSlot(async () => {
    const browser = await getBrowser();
    const page = await browser.newPage();
    try {
      await page.setViewport({ width: PAGE_W, height: PAGE_H });
      await page.setContent(html, {
        waitUntil: waitForNetwork ? "networkidle2" : "domcontentloaded",
        timeout: 60000,
      });
      await page.evaluate("document.fonts.ready");
      return await fitToSinglePage(page); // الـawait ضروري كي لا تُغلق الصفحة قبل أن ننتهي
    } finally {
      await page.close().catch(() => {});
    }
  });

// كاش LRU: نفس الـHTML = نفس الـPDF (أي تغيير في البيانات أو التاريخ يغيّر المفتاح).
// نخزّن الـpromise نفسه، فتشارك الطلبات المتزامنة على التقرير نفسه عملية render واحدة.
const CACHE_MAX = Math.max(0, Number.parseInt(process.env.PDF_CACHE_MAX, 10) || 50);
const pdfCache = new Map();

const renderPdfCached = (html, waitForNetwork) => {
  if (!CACHE_MAX) return renderPdf(html, waitForNetwork);

  const key = crypto.createHash("sha1").update(html).digest("hex");

  const hit = pdfCache.get(key);
  if (hit) {
    // نحرّكه إلى آخر الـMap ليكون الأحدث استخدامًا
    pdfCache.delete(key);
    pdfCache.set(key, hit);
    return hit;
  }

  const pending = renderPdf(html, waitForNetwork).catch((err) => {
    pdfCache.delete(key);
    throw err;
  });
  pdfCache.set(key, pending);
  if (pdfCache.size > CACHE_MAX) pdfCache.delete(pdfCache.keys().next().value);
  return pending;
};

const createEvaluationPdfBuffer = async (params) => {
  const { html, waitForNetwork, filename, meta } = await buildEvaluationHtml(params);

  // لو الملف موجود ولم يتغيّر الطلب ولا التقييمات بعده → نعيده بدل إعادة التوليد
  const relDir = OUTPUT_DIRS[layoutKey(meta.prizeKey, meta.sector)];
  if (relDir && meta.stamp) {
    const existingPath = path.join(PROJECT_ROOT, relDir, `${meta.slot}.pdf`);
    try {
      const stat = await fs.promises.stat(existingPath);
      if (stat.mtimeMs >= meta.stamp) {
        return { buffer: await fs.promises.readFile(existingPath), filename, meta };
      }
    } catch {
      // لا يوجد ملف سابق → نولّد واحدًا
    }
  }

  return { buffer: await renderPdfCached(html, waitForNetwork), filename, meta };
};

// ───────── الحفظ: ملف على الديسك + سجل Report ─────────

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const writePdfFile = async ({ buffer, outputDir, slot }) => {
  await fs.promises.mkdir(outputDir, { recursive: true });

  const write = async (fileName) => {
    const filePath = path.join(outputDir, fileName);
    await fs.promises.writeFile(filePath, buffer);
    return { fileName, filePath };
  };

  try {
    return await write(`${slot}.pdf`);
  } catch (err) {
    // ملف مغلق (ويندوز): نحفظ باسم بديل قصير (-2، -3، ...) بدون timestamp
    if (err.code !== "EBUSY" && err.code !== "EPERM") throw err;
    for (let counter = 2; ; counter += 1) {
      const candidate = `${slot}-${counter}.pdf`;
      try {
        return await write(candidate);
      } catch (inner) {
        if (inner.code !== "EBUSY" && inner.code !== "EPERM") throw inner;
      }
    }
  }
};

// يحدّث سجل الـslot الموجود (ويحذف المكرر وملفاته القديمة) أو ينشئ جديدًا
const upsertReportRecord = async ({ application, storedFileName, slot, outputDir, createdBy }) => {
  const fields = {
    awardId: application.awardId?._id || application.awardId,
    applicantId: application.applicantId?._id || application.applicantId,
    applicationId: application._id,
    createdBy: createdBy || null,
    type: application.awardId?.type?._id || application.awardId?.type,
    category: application.awardId?.category?._id || application.awardId?.category,
    fileType: "generated",
    filename: storedFileName,
  };

  // الاسم الأساسي أو النسخة البديلة (-2، -3، ...)
  const slotPattern = new RegExp(`(^|/)${escapeRegex(slot)}(-\\d+)?\\.pdf$`);
  const existing = await Report.find({
    applicationId: application._id,
    fileType: { $ne: "upload" },
    filename: slotPattern,
  }).sort({ createdAt: 1 });

  if (!existing.length) return Report.create(fields);

  const [primary, ...duplicates] = existing;
  const previousFilename = primary.filename;

  await primary.set(fields).save();
  if (duplicates.length) {
    await Report.deleteMany({ _id: { $in: duplicates.map((d) => d._id) } });
  }

  // الحذف بعد نجاح الـDB كي لا يشير السجل إلى ملف حُذف
  const staleFiles = [previousFilename, ...duplicates.map((d) => d.filename)].filter(
    (name) => name && name !== storedFileName,
  );
  await Promise.all(staleFiles.map((name) => safeUnlink(path.join(outputDir, path.basename(name)))));

  return primary;
};

const saveEvaluationPdf = async ({ buffer, meta, prizeKey, createdBy }) => {
  const relDir = OUTPUT_DIRS[layoutKey(prizeKey, meta.sector)];
  if (!relDir) throw httpError(500, "INTERNAL_ERROR");

  const outputDir = path.join(PROJECT_ROOT, relDir);
  const standardPath = path.join(outputDir, `${meta.slot}.pdf`);
  const existedBefore = await fileExists(standardPath);

  const { fileName, filePath } = await writePdfFile({ buffer, outputDir, slot: meta.slot });

  try {
    await upsertReportRecord({
      application: meta.app,
      storedFileName: `${relDir}/${fileName}`,
      slot: meta.slot,
      outputDir,
      createdBy,
    });
  } catch (err) {
    // إذا فشل السجل نحذف الملف الجديد (إلّا إذا كان يستبدل ملفًا قديمًا سليمًا)
    if (!(existedBefore && filePath === standardPath)) await safeUnlink(filePath);
    throw err;
  }

  return { fileName, filePath };
};

// ───────── الـ controller ─────────

const generateEvaluationReportPDF = async (req, res, prizeKey) => {
  try {
    const { applicationId } = req.params;
    if (!applicationId) {
      return res.status(400).json({ success: false, code: "APPLICATION_ID_REQUIRED", ...GLOBAL_ERRORS.APPLICATION_ID_REQUIRED });
    }

    const { buffer, filename, meta } = await createEvaluationPdfBuffer({
      applicationId,
      user: req.user,
      prizeKey,
    });

    // الحفظ (ديسك + DB) في الخلفية ولا ينتظر المستخدم
    saveEvaluationPdf({ buffer, meta, prizeKey }).catch((err) =>
      console.error("فشل حفظ استمارة التقييم:", err?.message),
    );

    res.set({
      "Content-Type": "application/pdf",
      "Content-Length": buffer.length,
      "Content-Disposition": `attachment; filename="report.pdf"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    });
    return res.send(buffer);
  } catch (err) {
    if (err.status && err.code) {
      return res.status(err.status).json({ success: false, code: err.code, ...GLOBAL_ERRORS[err.code] });
    }
    console.error("خطأ في إنشاء استمارة التقييم:", err?.message);
    return res.status(500).json({ success: false, code: "REPORT_GENERATE_FAILED", ...GLOBAL_ERRORS.REPORT_GENERATE_FAILED });
  }
};

// ───────── نقاط الدخول لكل جائزة (كل جائزة من endpoint خاص) ─────────

const generateEncouragingHumanReportPDF = (req, res) =>
  generateEvaluationReportPDF(req, res, "Encouraging");

const generateAppreciationHumanReportPDF = (req, res) =>
  generateEvaluationReportPDF(req, res, "Appreciation");

module.exports = {
  generateEvaluationReportPDF,
  generateEncouragingHumanReportPDF,
  generateAppreciationHumanReportPDF,
  createEvaluationPdfBuffer,
  buildEvaluationHtml,
  buildReportHtml,
  buildHumanRows,
  buildEncouragingHumanRows,
  buildAppreciationHumanRows,
  saveEvaluationPdf,
  PRIZES,
  OUTPUT_DIRS,
  modelName,
};