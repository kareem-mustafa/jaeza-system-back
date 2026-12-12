// أدوات الجائزة التشجيعية للقطاع الإنساني: config، clamp، normalizeEvaluation، COUNCIL_TABLE، INTERNATIONAL_TABLE.
const config = {
  key: "encouraging",
  prizeTitle: "جائزة الجامعة التشجيعية",
  limits: {
    
    publishing: 45,
    
    researchEvaluation: {
      total: 15,
      researchTypeScore: 12,
      researchRoleScore: 3,
      rolePoints: 0.5,
    },
    
    activity: { total: 40 },
    community: null,
    finalScore: 100,
    researchScoreMax: 5,
    researcherRoleScoreMax: 2,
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
      label: "النشر العلمي الدولي (أبحاث المجلس + الأبحاث الدولية)",
      hint: "جدول أبحاث المجلس الأعلى + جدول الأبحاث الدولية (درجة البحث + درجة دور الباحث: وحيد=2، مراسل=1، مشارك=0)، لآخر 5 سنوات، بحد أقصى 45",
    },
    "internationalResearchEvaluationScore.researchTypeScore": {
      label: "أبحاث منشورة في مجلات دولية أو أقسام متخصصة",
      hint: "مفهرسة في Scopus/WOS=3، فئة المجلس 4-7=2، فئة المجلس 1-3=1، لآخر 5 سنوات، بحد أقصى 12",
    },
    "internationalResearchEvaluationScore.researchRoleScore": {
      label: "نصف درجة للباحث الوحيد أو الباحث المراسل",
      hint: "نصف درجة لكل بحث يكون دور المتقدم فيه «وحيد» أو «مراسل»، وصفر لـ«مشارك»، بحد أقصى 3",
    },
    "internationalResearchEvaluationScore.total": {
      label: "إجمالي التقييم العلمي للبحوث الدولية",
      hint: "نوع البحث + أول ومراسل، بحد أقصى 15",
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

  const publishingCap = config.limits.publishing;
  const publishing = clamp(input.councilApprovedResearchScore, publishingCap);
  const evaluation = { councilApprovedResearchScore: publishing };

  if (config.limits.researchEvaluation) {
    const limits = config.limits.researchEvaluation;
    const type = clamp(
      input.internationalResearchEvaluationScore?.researchTypeScore,
      limits.researchTypeScore,
    );
    const role = clamp(
      input.internationalResearchEvaluationScore?.researchRoleScore,
      limits.researchRoleScore,
    );
    evaluation.internationalResearchEvaluationScore = {
      researchTypeScore: type,
      researchRoleScore: role,
      total: clamp(type + role, limits.total),
    };
  }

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

  
  const cleanResearchRows = (rows) => {
    const byId = new Map();
    for (const item of Array.isArray(rows) ? rows : []) {
      if (!item || typeof item !== "object") continue;
      const researchId = String(item.researchId || "").trim();
      if (!/^[0-9a-fA-F]{24}$/.test(researchId)) continue;
      const row = { researchId };
      if (item.researchScore !== null && item.researchScore !== undefined && item.researchScore !== "") {
        row.researchScore = clamp(item.researchScore, config.limits.researchScoreMax ?? 5);
      }
      const roleScore = item.researcherRoleScore;
      if (roleScore !== null && roleScore !== undefined && roleScore !== "") {
        row.researcherRoleScore = clamp(roleScore, config.limits.researcherRoleScoreMax ?? 2);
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
  const mergedResearchRows = cleanResearchRows([
    ...(Array.isArray(input.councilApproved) ? input.councilApproved : []),
    ...(Array.isArray(input.researchScores) ? input.researchScores : []),
  ]);
  if (Array.isArray(input.councilApproved) || Array.isArray(input.researchScores)) {
    evaluation.researchScores = mergedResearchRows;
  }

  const councilIds = new Set(
    (Array.isArray(application?.councilApprovedResearch)
      ? application.councilApprovedResearch
      : []
    )
      .map((entry) => String(entry?._id || ""))
      .filter(Boolean),
  );
  if (Array.isArray(evaluation.researchScores)) {
    evaluation.councilApproved = evaluation.researchScores.filter((row) =>
      councilIds.has(String(row.researchId)),
    );
    evaluation.researchScores = evaluation.researchScores.filter(
      (row) => !councilIds.has(String(row.researchId)),
    );
  }
  evaluation.finalScore = clamp(
    publishing +
      (evaluation.internationalResearchEvaluationScore?.total || 0) +
      activity.total +
      (evaluation.communityActivities?.total || 0),
    config.limits.finalScore,
  );

  

  if (input.notes && typeof input.notes === 'object' && !Array.isArray(input.notes)) {
    // مفاتيح ملاحظات البنود المسموحة فقط (نفس قائمة الـzod) — أي مفتاح
    // غلط/مطبعي يُصفّى هنا بدل ما يتخزن ويختفي من تقرير الـPDF.
    const allowedNoteKeys = new Set();
    if (config.limits.researchEvaluation) {
      allowedNoteKeys.add("internationalResearchEvaluationScore.researchTypeScore");
      allowedNoteKeys.add("internationalResearchEvaluationScore.researchRoleScore");
    }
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
