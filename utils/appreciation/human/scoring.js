// أدوات الجائزة التقديرية للقطاع الإنساني: config، clamp، normalizeEvaluation، COUNCIL_TABLE، INTERNATIONAL_TABLE.
const config = {
  key: "appreciation",
  prizeTitle: "جائزة الجامعة التقديرية",
  limits: {
    
    publishing: 40,
    researchEvaluation: null,
    
    activity: { total: 35 },
    
    community: {
      total: 25,
      communityActivitiesSub: 20,
      administrativePositions: 5,
    },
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
      max: 5,
    },
    {
      key: "thesisSupervision",
      kind: "thesisSupervision",
      max: 10,
    },
    {
      key: "publishedWorks_reviewActivities_fundedResearch_bookTranslation",
      kind: "combined",
      max: 10,
    },
  ],

  scoreInfo: {
    councilApprovedResearchScore: {
      label: "النشر العلمي الدولي (أبحاث المجلس + الأبحاث الدولية)",
      hint: "جدول أبحاث المجلس الأعلى + جدول الأبحاث الدولية (درجة البحث + درجة دور الباحث: وحيد=2، مراسل=1، مشارك=0)، لآخر 5 سنوات، بحد أقصى 40",
    },
    "scientificActivity.awardsGrantsPatents": {
      label: "الجوائز والمنح وبراءات الاختراع",
      hint: "عالمي=2، محلي=0.5، بحد أقصى 5",
    },
    "scientificActivity.scientificBodyMembership": {
      label: "الانضمام لهيئات النشر أو عضوية الجمعيات العلمية المتخصصة",
      hint: "هيئة تحرير مجلة دولية في Scopus/WOS=1، جمعية علمية متخصصة=0.5، بحد أقصى 5",
    },
    "scientificActivity.conferenceParticipation": {
      label: "المشاركة في المؤتمرات الدولية وورش العمل - المشاركة في المعارض الفنية",
      hint: "حضور مؤتمر دولي بإلقاء بحث=1، حضور مؤتمر محلي بإلقاء=0.5، تنظيم مؤتمر أو ورشة عمل علمية أو رئاسة جلسات=0.5، معرض فني دولي=2، معرض فني محلي=1 — بحد أقصى 5",
    },
    "scientificActivity.thesisSupervision": {
      label: "الإشراف على الرسائل العلمية",
      hint: "درجة واحدة لكل رسالتين (ماجستير أو دكتوراه) — بحد أقصى 10",
    },
    "scientificActivity.publishedWorks_reviewActivities_fundedResearch_bookTranslation":
      {
        label: "مؤلفات علمية منشورة في دور نشر - التحكيم للمجلات والتحكيم الخارجي للرسائل واللجان (الترقيات) وتحكيم الكتب المنشورة - المشاركة في المشروعات البحثية الممولة - تحقيق وترجمة كتب",
        hint: "كتاب دولي=2، محلي=1، فصل في كتاب=0.5، بحث Review=0.5؛ تحكيم مجلة دولية في Scopus/WOS=1، مجلة محلية متخصصة=0.5، رسالة علمية أو كتاب منشور=0.5، لجان ترقيات=1؛ تحقيق وترجمة كتب=3 للكتاب؛ باحث رئيسي ممول من الأكاديمية أو تمويل دولي=2، باحث مشارك ممول من الأكاديمية=1، مشارك في مشروع ممول من الجامعة=0.5 — بحد أقصى 10",
      },
    "scientificActivity.total": {
      label: "إجمالي الأنشطة العلمية والمجتمعية",
      hint: "مجموع بنود النشاط، بحد أقصى 35",
    },
    "communityActivities.communityActivitiesSub": {
      label: "الأنشطة المجتمعية",
      hint: "إعداد وتنفيذ البرامج الدراسية=2، المشاريع القومية=3، استشارات وخدمات مجتمعية=2، برامج ذات مردود مجتمعي أو عضوية لجان ترقيات=2، جمعيات خيرية والمجتمع المدني=2، أعمال إنشائية=2، رئيس معيار=2، عضو بأحد المعايير=1، أنشطة طلابية ومجتمعية وثقافية=2 لكل نشاط، مدير وحدة الجودة بالكلية=3 — بحد أقصى 20",
    },
    "communityActivities.administrativePositions": {
      label: "المناصب الإدارية",
      hint: "رئيس/نائب/مرموق=5، عميد/وكيل=4، رئيس قسم/مدير برنامج=3، بحد أقصى 5",
    },
    "communityActivities.total": {
      label: "إجمالي الأنشطة الإدارية والمجتمعية",
      hint: "الأنشطة المجتمعية + المناصب الإدارية، بحد أقصى 25",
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

  
  
  if (Array.isArray(input.councilApproved) || Array.isArray(input.researchScores)) {
    const byId = new Map();
    for (const item of [
      ...(Array.isArray(input.councilApproved) ? input.councilApproved : []),
      ...(Array.isArray(input.researchScores) ? input.researchScores : []),
    ]) {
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
    evaluation.researchScores = [...byId.values()];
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
