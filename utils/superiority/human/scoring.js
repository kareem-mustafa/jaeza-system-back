// Ø£Ø¯ÙˆØ§Øª Ø§Ù„Ø¬Ø§Ø¦Ø²Ø© Ø§Ù„ØªÙÙˆÙ‚ Ù„Ù„Ù‚Ø·Ø§Ø¹ Ø§Ù„Ø¥Ù†Ø³Ø§Ù†ÙŠ: configØŒ clampØŒ normalizeEvaluationØŒ COUNCIL_TABLEØŒ INTERNATIONAL_TABLE.
const config = {
  key: "superiority",
  prizeTitle: "Ø¬Ø§Ø¦Ø²Ø© Ø§Ù„Ø¬Ø§Ù…Ø¹Ø© Ù„Ù„ØªÙÙˆÙ‚",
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
      label: "Ø§Ù„Ù†Ø´Ø± Ø§Ù„Ø¹Ù„Ù…ÙŠ (Ø£Ø¨Ø­Ø§Ø« Ø§Ù„Ù…Ø¬Ù„Ø³ + Ø§Ù„Ø£Ø¨Ø­Ø§Ø« Ø§Ù„Ø¯ÙˆÙ„ÙŠØ©)",
      hint: "Ø£-1 Ø¬Ø¯ÙˆÙ„ Ø£Ø¨Ø­Ø§Ø« Ø§Ù„Ù…Ø¬Ù„Ø³ Ø§Ù„Ø£Ø¹Ù„Ù‰ (Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 20) + Ø£-2 Ø¬Ø¯ÙˆÙ„ Ø§Ù„Ø£Ø¨Ø­Ø§Ø« Ø§Ù„Ø¯ÙˆÙ„ÙŠØ© (Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 35)ØŒ Ù„Ø¢Ø®Ø± 5 Ø³Ù†ÙˆØ§ØªØ› Ø¯Ø±Ø¬Ø© Ø§Ù„Ø¨Ø­Ø« + Ø¯Ø±Ø¬Ø© Ø¯ÙˆØ± Ø§Ù„Ø¨Ø§Ø­Ø«: ÙˆØ­ÙŠØ¯=2ØŒ Ù…Ø±Ø§Ø³Ù„=1ØŒ Ù…Ø´Ø§Ø±Ùƒ=0",
    },
    "scientificActivity.awardsGrantsPatents": {
      label: "Ø§Ù„Ø¬ÙˆØ§Ø¦Ø² ÙˆØ§Ù„Ù…Ù†Ø­ ÙˆØ¨Ø±Ø§Ø¡Ø§Øª Ø§Ù„Ø§Ø®ØªØ±Ø§Ø¹",
      hint: "Ø¹Ø§Ù„Ù…ÙŠ=2ØŒ Ø¥Ù‚Ù„ÙŠÙ…ÙŠ=1ØŒ Ù…Ø­Ù„ÙŠ=0.5ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 7",
    },
    "scientificActivity.scientificBodyMembership": {
      label: "Ø§Ù„Ø§Ù†Ø¶Ù…Ø§Ù… Ù„Ù‡ÙŠØ¦Ø§Øª Ø§Ù„Ù†Ø´Ø± Ø§Ù„Ø¯ÙˆÙ„ÙŠØ© Ø£Ùˆ Ø¹Ø¶ÙˆÙŠØ© Ø§Ù„Ø¬Ù…Ø¹ÙŠØ§Øª Ø§Ù„Ø¹Ù„Ù…ÙŠØ© Ø§Ù„Ù…ØªØ®ØµØµØ©",
      hint: "Ù‡ÙŠØ¦Ø© ØªØ­Ø±ÙŠØ± Ù…Ø¬Ù„Ø© Ø¯ÙˆÙ„ÙŠØ© ÙÙŠ Scopus/WOS=1ØŒ Ø¬Ù…Ø¹ÙŠØ© Ø¹Ù„Ù…ÙŠØ© Ù…ØªØ®ØµØµØ©=0.5ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 7",
    },
    "scientificActivity.conferenceParticipation": {
      label: "Ø§Ù„Ù…Ø´Ø§Ø±ÙƒØ© ÙÙŠ Ø§Ù„Ù…Ø¤ØªÙ…Ø±Ø§Øª Ø§Ù„Ø¯ÙˆÙ„ÙŠØ© ÙˆÙˆØ±Ø´ Ø§Ù„Ø¹Ù…Ù„ ÙˆØ§Ù„Ù…Ø¹Ø§Ø±Ø¶ Ø§Ù„ÙÙ†ÙŠØ©",
      hint: "Ù…Ø¤ØªÙ…Ø± Ø¯ÙˆÙ„ÙŠ Ø¨Ø¥Ù„Ù‚Ø§Ø¡ Ø¨Ø­Ø«=1ØŒ Ù…Ø­Ù„ÙŠ=0.5ØŒ ØªÙ†Ø¸ÙŠÙ…/Ø±Ø¦Ø§Ø³Ø© Ø¬Ù„Ø³Ø§Øª=0.5ØŒ Ø§Ù„Ù…Ø¹Ø§Ø±Ø¶ Ø§Ù„ÙÙ†ÙŠØ©=0.5ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 7",
    },
    "scientificActivity.thesisSupervision": {
      label: "Ø§Ù„Ø¥Ø´Ø±Ø§Ù Ø¹Ù„Ù‰ Ø§Ù„Ø±Ø³Ø§Ø¦Ù„ Ø§Ù„Ø¹Ù„Ù…ÙŠØ©",
      hint: "Ø¯Ø±Ø¬Ø© Ù„ÙƒÙ„ Ø±Ø³Ø§Ù„Ø© Ù…Ø§Ø¬Ø³ØªÙŠØ± Ø£Ùˆ Ø¯ÙƒØªÙˆØ±Ø§Ù‡ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 7",
    },
    "scientificActivity.combinedGroupScore": {
      label:
        "Ù…Ø¤Ù„ÙØ§Øª Ø¹Ù„Ù…ÙŠØ© Ù…Ù†Ø´ÙˆØ±Ø© ÙÙŠ Ø¯ÙˆØ± Ù†Ø´Ø± ÙˆØ¯ÙˆØ±ÙŠØ§Øª - Ø§Ù„ØªØ­ÙƒÙŠÙ… Ø§Ù„Ø®Ø§Ø±Ø¬ÙŠ Ù„Ù„Ø±Ø³Ø§Ø¦Ù„ ÙˆØ§Ù„ÙƒØªØ¨ - Ø§Ù„Ù…Ø´Ø§Ø±ÙƒØ© ÙÙŠ Ø§Ù„Ù…Ø´Ø±ÙˆØ¹Ø§Øª Ø§Ù„Ø¨Ø­Ø«ÙŠØ© Ø§Ù„Ù…Ù…ÙˆÙ„Ø© ÙˆØªØ­Ù‚ÙŠÙ‚ ÙˆØªØ±Ø¬Ù…Ø© Ø§Ù„ÙƒØªØ¨",
      hint: "ÙƒØªØ§Ø¨ Ø¯ÙˆÙ„ÙŠ=2ØŒ Ù…Ø­Ù„ÙŠ=1ØŒ ÙØµÙ„=1Ø› ØªØ­ÙƒÙŠÙ… Ø¯ÙˆÙ„ÙŠ Ø£Ùˆ Ù„Ø¬Ø§Ù† ØªØ±Ù‚ÙŠØ§Øª=1ØŒ ØªØ­ÙƒÙŠÙ… Ù…Ø­Ù„ÙŠ Ø£Ùˆ Ø±Ø³Ø§Ø¦Ù„ Ø£Ùˆ ÙƒØªØ¨=0.5Ø› ØªØ­Ù‚ÙŠÙ‚ ÙˆØªØ±Ø¬Ù…Ø©=3/ÙƒØªØ§Ø¨Ø› Ù…Ø´Ø±ÙˆØ¹ Ù…Ù…ÙˆÙ„=2/1/0.5Ø› Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 7",
    },
    "scientificActivity.block6": {
      label: "Ø§Ù„Ø£Ù†Ø´Ø·Ø© Ø§Ù„Ù…Ø¬ØªÙ…Ø¹ÙŠØ© ÙˆØ§Ù„Ù…Ù†Ø§ØµØ¨ Ø§Ù„Ø¥Ø¯Ø§Ø±ÙŠØ©",
      hint: "Ø¨Ø±Ø§Ù…Ø¬ Ø¯Ø±Ø§Ø³ÙŠØ©=2ØŒ Ù…Ø´Ø§Ø±ÙŠØ¹ Ù‚ÙˆÙ…ÙŠØ©=3ØŒ Ø§Ø³ØªØ´Ø§Ø±Ø§Øª=2ØŒ Ø¨Ø±Ø§Ù…Ø¬ Ø°Ø§Øª Ù…Ø±Ø¯ÙˆØ¯=2ØŒ Ø¬Ù…Ø¹ÙŠØ§Øª Ø®ÙŠØ±ÙŠØ©=2ØŒ Ø£Ø¹Ù…Ø§Ù„ Ø¥Ù†Ø´Ø§Ø¦ÙŠØ©=2ØŒ Ù…Ø¯ÙŠØ± ÙˆØ­Ø¯Ø© Ø¬ÙˆØ¯Ø©=3ØŒ Ø±Ø¦ÙŠØ³ Ù…Ø¹ÙŠØ§Ø±=2ØŒ Ø¹Ø¶Ùˆ Ù…Ø¹ÙŠØ§Ø±=1ØŒ Ø£Ù†Ø´Ø·Ø© Ø·Ù„Ø§Ø¨ÙŠØ© ÙˆÙ…Ø¬ØªÙ…Ø¹ÙŠØ©=2ØŒ Ø±Ø¦ÙŠØ³/Ù†Ø§Ø¦Ø¨/Ù…Ø±Ù…ÙˆÙ‚=5ØŒ Ø¹Ù…ÙŠØ¯/ÙˆÙƒÙŠÙ„=4ØŒ Ø±Ø¦ÙŠØ³ Ù‚Ø³Ù…/Ù…Ø¯ÙŠØ± Ø¨Ø±Ù†Ø§Ù…Ø¬=3ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 10",
    },
    "scientificActivity.total": {
      label: "Ø¥Ø¬Ù…Ø§Ù„ÙŠ Ø§Ù„Ø£Ù†Ø´Ø·Ø© Ø§Ù„Ø¹Ù„Ù…ÙŠØ© ÙˆØ§Ù„Ù…Ø¬ØªÙ…Ø¹ÙŠØ©",
      hint: "Ù…Ø¬Ù…ÙˆØ¹ Ø¨Ù†ÙˆØ¯ Ø§Ù„Ù†Ø´Ø§Ø· Ø§Ù„Ø³ØªØ©ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 45",
    },
    finalScore: {
      label: "Ø§Ù„Ø¯Ø±Ø¬Ø© Ø§Ù„Ù†Ù‡Ø§Ø¦ÙŠØ©",
      hint: "Ù…Ø¬Ù…ÙˆØ¹ Ø£ + Ø¨ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 100",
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
