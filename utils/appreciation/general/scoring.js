// Ø£Ø¯ÙˆØ§Øª Ø§Ù„Ø¬Ø§Ø¦Ø²Ø© Ø§Ù„ØªÙ‚Ø¯ÙŠØ±ÙŠØ© Ù„Ù„Ù‚Ø·Ø§Ø¹ Ø§Ù„Ø¹Ø§Ù…: configØŒ clampØŒ normalizeEvaluation.
const config = {
  key: "appreciation",
  prizeTitle: "Ø¬Ø§Ø¦Ø²Ø© Ø§Ù„Ø¬Ø§Ù…Ø¹Ø© Ø§Ù„ØªÙ‚Ø¯ÙŠØ±ÙŠØ©",
  sectorTitle: "Ø§Ù„Ø¹Ù„ÙˆÙ… ÙˆØ§Ù„Ø¨Ø­Ø« Ø§Ù„Ø¹Ù„Ù…Ù‰ Ø§Ù„ØªØ·Ø¨ÙŠÙ‚Ù‰",
  limits: {
    
    scipScore: { total: 40, hindexScore: 25, citationsScore: 15 },
    
    scientificActivity: {
      total: 40,
      awardsGrantsPatents: 5,
      scientificBodyMembership: 5,
      conferenceParticipation: 5,
      thesisSupervision: 5,
      publishedWorks: 5,
      reviewActivities: 5,
      fundedResearch: 10,
    },
    
    communityActivity: {
      total: 20,
      communityActivitySub: 15,
      administrativePositions: 5,
    },
    finalScore: 100,
  },

  
  scipItems: [
    { key: "hindexScore", max: 25 },
    { key: "citationsScore", max: 15 },
  ],
  activityItems: [
    { key: "awardsGrantsPatents", max: 5 },
    { key: "scientificBodyMembership", max: 5 },
    { key: "conferenceParticipation", max: 5 },
    { key: "thesisSupervision", max: 5 },
    { key: "publishedWorks", max: 5 },
    { key: "reviewActivities", max: 5 },
    { key: "fundedResearch", max: 10 },
  ],
  communityItems: [
    { key: "communityActivitySub", max: 15 },
    { key: "administrativePositions", max: 5 },
  ],
  enums: {
    publicationScopes: ["international", "local", "chapter", "review"],
  },

  scoreInfo: {
    "scipScore.total": {
      label: "Ø¥Ø¬Ù…Ø§Ù„ÙŠ Ø§Ù„Ù†Ø´Ø± Ø§Ù„Ø¹Ù„Ù…ÙŠ Ø§Ù„Ø¯ÙˆÙ„ÙŠ",
      hint: "H-index + Ø§Ù„Ø§Ø³ØªØ´Ù‡Ø§Ø¯Ø§ØªØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 40",
    },
    "scipScore.hindexScore": {
      label: "Ø¹Ø¯Ø¯ H-index",
      hint: "Ø¯Ø±Ø¬Ø© ÙˆØ§Ø­Ø¯Ø© Ù„ÙƒÙ„ H-indexØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 25 Ø¯Ø±Ø¬Ø©",
    },
    "scipScore.citationsScore": {
      label: "Ù…Ø¹Ø¯Ù„ Ø¹Ø¯Ø¯ Ø§Ù„Ø§Ø³ØªØ´Ù‡Ø§Ø¯Ø§Øª Citations",
      hint: "Ø¯Ø±Ø¬Ø© ÙˆØ§Ø­Ø¯Ø© Ù„ÙƒÙ„ 100 Ø§Ø³ØªØ´Ù‡Ø§Ø¯ CitationsØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 15 Ø¯Ø±Ø¬Ø©",
    },
    "scientificActivity.total": {
      label: "Ø¥Ø¬Ù…Ø§Ù„ÙŠ Ø§Ù„Ø£Ù†Ø´Ø·Ø© Ø§Ù„Ø¹Ù„Ù…ÙŠØ©",
      hint: "Ù…Ø¬Ù…ÙˆØ¹ Ø¨Ù†ÙˆØ¯ Ø§Ù„Ù†Ø´Ø§Ø·ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 40",
    },
    "scientificActivity.awardsGrantsPatents": {
      label: "Ø§Ù„Ø¬ÙˆØ§Ø¦Ø² ÙˆØ§Ù„Ù…Ù†Ø­ ÙˆØ¨Ø±Ø§Ø¡Ø§Øª Ø§Ù„Ø§Ø®ØªØ±Ø§Ø¹",
      hint: "Ø¹Ø§Ù„Ù…ÙŠ=2ØŒ Ø¥Ù‚Ù„ÙŠÙ…ÙŠ=1ØŒ Ù…Ø­Ù„ÙŠ=0.5Ø› Ø¬ÙˆØ§Ø¦Ø² Ø§Ù„Ù†Ø´Ø± Ø§Ù„Ø¬Ø§Ù…Ø¹ÙŠØ© Ù„Ø§ ØªÙØ­ØªØ³Ø¨ØŒ ÙˆØ¨Ø±Ø§Ø¡Ø§Øª Ø§Ù„Ø§Ø®ØªØ±Ø§Ø¹ Ø¨ØºÙŠØ± Ø¬Ù‡Ø© Ø¥ØµØ¯Ø§Ø± Ù…Ø³ØªØ¨Ø¹Ø¯Ø©ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 5",
    },
    "scientificActivity.scientificBodyMembership": {
      label: "Ø§Ù„Ø§Ù†Ø¶Ù…Ø§Ù… Ù„Ù‡ÙŠØ¦Ø§Øª Ø§Ù„Ù†Ø´Ø± Ø§Ù„Ø¯ÙˆÙ„ÙŠØ© Ø£Ùˆ Ø¹Ø¶ÙˆÙŠØ© Ø§Ù„Ø¬Ù…Ø¹ÙŠØ§Øª Ø§Ù„Ø¹Ù„Ù…ÙŠØ© Ø§Ù„Ù…ØªØ®ØµØµØ©",
      hint: "Ù‡ÙŠØ¦Ø© ØªØ­Ø±ÙŠØ± Ù…Ø¬Ù„Ø© Ø¯ÙˆÙ„ÙŠØ© Ù…ÙÙ‡Ø±Ø³Ø© ÙÙŠ Scopus/WoS=1ØŒ Ø¹Ø¶ÙˆÙŠØ© Ø¬Ù…Ø¹ÙŠØ© Ø¹Ù„Ù…ÙŠØ© Ù…ØªØ®ØµØµØ©=1ØŒ Ù‡ÙŠØ¦Ø© ØªØ­Ø±ÙŠØ± Ù…Ø¬Ù„Ø© Ù…Ø­Ù„ÙŠØ©=0.5ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 5",
    },
    "scientificActivity.conferenceParticipation": {
      label: "Ø§Ù„Ù…Ø´Ø§Ø±ÙƒØ© ÙÙŠ Ø§Ù„Ù…Ø¤ØªÙ…Ø±Ø§Øª Ø§Ù„Ø¯ÙˆÙ„ÙŠØ© ÙˆÙˆØ±Ø´ Ø§Ù„Ø¹Ù…Ù„",
      hint: "Ø­Ø¶ÙˆØ± Ù…Ø¤ØªÙ…Ø± Ø¯ÙˆÙ„ÙŠ=1ØŒ Ø­Ø¶ÙˆØ± Ù…Ø¤ØªÙ…Ø± Ù…Ø­Ù„ÙŠ=0.5ØŒ ØªÙ†Ø¸ÙŠÙ… Ù…Ø¤ØªÙ…Ø± Ø£Ùˆ ÙˆØ±Ø´Ø© Ø¹Ù…Ù„ Ø£Ùˆ Ø±Ø¦Ø§Ø³Ø© Ø¬Ù„Ø³Ø§Øª=0.5ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 5",
    },
    "scientificActivity.thesisSupervision": {
      label: "Ø§Ù„Ø¥Ø´Ø±Ø§Ù Ø¹Ù„Ù‰ Ø§Ù„Ø±Ø³Ø§Ø¦Ù„ Ø§Ù„Ø¹Ù„Ù…ÙŠØ©",
      hint: "Ø¯Ø±Ø¬Ø© ÙˆØ§Ø­Ø¯Ø© Ù„ÙƒÙ„ 3 Ø±Ø³Ø§Ø¦Ù„ Ù…Ø§Ø¬Ø³ØªÙŠØ± Ø£Ùˆ Ø¯ÙƒØªÙˆØ±Ø§Ù‡ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 5",
    },
    "scientificActivity.publishedWorks": {
      label: "Ù…Ø¤Ù„ÙØ§Øª Ø¹Ù„Ù…ÙŠØ© Ù†Ø´Ø±ØªÙ‡Ø§ Ø¯ÙˆØ± Ù†Ø´Ø± Ø¯ÙˆÙ„ÙŠØ©",
      hint: "ÙƒØªØ§Ø¨ Ø¯ÙˆÙ„ÙŠ=2ØŒ ÙƒØªØ§Ø¨ Ù…Ø­Ù„ÙŠ=1ØŒ ÙØµÙ„ Ù…Ù† ÙƒØªØ§Ø¨=0.5ØŒ ÙˆØ±Ù‚Ø© Ù…Ø±Ø§Ø¬Ø¹Ø©=0.5ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 5",
    },
    "scientificActivity.reviewActivities": {
      label: "Ø§Ù„ØªØ­ÙƒÙŠÙ… Ø§Ù„Ø¹Ù„Ù…ÙŠ Ù„Ù„Ù…Ø¬Ù„Ø§Øª Ø§Ù„Ù…ØªØ®ØµØµØ© ÙˆØ§Ù„ØªØ­ÙƒÙŠÙ… Ø§Ù„Ø®Ø§Ø±Ø¬ÙŠ Ù„Ù„Ø±Ø³Ø§Ø¦Ù„ ÙˆØ§Ù„ÙƒØªØ¨ ÙˆÙ„Ø¬Ø§Ù† Ø§Ù„ØªØ±Ù‚ÙŠØ§Øª",
      hint: "0.5 Ù„ÙƒÙ„ Ù…Ø¬Ù„Ø© Ù…ÙÙ‡Ø±Ø³Ø© ÙÙŠ Scopus/WoSØŒ Ùˆ0.5 Ù„ÙƒÙ„ Ø±Ø³Ø§Ù„Ø© Ø£Ùˆ ÙƒØªØ§Ø¨ Ø£Ùˆ Ù„Ø¬Ù†Ø© Ø¹Ù„Ù…ÙŠØ©ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 5",
    },
    "scientificActivity.fundedResearch": {
      label: "Ø§Ù„Ø­ØµÙˆÙ„ Ø¹Ù„Ù‰ Ù…Ù†Ø­ Ø§Ù„Ù…Ø´Ø±ÙˆØ¹Ø§Øª Ø§Ù„Ø¨Ø­Ø«ÙŠØ© Ø§Ù„Ù…Ù…ÙˆÙ„Ø© Ø£Ùˆ Ø¥Ù†Ø´Ø§Ø¡ Ø§Ù„Ù…Ø¹Ø§Ù…Ù„ ÙˆØ§Ù„Ù…Ø±Ø§ÙƒØ² Ø§Ù„Ø¨Ø­Ø«ÙŠØ©",
      hint: "Ø¨Ø§Ø­Ø« Ø±Ø¦ÙŠØ³ÙŠ Ù„Ù…Ø´Ø±ÙˆØ¹ Ù…Ù…ÙˆÙ„ Ù…Ù† Ø£ÙƒØ§Ø¯ÙŠÙ…ÙŠØ© Ø§Ù„Ø¨Ø­Ø« Ø§Ù„Ø¹Ù„Ù…ÙŠ Ø£Ùˆ Ø¬Ù‡Ø© Ø¯ÙˆÙ„ÙŠØ©=1.5ØŒ Ø¨Ø§Ø­Ø« Ù…Ø´Ø§Ø±Ùƒ=1ØŒ Ù…Ø´Ø±ÙˆØ¹ Ù…Ù…ÙˆÙ„ Ù…Ù† Ø§Ù„Ø¬Ø§Ù…Ø¹Ø©=0.5ØŒ Ø¥Ù†Ø´Ø§Ø¡ Ù…Ø¹Ù…Ù„ ØªØ®ØµØµÙŠ Ø£Ùˆ Ù…Ø±ÙƒØ² Ø¨Ø­Ø«ÙŠ=2ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 10",
    },
    "communityActivity.total": {
      label: "Ø¥Ø¬Ù…Ø§Ù„ÙŠ Ø§Ù„Ø£Ù†Ø´Ø·Ø© Ø§Ù„Ø¥Ø¯Ø§Ø±ÙŠØ© ÙˆØ§Ù„Ù…Ø¬ØªÙ…Ø¹ÙŠØ©",
      hint: "Ø§Ù„Ø£Ù†Ø´Ø·Ø© + Ø§Ù„Ù…Ù†Ø§ØµØ¨ Ø§Ù„Ø¥Ø¯Ø§Ø±ÙŠØ©ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 20",
    },
    "communityActivity.communityActivitySub": {
      label: "Ø§Ù„Ø£Ù†Ø´Ø·Ø© Ø§Ù„Ø¥Ø¯Ø§Ø±ÙŠØ© ÙˆØ§Ù„Ù…Ø¬ØªÙ…Ø¹ÙŠØ©",
      hint: "Ø¯Ø±Ø¬Ø© ÙˆØ§Ø­Ø¯Ø© Ø¹Ù† ÙƒÙ„ Ù†Ø´Ø§Ø· Ù…Ø®ØªÙ„ÙØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 15",
    },
    "communityActivity.administrativePositions": {
      label: "Ø§Ù„Ù…Ù†Ø§ØµØ¨ Ø§Ù„Ø¥Ø¯Ø§Ø±ÙŠØ©",
      hint: "Ø±Ø¦ÙŠØ³ Ø¬Ø§Ù…Ø¹Ø©/Ù†Ø§Ø¦Ø¨ Ø±Ø¦ÙŠØ³ Ø¬Ø§Ù…Ø¹Ø©/Ù…Ù†Ø§ØµØ¨ Ù…Ø±Ù…ÙˆÙ‚Ø© Ø®Ø§Ø±Ø¬ Ø§Ù„Ø¬Ø§Ù…Ø¹Ø©=5ØŒ Ø¹Ù…ÙŠØ¯ ÙƒÙ„ÙŠØ©/ÙˆÙƒÙŠÙ„ ÙƒÙ„ÙŠØ©=4ØŒ Ø±Ø¦ÙŠØ³ Ù‚Ø³Ù…/Ù…Ø¯ÙŠØ± Ø¨Ø±Ù†Ø§Ù…Ø¬ Ø£ÙƒØ§Ø¯ÙŠÙ…ÙŠ=3ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 5",
    },
    finalScore: {
      label: "Ø§Ù„Ø¯Ø±Ø¬Ø© Ø§Ù„Ù†Ù‡Ø§Ø¦ÙŠØ©",
      hint: "Ù…Ø¬Ù…ÙˆØ¹ ÙƒÙ„ Ø§Ù„Ø£Ù‚Ø³Ø§Ù…ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 100",
    },
  },
};


const assertTotals = () => {
  const L = config.limits;
  const scipSum = config.scipItems.reduce((sum, item) => sum + item.max, 0);
  if (scipSum !== L.scipScore.total) {
    throw new Error(
      `[scoringConfig.general] Ø¨Ù†ÙˆØ¯ Ø§Ù„Ù†Ø´Ø± Ø§Ù„Ø¹Ù„Ù…ÙŠ ${scipSum} Ù„Ø§ ØªØ³Ø§ÙˆÙŠ ${L.scipScore.total}`,
    );
  }
  const activitySum = config.activityItems.reduce((sum, item) => sum + item.max, 0);
  if (activitySum !== L.scientificActivity.total) {
    throw new Error(
      `[scoringConfig.general] Ø¨Ù†ÙˆØ¯ Ø§Ù„Ø£Ù†Ø´Ø·Ø© Ø§Ù„Ø¹Ù„Ù…ÙŠØ© ${activitySum} Ù„Ø§ ØªØ³Ø§ÙˆÙŠ ${L.scientificActivity.total}`,
    );
  }
  const communitySum = config.communityItems.reduce((sum, item) => sum + item.max, 0);
  if (communitySum !== L.communityActivity.total) {
    throw new Error(
      `[scoringConfig.general] Ø¨Ù†ÙˆØ¯ Ø§Ù„Ø£Ù†Ø´Ø·Ø© Ø§Ù„Ø¥Ø¯Ø§Ø±ÙŠØ© ÙˆØ§Ù„Ù…Ø¬ØªÙ…Ø¹ÙŠØ© ${communitySum} Ù„Ø§ ØªØ³Ø§ÙˆÙŠ ${L.communityActivity.total}`,
    );
  }
  const total = L.scipScore.total + L.scientificActivity.total + L.communityActivity.total;
  if (total !== L.finalScore) {
    throw new Error(`[scoringConfig.general] Ù…Ø¬Ù…ÙˆØ¹ Ø§Ù„Ø£Ù‚Ø³Ø§Ù… ${total} Ù„Ø§ ÙŠØ³Ø§ÙˆÙŠ ${L.finalScore}`);
  }
};

assertTotals();

"use strict";





const clamp = (value, max) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return max === undefined ? n : Math.min(n, max);
};

const normalizeEvaluation = (input = {}, application, config) => {
  void application;

  const scipLimits = config.limits.scipScore;
  const hindexScore = clamp(input.scipScore?.hindexScore, scipLimits.hindexScore);
  const citationsScore = clamp(input.scipScore?.citationsScore, scipLimits.citationsScore);
  const evaluation = {
    scipScore: {
      hindexScore,
      citationsScore,
      total: clamp(hindexScore + citationsScore, scipLimits.total),
    },
  };

  const activity = { total: 0 };
  let activitySum = 0;
  for (const item of config.activityItems) {
    const value = clamp(input.scientificActivity?.[item.key], item.max);
    activity[item.key] = value;
    activitySum += value;
  }
  activity.total = clamp(activitySum, config.limits.scientificActivity.total);
  evaluation.scientificActivity = activity;

  const communityLimits = config.limits.communityActivity;
  const communityActivitySub = clamp(
    input.communityActivity?.communityActivitySub,
    communityLimits.communityActivitySub,
  );
  const administrativePositions = clamp(
    input.communityActivity?.administrativePositions,
    communityLimits.administrativePositions,
  );
  evaluation.communityActivity = {
    communityActivitySub,
    administrativePositions,
    total: clamp(communityActivitySub + administrativePositions, communityLimits.total),
  };

  evaluation.finalScore = clamp(
    evaluation.scipScore.total +
      activity.total +
      evaluation.communityActivity.total,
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

module.exports = config;
module.exports.clamp = clamp;
module.exports.normalizeEvaluation = normalizeEvaluation;
module.exports.assertTotals = assertTotals;
