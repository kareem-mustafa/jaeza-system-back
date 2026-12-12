// أدوات الجائزة التفوق للقطاع الإنساني: config، clamp، normalizeEvaluation، COUNCIL_TABLE، INTERNATIONAL_TABLE.
const config = {
  key: "superiority",
  prizeTitle: "جائزة الجامعة للتفوق",
  limits: {
    
    councilCap: 20,
    internationalCap: 35,
    
    publishing: 55,
    researchEvaluation: null,
    
    activity: { total: 45 },
    
    
    community: null,
    finalScore: 100,
    researchScoreMax: 5,
    researcherRoleScoreMax: 2,
  },

  activityItems: [
    {
      key: "awardsGrantsPatents",
      kind: "awardsGrantsPatents",
      max: 7,
    },
    {
      key: "scientificBodyMembership",
      kind: "scientificBodyMembership",
      max: 7,
    },
    {
      key: "conferenceParticipation",
      kind: "conferenceParticipation",
      max: 7,
    },
    {
      key: "thesisSupervision",
      kind: "thesisSupervision",
      max: 7,
    },
    {
      key: "combinedGroupScore",
      kind: "combined",
      max: 7,
    },
    {
      key: "block6",
      kind: "communityCombined",
      max: 10,
    },
  ],

  scoreInfo: {
    councilApprovedResearchScore: {
      label: "النشر العلمي (أبحاث المجلس + الأبحاث الدولية)",
      hint: "أ-1 جدول أبحاث المجلس الأعلى (بحد أقصى 20) + أ-2 جدول الأبحاث الدولية (بحد أقصى 35)، لآخر 5 سنوات؛ درجة البحث + درجة دور الباحث: وحيد=2، مراسل=1، مشارك=0",
    },
    "scientificActivity.awardsGrantsPatents": {
      label: "الجوائز والمنح وبراءات الاختراع",
      hint: "عالمي=2، إقليمي=1، محلي=0.5، بحد أقصى 7",
    },
    "scientificActivity.scientificBodyMembership": {
      label: "الانضمام لهيئات النشر الدولية أو عضوية الجمعيات العلمية المتخصصة",
      hint: "هيئة تحرير مجلة دولية في Scopus/WOS=1، جمعية علمية متخصصة=0.5، بحد أقصى 7",
    },
    "scientificActivity.conferenceParticipation": {
      label: "المشاركة في المؤتمرات الدولية وورش العمل والمعارض الفنية",
      hint: "مؤتمر دولي بإلقاء بحث=1، محلي=0.5، تنظيم/رئاسة جلسات=0.5، المعارض الفنية=0.5، بحد أقصى 7",
    },
    "scientificActivity.thesisSupervision": {
      label: "الإشراف على الرسائل العلمية",
      hint: "درجة لكل رسالة ماجستير أو دكتوراه، بحد أقصى 7",
    },
    "scientificActivity.combinedGroupScore": {
      label:
        "مؤلفات علمية منشورة في دور نشر ودوريات - التحكيم الخارجي للرسائل والكتب - المشاركة في المشروعات البحثية الممولة وتحقيق وترجمة الكتب",
      hint: "كتاب دولي=2، محلي=1، فصل=1؛ تحكيم دولي أو لجان ترقيات=1، تحكيم محلي أو رسائل أو كتب=0.5؛ تحقيق وترجمة=3/كتاب؛ مشروع ممول=2/1/0.5؛ بحد أقصى 7",
    },
    "scientificActivity.block6": {
      label: "الأنشطة المجتمعية والمناصب الإدارية",
      hint: "برامج دراسية=2، مشاريع قومية=3، استشارات=2، برامج ذات مردود=2، جمعيات خيرية=2، أعمال إنشائية=2، مدير وحدة جودة=3، رئيس معيار=2، عضو معيار=1، أنشطة طلابية ومجتمعية=2، رئيس/نائب/مرموق=5، عميد/وكيل=4، رئيس قسم/مدير برنامج=3، بحد أقصى 10",
    },
    "scientificActivity.total": {
      label: "إجمالي الأنشطة العلمية والمجتمعية",
      hint: "مجموع بنود النشاط الستة، بحد أقصى 45",
    },
    finalScore: {
      label: "الدرجة النهائية",
      hint: "مجموع أ + ب، بحد أقصى 100",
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

  
  const councilCap = config.limits.councilCap ?? config.limits.publishing;
  const internationalCap = config.limits.internationalCap ?? config.limits.publishing;
  const council = clamp(input.councilApprovedResearchScore, councilCap);
  const international = clamp(input.internationalResearchScore, internationalCap);
  const evaluation = {
    councilApprovedResearchScore: council,
    internationalResearchScore: international,
  };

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
      if (row.researchScore !== undefined || row.researcherRoleScore !== undefined) {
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
    council +
      international +
      (evaluation.internationalResearchEvaluationScore?.total || 0) +
      activity.total +
      (evaluation.communityActivities?.total || 0),
    config.limits.finalScore,
  );

  

  if (input.notes && typeof input.notes === 'object' && !Array.isArray(input.notes)) {
    const notes = {};
    for (const [key, value] of Object.entries(input.notes)) {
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
