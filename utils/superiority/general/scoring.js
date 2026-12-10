// Ø£Ø¯ÙˆØ§Øª Ø§Ù„Ø¬Ø§Ø¦Ø²Ø© Ø§Ù„ØªÙÙˆÙ‚ Ù„Ù„Ù‚Ø·Ø§Ø¹ Ø§Ù„Ø¹Ø§Ù…: configØŒ clampØŒ normalizeEvaluation.
const config = {
  key: "superiority",
  prizeTitle: "Ø¬Ø§Ø¦Ø²Ø© Ø§Ù„Ø¬Ø§Ù…Ø¹Ø© Ù„Ù„ØªÙÙˆÙ‚",
  sectorTitle: "Ø§Ù„Ø¹Ù„ÙˆÙ…",

  
  maxResearches: 6,

  limits: {
    
    hindex: 20,
    citations: 15,
    scipScore: 35,
    
    quartile: 24,
    researchRole: 6,
    researchEvaluation: 30,
    
    activity: {
      total: 35,
      awardsGrantsPatents: 6,
      scientificBodyMembership: 4,
      conferenceParticipation: 4,
      thesisSupervision: 4,
      publishedWorks: 3,
      reviewActivities: 3,
      fundedResearch: 6,
      communityActivities: 5,
    },
    finalScore: 100,
  },

  publicationItems: [
    {
      key: "hindexScore",
      max: 20,
      label: "Ø¹Ø¯Ø¯ H-index",
      hint: "Ø¨ÙˆØ§Ù‚Ø¹ Ø¯Ø±Ø¬Ø© Ù„ÙƒÙ„ H-index ÙˆØ§Ø­Ø¯ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 20 Ø¯Ø±Ø¬Ø©",
    },
    {
      key: "citationsScore",
      max: 15,
      label: "Ù…Ø¹Ø¯Ù„ Ø¹Ø¯Ø¯ Ø§Ù„Ø§Ø³ØªØ´Ù‡Ø§Ø¯Ø§Øª Citations",
      hint: "Ø¨ÙˆØ§Ù‚Ø¹ Ø¯Ø±Ø¬Ø© Ù„ÙƒÙ„ 50 Ø§Ø³ØªØ´Ù‡Ø§Ø¯Ù‹Ø§ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 15 Ø¯Ø±Ø¬Ø©",
    },
  ],

  researchItems: [
    {
      key: "quartileScore",
      max: 24,
      label: "ØªØµÙ†ÙŠÙ Ø§Ù„Ù…Ø¬Ù„Ø© Ø­Ø³Ø¨ Ø³Ù†Ø© Ø§Ù„Ù†Ø´Ø± ÙˆÙÙ‚ Ø§Ù„Ø±Ø¨Ø¹ ÙÙŠ Quartile Ù„Ù„Ø¨Ø­Ø« (WOS)",
      hint: "Q1=4ØŒ Q2=3ØŒ Q3=2ØŒ Q4=1ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 24 Ø¯Ø±Ø¬Ø©",
    },
    {
      key: "researchRoleScore",
      max: 6,
      label: "Ù†ØµÙ Ø¯Ø±Ø¬Ø© Ø¥Ø°Ø§ ÙƒØ§Ù† Ø§Ø³Ù… Ø§Ù„Ø¨Ø§Ø­Ø« Ø§Ù„Ø£ÙˆÙ„ ÙˆÙ†ØµÙ Ø¯Ø±Ø¬Ø© Ø¥Ø°Ø§ ÙƒØ§Ù† Ø¨Ø§Ø­Ø«Ù‹Ø§ Ù…Ø±Ø§Ø³Ù„Ù‹Ø§ ÙˆÙ„Ø§ ÙŠØ¹Ø·ÙŠ Ø£ÙŠ Ø¯Ø±Ø¬Ø© Ø¥Ø°Ø§ ÙƒØ§Ù† Ø®Ù„Ø§Ù Ø°Ù„Ùƒ",
      hint: "Ù†ØµÙ Ø¯Ø±Ø¬Ø© Ù„Ù„Ø¨Ø§Ø­Ø« Ø§Ù„Ø£ÙˆÙ„ØŒ ÙˆÙ†ØµÙ Ø¯Ø±Ø¬Ø© Ù„Ù„Ø¨Ø§Ø­Ø« Ø§Ù„Ù…Ø±Ø§Ø³Ù„ØŒ ÙˆÙ„Ø§ Ø¯Ø±Ø¬Ø© ÙÙŠÙ…Ø§ Ø¹Ø¯Ø§ Ø°Ù„ÙƒØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 6 Ø¯Ø±Ø¬Ø§Øª",
    },
  ],

  activityItems: [
    {
      key: "awardsGrantsPatents",
      kind: "awardsGrantsPatents",
      max: 6,
      label: "Ø§Ù„Ø¬ÙˆØ§Ø¦Ø² ÙˆØ§Ù„Ù…Ù†Ø­ ÙˆØ¨Ø±Ø§Ø¡Ø§Øª Ø§Ù„Ø§Ø®ØªØ±Ø§Ø¹",
      hint:
        "Ø¨ÙˆØ§Ù‚Ø¹ Ø¯Ø±Ø¬ØªÙŠÙ† Ù„Ù„Ø¬ÙˆØ§Ø¦Ø² ÙˆØ¨Ø±Ø§Ø¡Ø§Øª Ø§Ù„Ø§Ø®ØªØ±Ø§Ø¹ ÙˆØ§Ù„Ù…Ù†Ø­ Ø§Ù„Ø¹Ù„Ù…ÙŠØ© Ø§Ù„Ø¯ÙˆÙ„ÙŠØ©ØŒ ÙˆØ¯Ø±Ø¬Ø© ÙˆØ§Ø­Ø¯Ø© Ù„Ù„Ø¥Ù‚Ù„ÙŠÙ…ÙŠØ©ØŒ ÙˆÙ†ØµÙ Ø¯Ø±Ø¬Ø© Ù„Ù„Ù…Ø­Ù„ÙŠØ©ØŒ ÙˆÙ„Ø§ ØªÙØ­ØªØ³Ø¨ Ø¬ÙˆØ§Ø¦Ø² Ø§Ù„Ù†Ø´Ø± Ø§Ù„Ø¹Ù„Ù…ÙŠ Ø§Ù„Ø¬Ø§Ù…Ø¹ÙŠØ©ØŒ ÙˆØªØ³ØªØ¨Ø¹Ø¯ Ø¨Ø±Ø§Ø¡Ø§Øª Ø§Ù„Ø§Ø®ØªØ±Ø§Ø¹ ÙÙŠ Ø­Ø§Ù„Ø© Ø¹Ø¯Ù… ÙˆØ¬ÙˆØ¯ Ø§Ø³Ù… Ø§Ù„Ø¬Ù‡Ø© Ø§Ù„ØªÙŠ ØªÙ… Ø¥Ø¬Ø±Ø§Ø¡ Ø§Ù„Ø¨Ø±Ø§Ø¡Ø© Ø¨Ù‡Ø§ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 6 Ø¯Ø±Ø¬Ø§Øª",
    },
    {
      key: "scientificBodyMembership",
      kind: "scientificBodyMembership",
      max: 4,
      label:
        "Ø§Ù„Ø§Ù†Ø¶Ù…Ø§Ù… Ù„Ù‡ÙŠØ¦Ø§Øª Ø§Ù„Ù†Ø´Ø± Ø§Ù„Ø¯ÙˆÙ„ÙŠØ© Ø£Ùˆ Ø¹Ø¶ÙˆÙŠØ© Ø§Ù„Ø¬Ù…Ø¹ÙŠØ§Øª Ø§Ù„Ø¹Ù„Ù…ÙŠØ© Ø§Ù„Ù…ØªØ®ØµØµØ© Ø§Ù„Ø¯ÙˆÙ„ÙŠØ©",
      hint:
        "Ø¯Ø±Ø¬ØªØ§Ù† Ù„Ù‡ÙŠØ¦Ø© ØªØ­Ø±ÙŠØ± Ù…Ø¬Ù„Ø© Ø¯ÙˆÙ„ÙŠØ© Ù…ÙÙ‡Ø±Ø³Ø© ÙÙŠ Scopus Ø£Ùˆ WOSØŒ ÙˆØ¯Ø±Ø¬Ø© ÙˆØ§Ø­Ø¯Ø© Ù„Ø¹Ø¶ÙˆÙŠØ© Ø¬Ù…Ø¹ÙŠØ© Ø¹Ù„Ù…ÙŠØ© Ù…ØªØ®ØµØµØ©ØŒ ÙˆÙ†ØµÙ Ø¯Ø±Ø¬Ø© Ù„Ù‡ÙŠØ¦Ø© ØªØ­Ø±ÙŠØ± Ù…Ø¬Ù„Ø© Ø¹Ù„Ù…ÙŠØ© Ù…Ø­Ù„ÙŠØ©ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 4 Ø¯Ø±Ø¬Ø§Øª",
    },
    {
      key: "conferenceParticipation",
      kind: "conferenceParticipation",
      max: 4,
      label: "Ø§Ù„Ù…Ø´Ø§Ø±ÙƒØ© ÙÙŠ Ø§Ù„Ù…Ø¤ØªÙ…Ø±Ø§Øª Ø§Ù„Ø¯ÙˆÙ„ÙŠØ© Ø£Ùˆ ÙˆØ±Ø´ Ø§Ù„Ø¹Ù…Ù„",
      hint:
        "Ø¯Ø±Ø¬Ø© ÙˆØ§Ø­Ø¯Ø© Ù„Ø­Ø¶ÙˆØ± Ù…Ø¤ØªÙ…Ø± Ø¯ÙˆÙ„ÙŠØŒ ÙˆÙ†ØµÙ Ø¯Ø±Ø¬Ø© Ù„Ø­Ø¶ÙˆØ± Ù…Ø¤ØªÙ…Ø± Ù…Ø­Ù„ÙŠØŒ ÙˆÙ†ØµÙ Ø¯Ø±Ø¬Ø© Ù„Ù„Ù…Ø´Ø§Ø±ÙƒØ© ÙÙŠ ØªÙ†Ø¸ÙŠÙ… Ù…Ø¤ØªÙ…Ø± Ø£Ùˆ ÙˆØ±Ø´Ø© Ø¹Ù…Ù„ Ø£Ùˆ Ø±Ø¦Ø§Ø³Ø© Ø¬Ù„Ø³Ø§ØªØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 4 Ø¯Ø±Ø¬Ø§Øª",
    },
    {
      key: "thesisSupervision",
      kind: "thesisSupervision",
      max: 4,
      label: "Ø§Ù„Ø¥Ø´Ø±Ø§Ù Ø¹Ù„Ù‰ Ø§Ù„Ø±Ø³Ø§Ø¦Ù„ Ø§Ù„Ø¹Ù„Ù…ÙŠØ©",
      hint: "Ø¨ÙˆØ§Ù‚Ø¹ Ø¯Ø±Ø¬Ø© Ù„ÙƒÙ„ 3 Ø±Ø³Ø§Ø¦Ù„ Ù…Ø§Ø¬Ø³ØªÙŠØ± Ø£Ùˆ Ø¯ÙƒØªÙˆØ±Ø§Ù‡ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 4 Ø¯Ø±Ø¬Ø§Øª",
    },
    {
      key: "publishedWorks",
      kind: "publishedWorks",
      max: 3,
      label: "Ø§Ù„Ù…Ø¤Ù„ÙØ§Øª Ø§Ù„Ø¹Ù„Ù…ÙŠØ© Ø§Ù„Ù…Ù†Ø´ÙˆØ±Ø© Ø¨Ø¯ÙˆØ± Ø§Ù„Ù†Ø´Ø± Ø§Ù„Ø¯ÙˆÙ„ÙŠØ©",
      hint:
        "ÙƒØªØ§Ø¨ Ø¯ÙˆÙ„ÙŠ=2ØŒ ÙƒØªØ§Ø¨ Ù…Ø­Ù„ÙŠ=1ØŒ ÙØµÙ„ Ù…Ù† ÙƒØªØ§Ø¨=0.5ØŒ Ø¨Ø­Ø« Ù…Ø±Ø§Ø¬Ø¹Ø©=0.5ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 3 Ø¯Ø±Ø¬Ø§Øª",
    },
    {
      key: "reviewActivities",
      kind: "reviewActivities",
      max: 3,
      label:
        "Ø§Ù„ØªØ­ÙƒÙŠÙ… Ù„Ù„Ù…Ø¬Ù„Ø§Øª Ø§Ù„Ø¹Ù„Ù…ÙŠØ© Ø§Ù„Ù…ØªØ®ØµØµØ© ÙˆØ§Ù„ØªØ­ÙƒÙŠÙ… Ø§Ù„Ø®Ø§Ø±Ø¬ÙŠ Ù„Ù„Ø±Ø³Ø§Ø¦Ù„ Ø§Ù„Ø¹Ù„Ù…ÙŠØ© ÙˆØªØ­ÙƒÙŠÙ… Ø§Ù„ÙƒØªØ¨ Ø§Ù„Ù…Ù†Ø´ÙˆØ±Ø© Ø¨Ø¯ÙˆØ± Ù†Ø´Ø± Ø¯ÙˆÙ„ÙŠØ©",
      hint:
        "Ù†ØµÙ Ø¯Ø±Ø¬Ø© Ù„ÙƒÙ„ ØªØ­ÙƒÙŠÙ… ÙÙŠ Ù…Ø¬Ù„Ø© Ù…ÙÙ‡Ø±Ø³Ø© ÙÙŠ Scopus Ø£Ùˆ WOSØŒ ÙˆÙ†ØµÙ Ø¯Ø±Ø¬Ø© Ù„ÙƒÙ„ Ø±Ø³Ø§Ù„Ø© Ø¹Ù„Ù…ÙŠØ© Ø£Ùˆ ÙƒØªØ§Ø¨ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 3 Ø¯Ø±Ø¬Ø§Øª",
    },
    {
      key: "fundedResearch",
      kind: "fundedResearch",
      max: 6,
      label: "Ø§Ù„Ø­ØµÙˆÙ„ Ø¹Ù„Ù‰ Ø§Ù„Ù…Ø´Ø±ÙˆØ¹Ø§Øª Ø§Ù„Ø¨Ø­Ø«ÙŠØ© Ø§Ù„Ù…Ù…ÙˆÙ„Ø© Ø£Ùˆ Ø¥Ù†Ø´Ø§Ø¡ Ù…Ø±Ø§ÙƒØ² ÙˆÙ…Ø¹Ø§Ù…Ù„ Ø¨Ø­Ø«ÙŠØ© Ø¨Ø§Ù„Ø¬Ø§Ù…Ø¹Ø©",
      hint:
        "Ø¯Ø±Ø¬Ø© ÙˆØ§Ø­Ø¯Ø© ÙƒØ¨Ø§Ø­Ø« Ø±Ø¦ÙŠØ³ÙŠ Ù„Ù…Ø´Ø±ÙˆØ¹ Ù…Ù…ÙˆÙ„ Ù…Ù† Ø§Ù„Ø£ÙƒØ§Ø¯ÙŠÙ…ÙŠØ© Ø£Ùˆ ØªÙ…ÙˆÙŠÙ„ Ø¯ÙˆÙ„ÙŠØŒ ÙˆÙ†ØµÙ Ø¯Ø±Ø¬Ø© ÙƒÙ…Ø´Ø§Ø±Ùƒ ÙÙŠ Ù…Ø´Ø±ÙˆØ¹ Ù…Ù…ÙˆÙ„ØŒ ÙˆØ¯Ø±Ø¬ØªØ§Ù† Ù„ÙƒÙ„ Ù…Ø¹Ù…Ù„ Ø£Ùˆ Ù…Ø±ÙƒØ² Ø¨Ø­Ø«ÙŠ Ù…ØªØ®ØµØµØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 6 Ø¯Ø±Ø¬Ø§Øª",
    },
    {
      key: "communityActivities",
      kind: "communityActivities",
      max: 5,
      label:
        "Ø§Ù„Ù…Ø´Ø§Ø±ÙƒØ© ÙÙŠ Ø¥Ø¹Ø¯Ø§Ø¯ ÙˆØªÙ†ÙÙŠØ° Ø§Ù„Ø¨Ø±Ø§Ù…Ø¬ Ø§Ù„Ø¯Ø±Ø§Ø³ÙŠØ©ØŒ Ø§Ù„Ù…Ø´Ø§Ø±ÙŠØ¹ Ø§Ù„Ù‚ÙˆÙ…ÙŠØ©ØŒ Ø§Ù„Ù‚ÙˆØ§ÙÙ„ØŒ Ø¹Ø¶ÙˆÙŠØ© Ù„Ø¬Ø§Ù† Ø¹Ù„Ù…ÙŠØ©ØŒ Ø§Ø³ØªØ´Ø§Ø±Ø§Øª ÙˆØ®Ø¯Ù…Ø§Øª Ù…Ø¬ØªÙ…Ø¹ÙŠØ©ØŒ Ø§Ù„Ø§Ø´ØªØ±Ø§Ùƒ ÙÙŠ Ø¬Ù…Ø¹ÙŠØ§Øª Ø®ÙŠØ±ÙŠØ© ÙˆÙ…Ù†Ø¸Ù…Ø§Øª Ø§Ù„Ù…Ø¬ØªÙ…Ø¹ Ø§Ù„Ù…Ø¯Ù†ÙŠØŒ Ø£Ø¹Ù…Ø§Ù„ Ø¥Ù†Ø³Ø§Ù†ÙŠØ©ØŒ Ø£Ø¹Ù…Ø§Ù„ Ø§Ù„Ø¬ÙˆØ¯Ø©ØŒ Ø§Ù„Ø£Ù†Ø´Ø·Ø© Ø§Ù„Ø¬Ø§Ù…Ø¹ÙŠØ©ØŒ Ø§Ù„Ù…Ù†Ø§ØµØ¨ Ø§Ù„Ø¥Ø¯Ø§Ø±ÙŠØ©",
      hint: "Ø¯Ø±Ø¬Ø© Ù„ÙƒÙ„ Ù†Ø´Ø§Ø· Ù…Ø®ØªÙ„ÙØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 5 Ø¯Ø±Ø¬Ø§Øª",
    },
  ],

  scoreInfo: {
    "scipScore.hindexScore": {
      label: "Ø¹Ø¯Ø¯ H-index",
      hint: "Ø¨ÙˆØ§Ù‚Ø¹ Ø¯Ø±Ø¬Ø© Ù„ÙƒÙ„ H-index ÙˆØ§Ø­Ø¯ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 20 Ø¯Ø±Ø¬Ø©",
    },
    "scipScore.citationsScore": {
      label: "Ù…Ø¹Ø¯Ù„ Ø¹Ø¯Ø¯ Ø§Ù„Ø§Ø³ØªØ´Ù‡Ø§Ø¯Ø§Øª Citations",
      hint: "Ø¨ÙˆØ§Ù‚Ø¹ Ø¯Ø±Ø¬Ø© Ù„ÙƒÙ„ 50 Ø§Ø³ØªØ´Ù‡Ø§Ø¯Ù‹Ø§ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 15 Ø¯Ø±Ø¬Ø©",
    },
    "internationalResearchEvaluationScore.quartileScore": {
      label: "ØªØµÙ†ÙŠÙ Ø§Ù„Ù…Ø¬Ù„Ø© Ø­Ø³Ø¨ Ø³Ù†Ø© Ø§Ù„Ù†Ø´Ø± ÙˆÙÙ‚ Ø§Ù„Ø±Ø¨Ø¹ ÙÙŠ Quartile Ù„Ù„Ø¨Ø­Ø« (WOS)",
      hint: "Q1=4ØŒ Q2=3ØŒ Q3=2ØŒ Q4=1ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 24 Ø¯Ø±Ø¬Ø©",
    },
    "internationalResearchEvaluationScore.researchRoleScore": {
      label: "Ø¯ÙˆØ± Ø§Ù„Ø¨Ø§Ø­Ø« (Ø§Ù„Ø¨Ø§Ø­Ø« Ø§Ù„Ø£ÙˆÙ„ / Ø§Ù„Ø¨Ø§Ø­Ø« Ø§Ù„Ù…Ø±Ø§Ø³Ù„)",
      hint: "Ù†ØµÙ Ø¯Ø±Ø¬Ø© Ù„Ù„Ø¨Ø§Ø­Ø« Ø§Ù„Ø£ÙˆÙ„ØŒ ÙˆÙ†ØµÙ Ø¯Ø±Ø¬Ø© Ù„Ù„Ø¨Ø§Ø­Ø« Ø§Ù„Ù…Ø±Ø§Ø³Ù„ØŒ ÙˆÙ„Ø§ Ø¯Ø±Ø¬Ø© ÙÙŠÙ…Ø§ Ø¹Ø¯Ø§ Ø°Ù„ÙƒØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 6 Ø¯Ø±Ø¬Ø§Øª",
    },
    "scientificActivity.total": {
      label: "Ø¥Ø¬Ù…Ø§Ù„ÙŠ Ø§Ù„Ù†Ø´Ø§Ø· Ø§Ù„Ø¹Ù„Ù…ÙŠ",
      hint: "Ù…Ø¬Ù…ÙˆØ¹ Ø¨Ù†ÙˆØ¯ Ø§Ù„Ù†Ø´Ø§Ø· Ø§Ù„Ø¹Ù„Ù…ÙŠ Ø§Ù„Ø«Ù…Ø§Ù†ÙŠØ©ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 35 Ø¯Ø±Ø¬Ø©",
    },
    finalScore: {
      label: "Ø§Ù„Ø¯Ø±Ø¬Ø© Ø§Ù„Ù†Ù‡Ø§Ø¦ÙŠØ©",
      hint: "Ù…Ø¬Ù…ÙˆØ¹ Ø£ + Ø¨ + Ø¬ØŒ Ø¨Ø­Ø¯ Ø£Ù‚ØµÙ‰ 100 Ø¯Ø±Ø¬Ø©",
    },
  },

  
  enums: {
    quartiles: ["q1", "q2", "q3", "q4"],
    quartileLabels: { q1: "Q1", q2: "Q2", q3: "Q3", q4: "Q4" },
    applicantRoles: ["first_author", "corresponding_author", "other"],
    applicantRoleLabels: {
      first_author: "Ø¨Ø§Ø­Ø« Ø£ÙˆÙ„",
      corresponding_author: "Ø¨Ø§Ø­Ø« Ù…Ø±Ø§Ø³Ù„",
      other: "ØºÙŠØ± Ø°Ù„Ùƒ",
    },
    publicationScopes: ["international", "local", "chapter", "review"],
    publicationScopeLabels: {
      international: "ÙƒØªØ§Ø¨ Ø¯ÙˆÙ„ÙŠ",
      local: "ÙƒØªØ§Ø¨ Ù…Ø­Ù„ÙŠ",
      chapter: "ÙØµÙ„ Ù…Ù† ÙƒØªØ§Ø¨",
      review: "Ø¨Ø­Ø« Ù…Ø±Ø§Ø¬Ø¹Ø©",
    },
    statusValues: ["draft", "pending", "under_review", "evaluated"],
  },
};


const defaultScoringConfig = config;
const activityItemOf = (key) => config.activityItems.find((item) => item.key === key);

const assertTotals = () => {
  const L = config.limits;
  const publicationSum = config.publicationItems.reduce((sum, item) => sum + item.max, 0);
  if (publicationSum !== L.scipScore) {
    throw new Error(
      `[scoringConfig.general] Ø¨Ù†ÙˆØ¯ Ø§Ù„Ù†Ø´Ø± Ø§Ù„Ø¹Ù„Ù…ÙŠ ${publicationSum} Ù„Ø§ ØªØ³Ø§ÙˆÙŠ ${L.scipScore}`,
    );
  }
  const researchSum = config.researchItems.reduce((sum, item) => sum + item.max, 0);
  if (researchSum !== L.researchEvaluation) {
    throw new Error(
      `[scoringConfig.general] Ø¨Ù†ÙˆØ¯ ØªÙ‚ÙŠÙŠÙ… Ø§Ù„Ø£Ø¨Ø­Ø§Ø« ${researchSum} Ù„Ø§ ØªØ³Ø§ÙˆÙŠ ${L.researchEvaluation}`,
    );
  }
  const activitySum = config.activityItems.reduce((sum, item) => sum + item.max, 0);
  if (activitySum !== L.activity.total) {
    throw new Error(
      `[scoringConfig.general] Ø¨Ù†ÙˆØ¯ Ø§Ù„Ù†Ø´Ø§Ø· Ø§Ù„Ø¹Ù„Ù…ÙŠ ${activitySum} Ù„Ø§ ØªØ³Ø§ÙˆÙŠ ${L.activity.total}`,
    );
  }
  const total =
    L.scipScore + L.researchEvaluation + L.activity.total;
  if (total !== L.finalScore) {
    throw new Error(`[scoringConfig.general] Ù…Ø¬Ù…ÙˆØ¹ Ø§Ù„Ø£Ù‚Ø³Ø§Ù… ${total} Ù„Ø§ ÙŠØ³Ø§ÙˆÙŠ ${L.finalScore}`);
  }
};

assertTotals();

 
const EVALUATION_LIMITS = {
  scipScore: {
    total: config.limits.scipScore,
    ...Object.fromEntries(config.publicationItems.map((item) => [item.key, item.max])),
  },
  internationalResearchEvaluationScore: {
    total: config.limits.researchEvaluation,
    ...Object.fromEntries(config.researchItems.map((item) => [item.key, item.max])),
  },
  scientificActivity: {
    total: config.limits.activity.total,
    ...Object.fromEntries(config.activityItems.map((item) => [item.key, item.max])),
  },
  finalScore: config.limits.finalScore,
};

"use strict";





const clamp = (value, max) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return max === undefined ? n : Math.min(n, max);
};

const normalizeEvaluation = (input = {}, application, config = defaultScoringConfig) => {
  void application;

  const L = config.limits;

  const publication = { total: 0 };
  let publicationSum = 0;
  for (const item of config.publicationItems) {
    const value = clamp(input.scipScore?.[item.key], item.max);
    publication[item.key] = value;
    publicationSum += value;
  }
  publication.total = clamp(publicationSum, L.scipScore);

  const research = { total: 0 };
  let researchSum = 0;
  for (const item of config.researchItems) {
    const value = clamp(input.internationalResearchEvaluationScore?.[item.key], item.max);
    research[item.key] = value;
    researchSum += value;
  }
  research.total = clamp(researchSum, L.researchEvaluation);

  const activity = { total: 0 };
  let activitySum = 0;
  for (const item of config.activityItems) {
    const value = clamp(input.scientificActivity?.[item.key], item.max);
    activity[item.key] = value;
    activitySum += value;
  }
  activity.total = clamp(activitySum, L.activity.total);

  const evaluation = {
    scipScore: publication,
    internationalResearchEvaluationScore: research,
    scientificActivity: activity,
    finalScore: clamp(publication.total + research.total + activity.total, L.finalScore),
  };

  

  if (input.notes && typeof input.notes === "object" && !Array.isArray(input.notes)) {
    const notes = {};
    for (const [key, value] of Object.entries(input.notes)) {
      if (typeof value !== "string") continue;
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
module.exports.activityItemOf = activityItemOf;
module.exports.EVALUATION_LIMITS = EVALUATION_LIMITS;
