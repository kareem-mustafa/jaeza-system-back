const config = {
  key: "encouraging",
  prizeTitle: "جائزة الجامعة التشجيعية",
  limits: {

    publishing: { total: 60, council: 25, international: 35 },

    activity: { total: 40 },
    community: null,
    finalScore: 100,
    // جدول المجلس في الملف الرسمي: أقصى درجة للبحث 5 (متخصصة × تقييم 7)،
    // وجدول الأبحاث الدولية: أقصى درجة للبحث 7 (Q1 × وحيد × متخصصة).
    councilResearchScoreMax: 5,
    internationalResearchScoreMax: 7,
    researcherRoleScoreMax: 2,
    rolePoints: { sole: 2, corresponding: 1, coAuthor: 0.5 },
    councilPapersMax: 5,
    internationalPapersMax: 5,
  },

  activityItems: [
    {
      key: "awardsGrantsPatents",
      kind: "awardsGrantsPatents",
      max: 5,
    },
    {
      key: "scientificBodyMembership",
      kind: "scientificBodyMembership",
      max: 5,
    },
    {
      key: "conferenceParticipation",
      kind: "conferenceParticipation",
      max: 10,
    },
    {
      key: "publishedWorks_reviewActivities_thesisSupervision",
      kind: "academicZ2",
      max: 10,
    },
    {
      key: "fundedResearch",
      kind: "fundedResearch",
      max: 5,
    },
    {
      key: "communityActivities",
      kind: "communityCombined",
      max: 5,
    },
  ],

  scoreInfo: {
    councilApprovedResearchScore: {
      label: "أبحاث منشورة في مجلات مقيمة من المجلس الأعلى للجامعات",
      hint: "جدول تقييم المجلس × نوع المجلة (متخصصة/غير متخصصة): 7←5/4، 5-6←4/3، 3-4←3/2، 1-2←2/1، لآخر 5 سنوات، بحد أقصى 25 (5 أبحاث كحد أقصى)",
    },
    internationalResearchScore: {
      label: "أبحاث منشورة في مجلات دولية",
      hint: "جدول الربع × نوع المجلة × دور الباحث (Q1–Q4 × متخصصة/غير متخصصة × وحيد/مراسل/مشارك)، درجة البحث + درجة دور الباحث: وحيد=2، مراسل=1، مشارك=0.5، لآخر 5 سنوات، بحد أقصى 35 (5 أبحاث كحد أقصى)",
    },
    "scientificActivity.awardsGrantsPatents": {
      label: "الجوائز والمنح وبراءات الاختراع",
      hint: "دولي=2، إقليمي=1، محلي=0.5 (لا تُحتسب جوائز الجامعة للنشر العلمي)، بحد أقصى 5",
    },
    "scientificActivity.scientificBodyMembership": {
      label: "الانتماء لهيئات النشر الدولية والجمعيات العلمية المتخصصة",
      hint: "هيئة تحرير مجلة دولية مفهرسة Scopus/WOS=1، جمعية علمية متخصصة=0.5، بحد أقصى 5",
    },
    "scientificActivity.conferenceParticipation": {
      label: "المشاركة في المؤتمرات الدولية أو ورش العمل والتقديم للجائزة",
      hint: "مؤتمر دولي بإلقاء بحث=1، محلي بإلقاء بحث=0.5، تنظيم مؤتمر/ورشة أو رئاسة جلسات=0.5، المعارض الفنية=0.5، بحد أقصى 10",
    },
    "scientificActivity.publishedWorks_reviewActivities_thesisSupervision": {
      label: "الإشراف على الرسائل العلمية - مؤلفات علمية منشورة في دور نشر دولي - التحكيم في المجلات العلمية",
      hint: "رسالة ماجستير/دكتوراه=1، كتاب دولي=2، محلي=1، فصل=1؛ تحكيم مجلة دولية Scopus/WOS=1، مجلة محلية متخصصة=0.5، رسالة أو كتاب=0.5، لجان ترقيات=1؛ تحقيق وترجمة كتب=3؛ بحد أقصى 10",
    },
    "scientificActivity.fundedResearch": {
      label: "المشروعات البحثية الممولة — إنشاء مراكز وعمليات بحثية بالجامعة",
      hint: "باحث رئيسي (أكاديمية البحث أو تمويل دولي)=2، باحث مشارك=1، مشاركة في مشروع جامعي=0.5، إنشاء مركز/معمل بحثي=2، بحد أقصى 5",
    },
    "scientificActivity.communityActivities": {
      label: "المشاركة في إعداد وتنفيذ البرامج الدراسية - المشاركة في المشروعات القومية - عضوية لجان علمية بالجامعة أو خارجها - استشارات وخدمات مجتمعية - الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني - المشاركة في أعمال الجودة - الأنشطة الطلابية والمجتمعية",
      hint: "برامج دراسية=2، مشروعات قومية=3، استشارات وخدمات=2، برامج بمردود مجتمعي=2، جمعيات أهلية=2، أعمال إنشائية=2، مدير وحدة جودة=3، رئيس معيار=2، عضو معيار=1، أنشطة طلابية=2؛ مناصب: رئيس جامعة/نائب/مرموقة=5، عميد/وكيل=4، رئيس قسم/مدير برنامج=3؛ بنود بلا وزن (قوافل/لجان علمية/أنشطة جامعية)=0؛ بحد أقصى 5",
    },
    "scientificActivity.total": {
      label: "إجمالي النشاط العلمي والمجتمعي",
      hint: "مجموع بنود النشاط، بحد أقصى 40",
    },
    finalScore: {
      label: "الدرجة النهائية",
      hint: "مجموع كل الأقسام، بحد أقصى 100",
    },
  },

};

"use strict";

const clamp = (value, max) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return max === undefined ? n : Math.min(n, max);
};

const normalizeEvaluation = (
  input = {},
  application,
  config = require("./scoring"),
) => {

  const publishingCap =
    typeof config.limits.publishing === "object"
      ? config.limits.publishing.council
      : config.limits.publishing;
  const internationalCap =
    typeof config.limits.publishing === "object"
      ? config.limits.publishing.international
      : publishingCap;
  const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;
  let publishing = clamp(input.councilApprovedResearchScore, publishingCap);
  let international = clamp(input.internationalResearchScore, internationalCap);
  const evaluation = {
    councilApprovedResearchScore: publishing,
    internationalResearchScore: international,
  };

  const activity = { total: 0 };
  let activitySum = 0;
  for (const item of config.activityItems) {
    const value = clamp(input.scientificActivity?.[item.key], item.max);
    activity[item.key] = value;
    activitySum += value;
  }
  activity.total = clamp(activitySum, config.limits.activity.total);
  evaluation.scientificActivity = activity;

  if (config.limits.community) {
    const limits = config.limits.community;
    const community = clamp(
      input.communityActivities?.communityActivitiesSub,
      limits.communityActivitiesSub,
    );
    const admin = clamp(
      input.communityActivities?.administrativePositions,
      limits.administrativePositions,
    );
    evaluation.communityActivities = {
      communityActivitiesSub: community,
      administrativePositions: admin,
      total: clamp(community + admin, limits.total),
    };
  }

  const cleanResearchRows = (rows, { maxScore, withRole }) => {
    const byId = new Map();
    for (const item of Array.isArray(rows) ? rows : []) {
      if (!item || typeof item !== "object") continue;
      const researchId = String(item.researchId || "").trim();
      if (!/^[0-9a-fA-F]{24}$/.test(researchId)) continue;
      const row = { researchId };
      if (item.researchScore !== null && item.researchScore !== undefined && item.researchScore !== "") {
        row.researchScore = round2(clamp(item.researchScore, maxScore));
      }
      // درجة دور الباحث للأبحاث الدولية فقط (صفوف المجلس بلا دور).
      if (withRole) {
        const roleScore = item.researcherRoleScore;
        if (roleScore !== null && roleScore !== undefined && roleScore !== "") {
          row.researcherRoleScore = round2(clamp(roleScore, config.limits.researcherRoleScoreMax ?? 2));
        }
      }
      const note = typeof item.note === "string" ? item.note.trim().slice(0, 2000) : "";
      if (note) row.note = note;
      // صف بملاحظة فقط (من غير درجة) يُحفظ زي الصف اللي فيه درجة —
      // الملاحظة جزء من التقييم وتظهر في تقرير الـPDF.
      if (
        row.researchScore !== undefined ||
        row.researcherRoleScore !== undefined ||
        row.note
      ) {
        byId.set(researchId, row);
      }
    }
    return [...byId.values()];
  };
  if (Array.isArray(input.councilApproved) || Array.isArray(input.researchScores)) {
    const councilRows = cleanResearchRows(input.councilApproved, {
      maxScore: config.limits.councilResearchScoreMax ?? 5,
      withRole: false,
    });
    const internationalRows = cleanResearchRows(input.researchScores, {
      maxScore: config.limits.internationalResearchScoreMax ?? 7,
      withRole: true,
    });
    // تقسيم الصفوف حسب ملكية البحث في الطلب عند توفر بيانات الطلب،
    // وإلا يبقى التقسيم كما أرسله العميل (مجلس منفصل عن دولي).
    const councilIds = new Set(
      (Array.isArray(application?.councilApprovedResearch)
        ? application.councilApprovedResearch
        : []
      )
        .map((entry) => String(entry?._id || ""))
        .filter(Boolean),
    );
    const internationalIds = new Set(
      (Array.isArray(application?.internationalResearchEvaluation)
        ? application.internationalResearchEvaluation
        : []
      )
        .map((entry) => String(entry?._id || ""))
        .filter(Boolean),
    );
    let splitCouncil = councilRows;
    let splitInternational = internationalRows;
    if (councilIds.size > 0 || internationalIds.size > 0) {
      const merged = [...councilRows, ...internationalRows].filter(
        (row, index, all) =>
          all.findIndex((r) => r.researchId === row.researchId) === index,
      );
      splitCouncil = merged.filter((row) =>
        councilIds.size > 0
          ? councilIds.has(String(row.researchId))
          : !internationalIds.has(String(row.researchId)),
      );
      splitInternational = merged.filter((row) => !splitCouncil.includes(row));
    }
    evaluation.councilApproved = splitCouncil.slice(
      0,
      config.limits.councilPapersMax ?? 5,
    );
    evaluation.researchScores = splitInternational.slice(
      0,
      config.limits.internationalPapersMax ?? 5,
    );
    // القيمتان المفردتان تُشتقان دائمًا من الصفوف (نفس نمط التفوق الإنساني)،
    // حتى لا تنفصل درجة القسم عن تفاصيل الأبحاث.
    publishing = round2(
      clamp(
        evaluation.councilApproved.reduce(
          (sum, row) => sum + (Number(row.researchScore) || 0),
          0,
        ),
        publishingCap,
      ),
    );
    international = round2(
      clamp(
        evaluation.researchScores.reduce(
          (sum, row) =>
            sum +
            (Number(row.researchScore) || 0) +
            (Number(row.researcherRoleScore) || 0),
          0,
        ),
        internationalCap,
      ),
    );
    evaluation.councilApprovedResearchScore = publishing;
    evaluation.internationalResearchScore = international;
  }
  evaluation.finalScore = clamp(
    publishing +
      international +
      activity.total +
      (evaluation.communityActivities?.total || 0),
    config.limits.finalScore,
  );

  if (input.notes && typeof input.notes === 'object' && !Array.isArray(input.notes)) {
    // مفاتيح ملاحظات البنود المسموحة فقط (نفس قائمة الـzod) — أي مفتاح
    // غلط/مطبعي يُصفّى هنا بدل ما يتخزن ويختفي من تقرير الـPDF.
    const allowedNoteKeys = new Set();
    for (const item of config.activityItems) {
      allowedNoteKeys.add(`scientificActivity.${item.key}`);
    }
    if (config.limits.community) {
      allowedNoteKeys.add("communityActivities.communityActivitiesSub");
      allowedNoteKeys.add("communityActivities.administrativePositions");
    }
    const notes = {};
    for (const [key, value] of Object.entries(input.notes)) {
      if (!allowedNoteKeys.has(key)) continue;
      if (typeof value !== 'string') continue;
      const text = value.trim().slice(0, 1000);
      if (text) notes[key] = text;
    }
    if (Object.keys(notes).length > 0) evaluation.notes = notes;
  }

  return evaluation;
};

const COUNCIL_TABLE = {
  "7": { true: 5, false: 4 },
  "5-6": { true: 4, false: 3 },
  "3-4": { true: 3, false: 2 },
  "1-2": { true: 2, false: 1 },
};

const INTERNATIONAL_TABLE = {
  q1: {
    "وحيد": { true: 7, false: 6 },
    "مراسل": { true: 6, false: 5 },
    "مشارك": { true: 5, false: 4 },
  },
  q2: {
    "وحيد": { true: 6, false: 5 },
    "مراسل": { true: 5, false: 4 },
    "مشارك": { true: 4, false: 3 },
  },
  q3: {
    "وحيد": { true: 5, false: 4 },
    "مراسل": { true: 4, false: 3 },
    "مشارك": { true: 3, false: 2 },
  },
  q4: {
    "وحيد": { true: 4, false: 3 },
    "مراسل": { true: 3, false: 2 },
    "مشارك": { true: 2, false: 1 },
  },
};

module.exports = config;
module.exports.clamp = clamp;
module.exports.normalizeEvaluation = normalizeEvaluation;
module.exports.COUNCIL_TABLE = COUNCIL_TABLE;
module.exports.INTERNATIONAL_TABLE = INTERNATIONAL_TABLE;
