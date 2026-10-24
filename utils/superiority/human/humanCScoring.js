// Human C-section scoring server-side calculation from application data.
//
// Run: node --test tests/
//
// Description: human section C scoring logic from university excellence award form.
// How to run: node --test tests/

/**
 * Calculate awards score from scientificActivity.awardsGrantsPatents
 * @param {Object} agp - scientificActivity.awardsGrantsPatents
 * @returns {number} awards score (capped at 5)
 */
function calculateAwardsScore(agp) {
  if (!agp) return 0;
  const global = agp.isGlobal || {};
  const regional = agp.isRegional || {};
  const local = agp.isLocal || {};
  let raw = 0;
  raw += (Number(global.award?.count) || 0) * 2;
  raw += (Number(global.grants?.count) || 0) * 2;
  raw += (Number(global.patents?.count) || 0) * 2;
  raw += (Number(regional.award?.count) || 0) * 1;
  raw += (Number(regional.grants?.count) || 0) * 1;
  raw += (Number(local.award?.count) || 0) * 0.5;
  return Math.min(Math.max(raw, 0), 5);
}

/**
 * Calculate thesis supervision score
 * @param {number} thesisCount - number of theses
 * @returns {number} thesis score (capped at 5)
 */
function calculateThesisScore(thesisCount) {
  const count = Number(thesisCount) || 0;
  return Math.min(Math.floor(count / 2), 5);
}

/**
 * Calculate scientific body membership score
 * @param {Object} body - scientificActivity.scientificBodyMembership
 * @returns {number} body membership score (capped at 5)
 */
function calculateBodyMembershipScore(body) {
  if (!body) return 0;
  const score = (Number(body.isInternational?.count) || 0) * 1 + 
                 (Number(body.isSpecial?.count) || 0) * 1 + 
                 (Number(body.isLocal?.count) || 0) * 0.5;
  return Math.min(Math.max(score, 0), 5);
}

/**
 * Calculate conference participation score
 * @param {Object} conf - scientificActivity.conferenceParticipation
 * @returns {number} conference score (capped at 5)
 */
function calculateConferenceScore(conf) {
  if (!conf) return 0;
  const score = (Number(conf.isInternationalConference?.count) || 0) * 1 + 
                 (Number(conf.isLocalConference?.count) || 0) * 0.5 + 
                 (Number(conf.isParticipatingConference?.count) || 0) * 0.5 + 
                 (Number(conf.isInternationalArtsExhibition?.count) || 0) * 0.5 + 
                 (Number(conf.isLocalArtsExhibition?.count) || 0) * 0.5;
  return Math.min(Math.max(score, 0), 5);
}

/**
 * Calculate combined group score (publications + review + translation + funded)
 * @param {Object} sa - scientificActivity
 * @returns {number} combined group score (capped at 5)
 */
function calculateCombinedGroupScore(sa) {
  if (!sa) return 0;
  const scopeWeights = { international: 2, local: 1, chapter: 0.5, review: 0.5 };
  const publicationsScore = (sa.publishedWorks || []).reduce((sum, w) => 
    sum + (scopeWeights[w.scope] || 0), 0);
  const review = sa.reviewActivities || {};
  const reviewScore = (Number(review.isInternational?.count) || 0) * 1 + 
                      (Number(review.isThesis?.count) || 0) * 0.5 + 
                      (Number(review.isBook?.count) || 0) * 0.5;
  const translationCount = Number(sa.academicActivities?.bookTranslation?.count) || 0;
  const translationScore = translationCount > 0 ? 3 : 0; // 3 points total (not per book)
  const funded = sa.fundedResearch || {};
  const fundedScore = (Number(funded.isMain?.count) || 0) * 2 + 
                      (Number(funded.isParticipant?.count) || 0) * 1;
  const combinedRaw = publicationsScore + reviewScore + translationScore + fundedScore;
  return Math.min(Math.max(combinedRaw, 0), 5);
}

/**
 * Calculate quality activities score
 * @param {Array} communityActivities - array of {title: string[], count, pdf}
 * @returns {number} quality activities score (no individual cap)
 */
function calculateQualityScore(communityActivities) {
  if (!Array.isArray(communityActivities)) return 0;
  let score = 0;
  for (const entry of communityActivities) {
    const titles = Array.isArray(entry.title) ? entry.title : [entry.title];
    const count = Number(entry.count) || 1;
    for (const title of titles) {
      if (title === 'مدير وحدة الجودة بالكلية') score += 3 * count;
      else if (title === 'رئيس معيار') score += 2 * count;
      else if (title === 'عضو بأحد المعايير') score += 1 * count;
    }
  }
  return Math.max(score, 0);
}

/**
 * Calculate administrative positions score
 * @param {Array} administrativePositions - array of {title: string[], pdf}
 * @returns {number} administrative positions score (no individual cap)
 */
function calculateAdminPositionsScore(administrativePositions) {
  if (!Array.isArray(administrativePositions)) return 0;
  const weights = {
    'رئيس جامعة': 5,
    'نائب رئيس جامعة': 5,
    'مناصب مرموقة خارج الجامعة': 5,
    'عميد كلية': 4,
    'وكيل كلية': 4,
    'رئيس قسم': 3,
    'مدير برنامج أكاديمي': 3,
  };
  let score = 0;
  for (const entry of administrativePositions) {
    const titles = Array.isArray(entry.title) ? entry.title : [entry.title];
    for (const title of titles) {
      score += weights[title] || 0;
    }
  }
  return Math.max(score, 0);
}

/**
 * Calculate caravans/consultations score
 * @param {Array} communityActivities - array of {title: string[], count, pdf}
 * @returns {number} caravans/consultations score (capped at 2)
 */
function calculateCaravansConsultationsScore(communityActivities) {
  if (!Array.isArray(communityActivities)) return 0;
  let score = 0;
  for (const entry of communityActivities) {
    const titles = Array.isArray(entry.title) ? entry.title : [entry.title];
    const count = Number(entry.count) || 1;
    for (const title of titles) {
      if (title === 'القوافل' || title === 'استشارات وخدمات مجتمعية') {
        score += 2 * count;
      }
    }
  }
  return Math.min(Math.max(score, 0), 2);
}

/**
 * Calculate community programs score
 * @param {Array} communityActivities - array of {title: string[], count, pdf}
 * @returns {number} community programs score (capped at 2)
 */
function calculateCommunityProgramsScore(communityActivities) {
  if (!Array.isArray(communityActivities)) return 0;
  let score = 0;
  for (const entry of communityActivities) {
    const titles = Array.isArray(entry.title) ? entry.title : [entry.title];
    const count = Number(entry.count) || 1;
    for (const title of titles) {
      if (title === 'برامج ذات مردود مجتمعي') {
        score += 2 * count;
      }
    }
  }
  return Math.min(Math.max(score, 0), 2);
}

/**
 * Calculate charitable associations score
 * @param {Array} communityActivities - array of {title: string[], count, pdf}
 * @returns {number} charitable associations score (capped at 2)
 */
function calculateCharitableAssociationsScore(communityActivities) {
  if (!Array.isArray(communityActivities)) return 0;
  let score = 0;
  for (const entry of communityActivities) {
    const titles = Array.isArray(entry.title) ? entry.title : [entry.title];
    const count = Number(entry.count) || 1;
    for (const title of titles) {
      if (title === 'الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني') {
        score += 2 * count;
      }
    }
  }
  return Math.min(Math.max(score, 0), 2);
}

/**
 * Calculate public service works score
 * @param {Array} communityActivities - array of {title: string[], count, pdf}
 * @returns {number} public service works score (capped at 2)
 */
function calculatePublicServiceWorksScore(communityActivities) {
  if (!Array.isArray(communityActivities)) return 0;
  let score = 0;
  for (const entry of communityActivities) {
    const titles = Array.isArray(entry.title) ? entry.title : [entry.title];
    const count = Number(entry.count) || 1;
    for (const title of titles) {
      if (title === 'مشاركة في أعمال إنشائية' || title === 'مشاركة في أعمال إنسانية') {
        score += 2 * count;
      }
    }
  }
  return Math.min(Math.max(score, 0), 2);
}

/**
 * Calculate national projects score
 * @param {Array} communityActivities - array of {title: string[], count, pdf}
 * @returns {number} national projects score (capped at 3)
 */
function calculateNationalProjectsScore(communityActivities) {
  if (!Array.isArray(communityActivities)) return 0;
  let score = 0;
  for (const entry of communityActivities) {
    const titles = Array.isArray(entry.title) ? entry.title : [entry.title];
    const count = Number(entry.count) || 1;
    for (const title of titles) {
      if (title === 'المشاريع القومية') {
        score += 3 * count;
      }
    }
  }
  return Math.min(Math.max(score, 0), 3);
}

/**
 * Calculate study programs score
 * @param {Array} communityActivities - array of {title: string[], count, pdf}
 * @returns {number} study programs score (capped at 2)
 */
function calculateStudyProgramsScore(communityActivities) {
  if (!Array.isArray(communityActivities)) return 0;
  let score = 0;
  for (const entry of communityActivities) {
    const titles = Array.isArray(entry.title) ? entry.title : [entry.title];
    const count = Number(entry.count) || 1;
    for (const title of titles) {
      if (title === 'المشاركة في إعداد وتنفيذ البرامج الدراسية') {
        score += 2 * count;
      }
    }
  }
  return Math.min(Math.max(score, 0), 2);
}

/**
 * Calculate promotion committee score
 * @param {Array} communityActivities - array of {title: string[], count, pdf}
 * @returns {number} promotion committee score (capped at 1)
 */
function calculatePromotionCommitteeScore(communityActivities) {
  if (!Array.isArray(communityActivities)) return 0;
  let score = 0;
  for (const entry of communityActivities) {
    const titles = Array.isArray(entry.title) ? entry.title : [entry.title];
    const count = Number(entry.count) || 1;
    for (const title of titles) {
      if (title === 'عضوية لجان ترقيات') {
        score += 1 * count;
      }
    }
  }
  return Math.max(score, 0); // No independent cap; cap is 5 in combined group (block 5)
}

/**
 * Calculate university activities score (TODO: currently returns 0)
 * @param {Array} communityActivities - array of {title: string[], count, pdf}
 * @returns {number} university activities score (no points currently)
 */
function calculateUniversityActivitiesScore(communityActivities) {
  // University activities carry no score (TODO)
  return 0;
}

/**
 * Calculate publication tier score from international research evaluation list
 * @param {Array} researchEntries - array of researchEntry objects
 * @returns {number} publication tier score (capped at 16)
 */
function calculatePublicationTierScore(researchEntries) {
  if (!Array.isArray(researchEntries)) return 0;
  const fiveYearsAgo = new Date();
  fiveYearsAgo.setFullYear(fiveYearsAgo.getFullYear() - 5);
  let score = 0;
  for (const entry of researchEntries) {
    if (!entry || !entry.publishDate) continue;
    const pubDate = new Date(entry.publishDate);
    if (isNaN(pubDate.getTime())) continue;
    if (pubDate < fiveYearsAgo) continue;
    const tier = entry.tier;
    if (tier === 'isScopusDrafted') score += 3;
    else if (tier === 'isWosDrafted') score += 4;
    else if (tier === 'isFromOneToThree') score += 1;
    else if (tier === 'isFromFourToSeven') score += 2;
    // isGlobalOrInternational: no weight specified (not in form)
  }
  return Math.min(Math.max(score, 0), 16);
}

/**
 * Calculate research role score from international research evaluation list
 * @param {Array} researchEntries - array of researchEntry objects
 * @returns {number} research role score (capped at 4)
 */
function calculateResearchRoleScore(researchEntries) {
  if (!Array.isArray(researchEntries)) return 0;
  const fiveYearsAgo = new Date();
  fiveYearsAgo.setFullYear(fiveYearsAgo.getFullYear() - 5);
  let score = 0;
  for (const entry of researchEntries) {
    if (!entry || !entry.publishDate) continue;
    const pubDate = new Date(entry.publishDate);
    if (isNaN(pubDate.getTime())) continue;
    if (pubDate < fiveYearsAgo) continue;
    const role = entry.journalRole;
    // OR logic: first OR correspondent = 0.5 (not 1.0 for both)
    // Accept both forms: 'باحث اول' (without hamza) and 'باحث أول' (with hamza)
    if (['باحث اول', 'باحث أول', 'باحث مراسل'].includes(role)) {
      score += 0.5;
    }
  }
  return Math.min(Math.max(score, 0), 4);
}

/**
 * Calculate student community activities score
 * @param {Array} communityActivities - array of {title: string[], count, pdf}
 * @returns {number} student community activities score (capped at 2)
 */
function calculateStudentCommunityActivitiesScore(communityActivities) {
  if (!Array.isArray(communityActivities)) return 0;
  let score = 0;
  for (const entry of communityActivities) {
    const titles = Array.isArray(entry.title) ? entry.title : [entry.title];
    const count = Number(entry.count) || 1;
    for (const title of titles) {
      if (title === 'أنشطة طلابية ومجتمعية') {
        score += 1 * count;  // 1 point per student/community activity
      }
    }
  }
  return Math.max(score, 0);
}

function calculateSectionCScore(sa, communityActivities, administrativePositions) {
  if (!sa) sa = {};
  if (!communityActivities && sa.communityActivities) communityActivities = sa.communityActivities;
  if (!administrativePositions && sa.administrativePositions) administrativePositions = sa.administrativePositions;
  if (!Array.isArray(communityActivities)) communityActivities = [];
  if (!Array.isArray(administrativePositions)) administrativePositions = [];

  const awards = calculateAwardsScore(sa.awardsGrantsPatents);
  const body = calculateBodyMembershipScore(sa.scientificBodyMembership);
  const conf = calculateConferenceScore(sa.conferenceParticipation);
  const thesis = calculateThesisScore(sa.thesisSupervision?.isSupervised?.count);
  const combined = calculateCombinedGroupScore(sa);
  const quality = calculateQualityScore(communityActivities);
  const admin = calculateAdminPositionsScore(administrativePositions);
  const caravans = calculateCaravansConsultationsScore(communityActivities);
  const community = calculateCommunityProgramsScore(communityActivities);
  const charitable = calculateCharitableAssociationsScore(communityActivities);
  const publicService = calculatePublicServiceWorksScore(communityActivities);
  const national = calculateNationalProjectsScore(communityActivities);
  const study = calculateStudyProgramsScore(communityActivities);
  const university = calculateUniversityActivitiesScore(communityActivities);
  const student = calculateStudentCommunityActivitiesScore(communityActivities);
  const promotion = calculatePromotionCommitteeScore(communityActivities);

  // Add promotion committee to combined group (capped at 5)
  const combinedWithPromotion = Math.min(combined + promotion, 5);

  // Block 6 (administrative + community) capped at 15
  const block6 = quality + admin + caravans + community + charitable + publicService + national + study + student;
  const cappedBlock6 = Math.min(Math.max(block6, 0), 15);

  const total = awards + body + conf + thesis + combinedWithPromotion + cappedBlock6 + university;
  return Math.min(Math.max(total, 0), 40);
}

/**
 * Calculate council approved research score
 * @param {Array} researchEntries - array of researchEntry objects (no 5-year filter)
 * @returns {number} score capped at 40
 */
function calculateCouncilResearchScore(researchEntries) {
  if (!Array.isArray(researchEntries)) return 0;
  const weights = {
    isFromOneToThree: 1,
    isFromFourToSeven: 2,
    isGlobalOrInternational: 2.5,
    isScopusDrafted: 3,
    isWosDrafted: 4,
  };
  let score = 0;
  for (const entry of researchEntries) {
    if (!entry) continue;
    const w = weights[entry.tier];
    if (typeof w === "number") score += w;
  }
  return Math.min(Math.max(score, 0), 40);
}
module.exports = {
  calculateAwardsScore,
  calculateThesisScore,
  calculateBodyMembershipScore,
  calculateConferenceScore,
  calculateCombinedGroupScore,
  calculateQualityScore,
  calculateAdminPositionsScore,
  calculateCaravansConsultationsScore,
  calculateCommunityProgramsScore,
  calculateCharitableAssociationsScore,
  calculatePublicServiceWorksScore,
  calculateNationalProjectsScore,
  calculateStudyProgramsScore,
  calculatePromotionCommitteeScore,
  calculateUniversityActivitiesScore,
  calculateStudentCommunityActivitiesScore,
  calculatePublicationTierScore,
  calculateResearchRoleScore,
  calculateCouncilResearchScore,
  calculateSectionCScore,
};