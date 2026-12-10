// Ø£Ø¯ÙˆØ§Øª Ø§Ù„Ø¬Ø§Ø¦Ø²Ø© Ø§Ù„ØªÙ‚Ø¯ÙŠØ±ÙŠØ© Ù„Ù„Ù‚Ø·Ø§Ø¹ Ø§Ù„Ø¥Ù†Ø³Ø§Ù†ÙŠ: configØŒ clampØŒ normalizeEvaluationØŒ COUNCIL_TABLEØŒ INTERNATIONAL_TABLE.
const config = {
  key: "appreciation",
  prizeTitle: "Ø¬Ø§Ø¦Ø²Ø© Ø§Ù„Ø¬Ø§Ù…Ø¹Ø© Ø§Ù„ØªÙ‚Ø¯ÙŠØ±ÙŠØ©",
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
      label: "Ø§Ù„Ù†Ø´Ø± Ø§Ù„Ø¹Ù„Ù…ÙŠ Ø§Ù„Ø¯ÙˆÙ„ÙŠ (Ø£Ø¨Ø­Ø§Ø« Ø§Ù„Ù…Ø¬Ù„Ø³ + Ø§Ù„Ø£Ø¨Ø­Ø§Ø« Ø§Ù„Ø¯ÙˆÙ„ÙŠØ©)",
      hint: "Ø¬Ø¯ÙˆÙ„ Ø£Ø¨Ø­Ø§Ø« Ø§Ù„Ù…Ø¬Ù„Ø³ Ø§Ù„Ø£Ø¹Ù„Ù‰ + Ø¬Ø¯ÙˆÙ„ Ø§Ù„Ø£Ø¨Ø­Ø§Ø« Ø§Ù„Ø¯ÙˆÙ„ÙŠØ© (Ø¯Ø±Ø¬Ø© Ø§Ù„Ø¨Ø­Ø« + Ø¯Ø±Ø¬Ø© Ø¯ÙˆØ± Ø§Ù„Ø¨Ø§Ø­Ø«: ÙˆØ­ÙŠØ¯=2ØŒ Ù…Ø±Ø§Ø³Ù„=1ØŒ Ù…Ø´Ø§Ø±Ùƒ=0)ØŒ Ù„Ø¢Ø®Ø± 5 Ø³Ù†ÙˆØ§ØªØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 40",
    },
    "scientificActivity.awardsGrantsPatents": {
      label: "Ø§Ù„Ø¬ÙˆØ§Ø¦Ø² ÙˆØ§Ù„Ù…Ù†Ø­ ÙˆØ¨Ø±Ø§Ø¡Ø§Øª Ø§Ù„Ø§Ø®ØªØ±Ø§Ø¹",
      hint: "Ø¹Ø§Ù„Ù…ÙŠ=2ØŒ Ù…Ø­Ù„ÙŠ=0.5ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 5",
    },
    "scientificActivity.scientificBodyMembership": {
      label: "Ø§Ù„Ø§Ù†Ø¶Ù…Ø§Ù… Ù„Ù‡ÙŠØ¦Ø§Øª Ø§Ù„Ù†Ø´Ø± Ø£Ùˆ Ø¹Ø¶ÙˆÙŠØ© Ø§Ù„Ø¬Ù…Ø¹ÙŠØ§Øª Ø§Ù„Ø¹Ù„Ù…ÙŠØ© Ø§Ù„Ù…ØªØ®ØµØµØ©",
      hint: "Ù‡ÙŠØ¦Ø© ØªØ­Ø±ÙŠØ± Ù…Ø¬Ù„Ø© Ø¯ÙˆÙ„ÙŠØ© ÙÙŠ Scopus/WOS=1ØŒ Ø¬Ù…Ø¹ÙŠØ© Ø¹Ù„Ù…ÙŠØ© Ù…ØªØ®ØµØµØ©=0.5ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 5",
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
      label: "Ø¥Ø¬Ù…Ø§Ù„ÙŠ Ø§Ù„Ø£Ù†Ø´Ø·Ø© Ø§Ù„Ø¹Ù„Ù…ÙŠØ© ÙˆØ§Ù„Ù…Ø¬ØªÙ…Ø¹ÙŠØ©",
      hint: "Ù…Ø¬Ù…ÙˆØ¹ Ø¨Ù†ÙˆØ¯ Ø§Ù„Ù†Ø´Ø§Ø·ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 35",
    },
    "communityActivities.communityActivitiesSub": {
      label: "الأنشطة المجتمعية",
      hint: "إعداد وتنفيذ البرامج الدراسية=2، المشاريع القومية=3، استشارات وخدمات مجتمعية=2، برامج ذات مردود مجتمعي أو عضوية لجان ترقيات=2، جمعيات خيرية والمجتمع المدني=2، أعمال إنشائية=2، رئيس معيار=2، عضو بأحد المعايير=1، أنشطة طلابية ومجتمعية وثقافية=2 لكل نشاط، مدير وحدة الجودة بالكلية=3 — بحد أقصى 20",
    },
    "communityActivities.administrativePositions": {
      label: "Ø§Ù„Ù…Ù†Ø§ØµØ¨ Ø§Ù„Ø¥Ø¯Ø§Ø±ÙŠØ©",
      hint: "Ø±Ø¦ÙŠØ³/Ù†Ø§Ø¦Ø¨/Ù…Ø±Ù…ÙˆÙ‚=5ØŒ Ø¹Ù…ÙŠØ¯/ÙˆÙƒÙŠÙ„=4ØŒ Ø±Ø¦ÙŠØ³ Ù‚Ø³Ù…/Ù…Ø¯ÙŠØ± Ø¨Ø±Ù†Ø§Ù…Ø¬=3ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 5",
    },
    "communityActivities.total": {
      label: "Ø¥Ø¬Ù…Ø§Ù„ÙŠ Ø§Ù„Ø£Ù†Ø´Ø·Ø© Ø§Ù„Ø¥Ø¯Ø§Ø±ÙŠØ© ÙˆØ§Ù„Ù…Ø¬ØªÙ…Ø¹ÙŠØ©",
      hint: "Ø§Ù„Ø£Ù†Ø´Ø·Ø© Ø§Ù„Ù…Ø¬ØªÙ…Ø¹ÙŠØ© + Ø§Ù„Ù…Ù†Ø§ØµØ¨ Ø§Ù„Ø¥Ø¯Ø§Ø±ÙŠØ©ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 25",
    },
    finalScore: {
      label: "Ø§Ù„Ø¯Ø±Ø¬Ø© Ø§Ù„Ù†Ù‡Ø§Ø¦ÙŠØ©",
      hint: "Ù…Ø¬Ù…ÙˆØ¹ ÙƒÙ„ Ø§Ù„Ø£Ù‚Ø³Ø§Ù…ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 100",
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
    "ÙˆØ­ÙŠØ¯": { true: 7, false: 6 },
    "Ù…Ø±Ø§Ø³Ù„": { true: 6, false: 5 },
    "Ù…Ø´Ø§Ø±Ùƒ": { true: 5, false: 4 },
  },
  q2: {
    "ÙˆØ­ÙŠØ¯": { true: 6, false: 5 },
    "Ù…Ø±Ø§Ø³Ù„": { true: 5, false: 4 },
    "Ù…Ø´Ø§Ø±Ùƒ": { true: 4, false: 3 },
  },
  q3: {
    "ÙˆØ­ÙŠØ¯": { true: 5, false: 4 },
    "Ù…Ø±Ø§Ø³Ù„": { true: 4, false: 3 },
    "Ù…Ø´Ø§Ø±Ùƒ": { true: 3, false: 2 },
  },
  q4: {
    "ÙˆØ­ÙŠØ¯": { true: 4, false: 3 },
    "Ù…Ø±Ø§Ø³Ù„": { true: 3, false: 2 },
    "Ù…Ø´Ø§Ø±Ùƒ": { true: 2, false: 1 },
  },
};


module.exports = config;
module.exports.clamp = clamp;
module.exports.normalizeEvaluation = normalizeEvaluation;
module.exports.COUNCIL_TABLE = COUNCIL_TABLE;
module.exports.INTERNATIONAL_TABLE = INTERNATIONAL_TABLE;
