// Ø£Ø¯ÙˆØ§Øª Ø§Ù„Ø¬Ø§Ø¦Ø²Ø© Ø§Ù„ØªØ´Ø¬ÙŠØ¹ÙŠØ© Ù„Ù„Ù‚Ø·Ø§Ø¹ Ø§Ù„Ø¥Ù†Ø³Ø§Ù†ÙŠ: configØŒ clampØŒ normalizeEvaluationØŒ COUNCIL_TABLEØŒ INTERNATIONAL_TABLE.
const config = {
  key: "encouraging",
  prizeTitle: "Ø¬Ø§Ø¦Ø²Ø© Ø§Ù„Ø¬Ø§Ù…Ø¹Ø© Ø§Ù„ØªØ´Ø¬ÙŠØ¹ÙŠØ©",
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
      label: "Ø§Ù„Ù†Ø´Ø± Ø§Ù„Ø¹Ù„Ù…ÙŠ Ø§Ù„Ø¯ÙˆÙ„ÙŠ (Ø£Ø¨Ø­Ø§Ø« Ø§Ù„Ù…Ø¬Ù„Ø³ + Ø§Ù„Ø£Ø¨Ø­Ø§Ø« Ø§Ù„Ø¯ÙˆÙ„ÙŠØ©)",
      hint: "Ø¬Ø¯ÙˆÙ„ Ø£Ø¨Ø­Ø§Ø« Ø§Ù„Ù…Ø¬Ù„Ø³ Ø§Ù„Ø£Ø¹Ù„Ù‰ + Ø¬Ø¯ÙˆÙ„ Ø§Ù„Ø£Ø¨Ø­Ø§Ø« Ø§Ù„Ø¯ÙˆÙ„ÙŠØ© (Ø¯Ø±Ø¬Ø© Ø§Ù„Ø¨Ø­Ø« + Ø¯Ø±Ø¬Ø© Ø¯ÙˆØ± Ø§Ù„Ø¨Ø§Ø­Ø«: ÙˆØ­ÙŠØ¯=2ØŒ Ù…Ø±Ø§Ø³Ù„=1ØŒ Ù…Ø´Ø§Ø±Ùƒ=0)ØŒ Ù„Ø¢Ø®Ø± 5 Ø³Ù†ÙˆØ§ØªØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 45",
    },
    "internationalResearchEvaluationScore.researchTypeScore": {
      label: "Ø£Ø¨Ø­Ø§Ø« Ù…Ù†Ø´ÙˆØ±Ø© ÙÙŠ Ù…Ø¬Ù„Ø§Øª Ø¯ÙˆÙ„ÙŠØ© Ø£Ùˆ Ø£Ù‚Ø³Ø§Ù… Ù…ØªØ®ØµØµØ©",
      hint: "Ù…ÙÙ‡Ø±Ø³Ø© ÙÙŠ Scopus/WOS=3ØŒ ÙØ¦Ø© Ø§Ù„Ù…Ø¬Ù„Ø³ 4-7=2ØŒ ÙØ¦Ø© Ø§Ù„Ù…Ø¬Ù„Ø³ 1-3=1ØŒ Ù„Ø¢Ø®Ø± 5 Ø³Ù†ÙˆØ§ØªØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 12",
    },
    "internationalResearchEvaluationScore.researchRoleScore": {
      label: "Ù†ØµÙ Ø¯Ø±Ø¬Ø© Ù„Ù„Ø¨Ø§Ø­Ø« Ø§Ù„ÙˆØ­ÙŠØ¯ Ø£Ùˆ Ø§Ù„Ø¨Ø§Ø­Ø« Ø§Ù„Ù…Ø±Ø§Ø³Ù„",
      hint: "Ù†ØµÙ Ø¯Ø±Ø¬Ø© Ù„ÙƒÙ„ Ø¨Ø­Ø« ÙŠÙƒÙˆÙ† Ø¯ÙˆØ± Ø§Ù„Ù…ØªÙ‚Ø¯Ù… ÙÙŠÙ‡ Â«ÙˆØ­ÙŠØ¯Â» Ø£Ùˆ Â«Ù…Ø±Ø§Ø³Ù„Â»ØŒ ÙˆØµÙØ± Ù„Ù€Â«Ù…Ø´Ø§Ø±ÙƒÂ»ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 3",
    },
    "internationalResearchEvaluationScore.total": {
      label: "Ø¥Ø¬Ù…Ø§Ù„ÙŠ Ø§Ù„ØªÙ‚ÙŠÙŠÙ… Ø§Ù„Ø¹Ù„Ù…ÙŠ Ù„Ù„Ø¨Ø­ÙˆØ« Ø§Ù„Ø¯ÙˆÙ„ÙŠØ©",
      hint: "Ù†ÙˆØ¹ Ø§Ù„Ø¨Ø­Ø« + Ø£ÙˆÙ„ ÙˆÙ…Ø±Ø§Ø³Ù„ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 15",
    },
    "scientificActivity.awardsGrantsPatents": {
      label: "Ø§Ù„Ø¬ÙˆØ§Ø¦Ø² ÙˆØ§Ù„Ù…Ù†Ø­ ÙˆØ¨Ø±Ø§Ø¡Ø§Øª Ø§Ù„Ø§Ø®ØªØ±Ø§Ø¹",
      hint: "Ø¯ÙˆÙ„ÙŠ=2ØŒ Ø¥Ù‚Ù„ÙŠÙ…ÙŠ=1ØŒ Ù…Ø­Ù„ÙŠ=0.5 (Ù„Ø§ ØªÙØ­ØªØ³Ø¨ Ø¬ÙˆØ§Ø¦Ø² Ø§Ù„Ø¬Ø§Ù…Ø¹Ø© Ù„Ù„Ù†Ø´Ø± Ø§Ù„Ø¹Ù„Ù…ÙŠ)ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 5",
    },
    "scientificActivity.scientificBodyMembership": {
      label: "Ø§Ù„Ø§Ù†ØªÙ…Ø§Ø¡ Ù„Ù‡ÙŠØ¦Ø§Øª Ø§Ù„Ù†Ø´Ø± Ø§Ù„Ø¯ÙˆÙ„ÙŠØ© ÙˆØ§Ù„Ø¬Ù…Ø¹ÙŠØ§Øª Ø§Ù„Ø¹Ù„Ù…ÙŠØ© Ø§Ù„Ù…ØªØ®ØµØµØ©",
      hint: "Ù‡ÙŠØ¦Ø© ØªØ­Ø±ÙŠØ± Ù…Ø¬Ù„Ø© Ø¯ÙˆÙ„ÙŠØ© Ù…ÙÙ‡Ø±Ø³Ø© Scopus/WOS=1ØŒ Ø¬Ù…Ø¹ÙŠØ© Ø¹Ù„Ù…ÙŠØ© Ù…ØªØ®ØµØµØ©=0.5ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 5",
    },
    "scientificActivity.conferenceParticipation": {
      label: "Ø§Ù„Ù…Ø´Ø§Ø±ÙƒØ© ÙÙŠ Ø§Ù„Ù…Ø¤ØªÙ…Ø±Ø§Øª Ø§Ù„Ø¯ÙˆÙ„ÙŠØ© Ø£Ùˆ ÙˆØ±Ø´ Ø§Ù„Ø¹Ù…Ù„ ÙˆØ§Ù„ØªÙ‚Ø¯ÙŠÙ… Ù„Ù„Ø¬Ø§Ø¦Ø²Ø©",
      hint: "Ù…Ø¤ØªÙ…Ø± Ø¯ÙˆÙ„ÙŠ Ø¨Ø¥Ù„Ù‚Ø§Ø¡ Ø¨Ø­Ø«=1ØŒ Ù…Ø­Ù„ÙŠ Ø¨Ø¥Ù„Ù‚Ø§Ø¡ Ø¨Ø­Ø«=0.5ØŒ ØªÙ†Ø¸ÙŠÙ… Ù…Ø¤ØªÙ…Ø±/ÙˆØ±Ø´Ø© Ø£Ùˆ Ø±Ø¦Ø§Ø³Ø© Ø¬Ù„Ø³Ø§Øª=0.5ØŒ Ø§Ù„Ù…Ø¹Ø§Ø±Ø¶ Ø§Ù„ÙÙ†ÙŠØ©=0.5ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 10",
    },
    "scientificActivity.publishedWorks_reviewActivities_thesisSupervision": {
      label: "Ø§Ù„Ø¥Ø´Ø±Ø§Ù Ø¹Ù„Ù‰ Ø§Ù„Ø±Ø³Ø§Ø¦Ù„ Ø§Ù„Ø¹Ù„Ù…ÙŠØ© - Ù…Ø¤Ù„ÙØ§Øª Ø¹Ù„Ù…ÙŠØ© Ù…Ù†Ø´ÙˆØ±Ø© ÙÙŠ Ø¯ÙˆØ± Ù†Ø´Ø± Ø¯ÙˆÙ„ÙŠ - Ø§Ù„ØªØ­ÙƒÙŠÙ… ÙÙŠ Ø§Ù„Ù…Ø¬Ù„Ø§Øª Ø§Ù„Ø¹Ù„Ù…ÙŠØ©",
      hint: "Ø±Ø³Ø§Ù„Ø© Ù…Ø§Ø¬Ø³ØªÙŠØ±/Ø¯ÙƒØªÙˆØ±Ø§Ù‡=1ØŒ ÙƒØªØ§Ø¨ Ø¯ÙˆÙ„ÙŠ=2ØŒ Ù…Ø­Ù„ÙŠ=1ØŒ ÙØµÙ„=1Ø› ØªØ­ÙƒÙŠÙ… Ù…Ø¬Ù„Ø© Ø¯ÙˆÙ„ÙŠØ© Scopus/WOS=1ØŒ Ù…Ø¬Ù„Ø© Ù…Ø­Ù„ÙŠØ© Ù…ØªØ®ØµØµØ©=0.5ØŒ Ø±Ø³Ø§Ù„Ø© Ø£Ùˆ ÙƒØªØ§Ø¨=0.5ØŒ Ù„Ø¬Ø§Ù† ØªØ±Ù‚ÙŠØ§Øª=1Ø› ØªØ­Ù‚ÙŠÙ‚ ÙˆØªØ±Ø¬Ù…Ø© ÙƒØªØ¨=3Ø› Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 10",
    },
    "scientificActivity.fundedResearch": {
      label: "Ø§Ù„Ù…Ø´Ø±ÙˆØ¹Ø§Øª Ø§Ù„Ø¨Ø­Ø«ÙŠØ© Ø§Ù„Ù…Ù…ÙˆÙ„Ø© â€” Ø¥Ù†Ø´Ø§Ø¡ Ù…Ø±Ø§ÙƒØ² ÙˆØ¹Ù…Ù„ÙŠØ§Øª Ø¨Ø­Ø«ÙŠØ© Ø¨Ø§Ù„Ø¬Ø§Ù…Ø¹Ø©",
      hint: "Ø¨Ø§Ø­Ø« Ø±Ø¦ÙŠØ³ÙŠ (Ø£ÙƒØ§Ø¯ÙŠÙ…ÙŠØ© Ø§Ù„Ø¨Ø­Ø« Ø£Ùˆ ØªÙ…ÙˆÙŠÙ„ Ø¯ÙˆÙ„ÙŠ)=2ØŒ Ø¨Ø§Ø­Ø« Ù…Ø´Ø§Ø±Ùƒ=1ØŒ Ù…Ø´Ø§Ø±ÙƒØ© ÙÙŠ Ù…Ø´Ø±ÙˆØ¹ Ø¬Ø§Ù…Ø¹ÙŠ=0.5ØŒ Ø¥Ù†Ø´Ø§Ø¡ Ù…Ø±ÙƒØ²/Ù…Ø¹Ù…Ù„ Ø¨Ø­Ø«ÙŠ=2ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 5",
    },
    "scientificActivity.communityActivities": {
      label: "Ø§Ù„Ù…Ø´Ø§Ø±ÙƒØ© ÙÙŠ Ø¥Ø¹Ø¯Ø§Ø¯ ÙˆØªÙ†ÙÙŠØ° Ø§Ù„Ø¨Ø±Ø§Ù…Ø¬ Ø§Ù„Ø¯Ø±Ø§Ø³ÙŠØ© - Ø§Ù„Ù…Ø´Ø§Ø±ÙƒØ© ÙÙŠ Ø§Ù„Ù…Ø´Ø±ÙˆØ¹Ø§Øª Ø§Ù„Ù‚ÙˆÙ…ÙŠØ© - Ø¹Ø¶ÙˆÙŠØ© Ù„Ø¬Ø§Ù† Ø¹Ù„Ù…ÙŠØ© Ø¨Ø§Ù„Ø¬Ø§Ù…Ø¹Ø© Ø£Ùˆ Ø®Ø§Ø±Ø¬Ù‡Ø§ - Ø§Ø³ØªØ´Ø§Ø±Ø§Øª ÙˆØ®Ø¯Ù…Ø§Øª Ù…Ø¬ØªÙ…Ø¹ÙŠØ© - Ø§Ù„Ø§Ø´ØªØ±Ø§Ùƒ ÙÙŠ Ø¬Ù…Ø¹ÙŠØ§Øª Ø®ÙŠØ±ÙŠØ© ÙˆÙ…Ù†Ø¸Ù…Ø§Øª Ø§Ù„Ù…Ø¬ØªÙ…Ø¹ Ø§Ù„Ù…Ø¯Ù†ÙŠ - Ø§Ù„Ù…Ø´Ø§Ø±ÙƒØ© ÙÙŠ Ø£Ø¹Ù…Ø§Ù„ Ø§Ù„Ø¬ÙˆØ¯Ø© - Ø§Ù„Ø£Ù†Ø´Ø·Ø© Ø§Ù„Ø·Ù„Ø§Ø¨ÙŠØ© ÙˆØ§Ù„Ù…Ø¬ØªÙ…Ø¹ÙŠØ©",
      hint: "Ø¨Ø±Ø§Ù…Ø¬ Ø¯Ø±Ø§Ø³ÙŠØ©=2ØŒ Ù…Ø´Ø±ÙˆØ¹Ø§Øª Ù‚ÙˆÙ…ÙŠØ©=3ØŒ Ø§Ø³ØªØ´Ø§Ø±Ø§Øª ÙˆØ®Ø¯Ù…Ø§Øª=2ØŒ Ø¨Ø±Ø§Ù…Ø¬ Ø¨Ù…Ø±Ø¯ÙˆØ¯ Ù…Ø¬ØªÙ…Ø¹ÙŠ=2ØŒ Ø¬Ù…Ø¹ÙŠØ§Øª Ø£Ù‡Ù„ÙŠØ©=2ØŒ Ø£Ø¹Ù…Ø§Ù„ Ø¥Ù†Ø´Ø§Ø¦ÙŠØ©=2ØŒ Ù…Ø¯ÙŠØ± ÙˆØ­Ø¯Ø© Ø¬ÙˆØ¯Ø©=3ØŒ Ø±Ø¦ÙŠØ³ Ù…Ø¹ÙŠØ§Ø±=2ØŒ Ø¹Ø¶Ùˆ Ù…Ø¹ÙŠØ§Ø±=1ØŒ Ø£Ù†Ø´Ø·Ø© Ø·Ù„Ø§Ø¨ÙŠØ©=2Ø› Ù…Ù†Ø§ØµØ¨: Ø±Ø¦ÙŠØ³ Ø¬Ø§Ù…Ø¹Ø©/Ù†Ø§Ø¦Ø¨/Ù…Ø±Ù…ÙˆÙ‚Ø©=5ØŒ Ø¹Ù…ÙŠØ¯/ÙˆÙƒÙŠÙ„=4ØŒ Ø±Ø¦ÙŠØ³ Ù‚Ø³Ù…/Ù…Ø¯ÙŠØ± Ø¨Ø±Ù†Ø§Ù…Ø¬=3Ø› Ø¨Ù†ÙˆØ¯ Ø¨Ù„Ø§ ÙˆØ²Ù† (Ù‚ÙˆØ§ÙÙ„/Ù„Ø¬Ø§Ù† Ø¹Ù„Ù…ÙŠØ©/Ø£Ù†Ø´Ø·Ø© Ø¬Ø§Ù…Ø¹ÙŠØ©)=0Ø› Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 5",
    },
    "scientificActivity.total": {
      label: "Ø¥Ø¬Ù…Ø§Ù„ÙŠ Ø§Ù„Ù†Ø´Ø§Ø· Ø§Ù„Ø¹Ù„Ù…ÙŠ ÙˆØ§Ù„Ù…Ø¬ØªÙ…Ø¹ÙŠ",
      hint: "Ù…Ø¬Ù…ÙˆØ¹ Ø¨Ù†ÙˆØ¯ Ø§Ù„Ù†Ø´Ø§Ø·ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 40",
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
