const { HUMAN_LIMITS_V2 } = require("./evaluationLimits");

// Human sector scoring (server-side) — الاستمارة القديمة (V1) والجديدة (V2).
//
// V1: محفوظة كما هي (نسخة general والاختبارات القديمة تعتمد عليها).
// V2: استمارة التفوق الجديدة (أ = 55، ب = 45). كل دالة V2 تأخذ limits اختياريًا؛
//     بدونه ترجع إلى سقف V1 القديم، ومع HUMAN_LIMITS_V2 تأخذ السقف الجديد (7).
//
// Run: node --test tests/

// ───────── helpers ─────────

const num = (v) => Number(v) || 0;
const weightOf = (map, key) => (Object.hasOwn(map, key) ? map[key] : 0);
const titlesOf = (entry) => (Array.isArray(entry.title) ? entry.title : [entry.title]);
const capBetween = (v, max) => Math.min(Math.max(v, 0), max);

// مجموع نشاط مجتمعي حسب العنوان: وزن العنوان × العدد (العدد الناقص أو 0 = 1)
function communityScore(communityActivities, weights) {
  if (!Array.isArray(communityActivities)) return 0;
  let score = 0;
  for (const entry of communityActivities) {
    if (!entry) continue;
    const count = num(entry.count) || 1;
    for (const title of titlesOf(entry)) score += weightOf(weights, title) * count;
  }
  return score;
}

/**
 * فلتر آخر 5 سنين على publishDate.
 * بحث بدون تاريخ أو بتاريخ غير صالح يُستبعد.
 */
function filterResearchEntriesWithinFiveYears(researchEntries, now) {
  if (!Array.isArray(researchEntries)) return [];
  const refDate = now ? new Date(now) : new Date();
  const fiveYearsAgo = new Date(refDate);
  fiveYearsAgo.setFullYear(fiveYearsAgo.getFullYear() - 5);
  const recent = [];
  for (const entry of researchEntries) {
    if (!entry || !entry.publishDate) continue;
    const pubDate = new Date(entry.publishDate);
    if (isNaN(pubDate.getTime())) continue;
    if (pubDate >= fiveYearsAgo) recent.push(entry);
  }
  return recent;
}

// ───────── بنود 1-5 (raw بدون cap، ولا يضع V1 وV2 السقف) ─────────

const awardsRaw = (agp) => {
  if (!agp) return 0;
  const global = agp.isGlobal || {};
  const regional = agp.isRegional || {};
  const local = agp.isLocal || {};
  return (
    num(global.award?.count) * 2 +
    num(global.grants?.count) * 2 +
    num(global.patents?.count) * 2 +
    num(regional.award?.count) * 1 +
    num(regional.grants?.count) * 1 +
    num(local.award?.count) * 0.5
  );
};

const thesisRaw = (thesisCount) => Math.floor(num(thesisCount) / 2);

const conferenceRaw = (conf) => {
  if (!conf) return 0;
  return (
    num(conf.isInternationalConference?.count) * 1 +
    num(conf.isLocalConference?.count) * 0.5 +
    num(conf.isParticipatingConference?.count) * 0.5 +
    num(conf.isInternationalArtsExhibition?.count) * 0.5 +
    num(conf.isLocalArtsExhibition?.count) * 0.5
  );
};

// مكونات بلوك 5. V1: فصل الكتاب 0.5 ولا يوجد مشروع الجامعة. V2: فصل الكتاب 1 ومشروع الجامعة 0.5
const combinedComponents = (sa, chapterWeight, uniWeight) => {
  const scopeWeights = { international: 2, local: 1, chapter: chapterWeight, review: 0.5 };
  const publicationsScore = (sa.publishedWorks || []).reduce(
    (sum, w) => sum + weightOf(scopeWeights, w?.scope),
    0,
  );
  const review = sa.reviewActivities || {};
  const reviewActivitiesScore =
    num(review.isInternational?.count) * 1 +
    num(review.isThesis?.count) * 0.5 +
    num(review.isBook?.count) * 0.5;
  const translationCount = num(sa.academicActivities?.bookTranslation?.count);
  const translationWorksScore = translationCount > 0 ? 3 : 0; // 3 إجمالًا (وليس لكل كتاب)
  const funded = sa.fundedResearch || {};
  const fundedResearchScore =
    num(funded.isMain?.count) * 2 +
    num(funded.isParticipant?.count) * 1 +
    num(funded.isUni?.count) * uniWeight;
  return {
    publicationsScore,
    reviewActivitiesScore,
    translationWorksScore,
    fundedResearchScore,
    raw: publicationsScore + reviewActivitiesScore + translationWorksScore + fundedResearchScore,
  };
};

// ───────── V1 ─────────

function calculateAwardsScore(agp) {
  return capBetween(awardsRaw(agp), 5);
}

function calculateThesisScore(thesisCount) {
  return Math.min(thesisRaw(thesisCount), 5);
}

function calculateBodyMembershipScore(body) {
  if (!body) return 0;
  const score =
    num(body.isInternational?.count) * 1 +
    num(body.isSpecial?.count) * 1 +
    num(body.isLocal?.count) * 0.5;
  return capBetween(score, 5);
}

function calculateConferenceScore(conf) {
  return capBetween(conferenceRaw(conf), 5);
}

function calculateCombinedGroupScore(sa) {
  if (!sa) return 0;
  return capBetween(combinedComponents(sa, 0.5, 0).raw, 5);
}

const QUALITY_WEIGHTS = {
  "مدير وحدة الجودة بالكلية": 3,
  "رئيس معيار": 2,
  "عضو بأحد المعايير": 1,
};
const ADMIN_WEIGHTS = {
  "رئيس جامعة": 5,
  "نائب رئيس جامعة": 5,
  "مناصب مرموقة خارج الجامعة": 5,
  "عميد كلية": 4,
  "وكيل كلية": 4,
  "رئيس قسم": 3,
  "مدير برنامج أكاديمي": 3,
};
const CARAVANS_WEIGHTS = { "القوافل": 2, "استشارات وخدمات مجتمعية": 2 };
const COMMUNITY_PROGRAMS_WEIGHTS = { "برامج ذات مردود مجتمعي": 2 };
const CHARITABLE_WEIGHTS = { "الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني": 2 };
const PUBLIC_SERVICE_WEIGHTS = { "مشاركة في أعمال إنشائية": 2, "مشاركة في أعمال إنسانية": 2 };
const NATIONAL_WEIGHTS = { "المشاريع القومية": 3 };
const STUDY_WEIGHTS = { "المشاركة في إعداد وتنفيذ البرامج الدراسية": 2 };
const PROMOTION_WEIGHTS = { "عضوية لجان ترقيات": 1 };
const STUDENT_WEIGHTS_V1 = { "أنشطة طلابية ومجتمعية": 1 };
const STUDENT_WEIGHTS_V2 = { "أنشطة طلابية ومجتمعية": 2 };

// الجودة: بدون cap فردي (جزء من بلوك 6)
function calculateQualityScore(communityActivities) {
  return Math.max(communityScore(communityActivities, QUALITY_WEIGHTS), 0);
}

// المناصب: بدون cap فردي، ولا تُضرب في count
function calculateAdminPositionsScore(administrativePositions) {
  if (!Array.isArray(administrativePositions)) return 0;
  let score = 0;
  for (const entry of administrativePositions) {
    if (!entry) continue;
    for (const title of titlesOf(entry)) score += weightOf(ADMIN_WEIGHTS, title);
  }
  return Math.max(score, 0);
}

function calculateCaravansConsultationsScore(communityActivities) {
  return capBetween(communityScore(communityActivities, CARAVANS_WEIGHTS), 2);
}

function calculateCommunityProgramsScore(communityActivities) {
  return capBetween(communityScore(communityActivities, COMMUNITY_PROGRAMS_WEIGHTS), 2);
}

function calculateCharitableAssociationsScore(communityActivities) {
  return capBetween(communityScore(communityActivities, CHARITABLE_WEIGHTS), 2);
}

function calculatePublicServiceWorksScore(communityActivities) {
  return capBetween(communityScore(communityActivities, PUBLIC_SERVICE_WEIGHTS), 2);
}

function calculateNationalProjectsScore(communityActivities) {
  return capBetween(communityScore(communityActivities, NATIONAL_WEIGHTS), 3);
}

function calculateStudyProgramsScore(communityActivities) {
  return capBetween(communityScore(communityActivities, STUDY_WEIGHTS), 2);
}

// لجان الترقيات: درجة لكل لجنة، من غير cap مستقل (السقف على بلوك 5 كله)
function calculatePromotionCommitteeScore(communityActivities) {
  return Math.max(communityScore(communityActivities, PROMOTION_WEIGHTS), 0);
}

// الأنشطة الجامعية: من غير درجة (TODO)
function calculateUniversityActivitiesScore() {
  return 0;
}

function calculateStudentCommunityActivitiesScore(communityActivities) {
  return Math.max(communityScore(communityActivities, STUDENT_WEIGHTS_V1), 0);
}

// قسم ب القديم (V1): 5 سنين، tier القديمة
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
    if (tier === "isScopusDrafted") score += 3;
    else if (tier === "isWosDrafted") score += 4;
    else if (tier === "isFromOneToThree") score += 1;
    else if (tier === "isFromFourToSeven") score += 2;
  }
  return capBetween(score, 16);
}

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
    // أول أو مراسل = 0.5 (وليس 1 لكليهما). نقبل "اول" بدون همزة وبالهمزة
    if (["باحث اول", "باحث أول", "باحث مراسل"].includes(entry.journalRole)) score += 0.5;
  }
  return capBetween(score, 4);
}

// الإجمالي بسقوف V2 (بنود 1-5 = 7، بلوك 6 = 10، الإجمالي = 45) — كما في مسار الكنترولر
function calculateSectionCScore(sa, communityActivities, administrativePositions) {
  if (!sa) sa = {};
  if (!communityActivities && sa.communityActivities) communityActivities = sa.communityActivities;
  if (!administrativePositions && sa.administrativePositions) administrativePositions = sa.administrativePositions;
  if (!Array.isArray(communityActivities)) communityActivities = [];
  if (!Array.isArray(administrativePositions)) administrativePositions = [];

  const awards = calculateAwardsScoreV2(sa.awardsGrantsPatents, HUMAN_LIMITS_V2);
  const body = calculateBodyMembershipScoreV2(sa.scientificBodyMembership);
  const conf = calculateConferenceScoreV2(sa.conferenceParticipation, HUMAN_LIMITS_V2);
  const thesis = calculateThesisScoreV2(sa.thesisSupervision?.isSupervised?.count, HUMAN_LIMITS_V2);
  const combined = calculateCombinedGroupScoreV2(sa, HUMAN_LIMITS_V2);
  const quality = calculateQualityScore(communityActivities);
  const admin = calculateAdminPositionsScore(administrativePositions);
  const caravans = calculateCaravansConsultationsScore(communityActivities);
  const community = calculateCommunityProgramsScore(communityActivities);
  const charitable = calculateCharitableAssociationsScore(communityActivities);
  const publicService = calculatePublicServiceWorksScore(communityActivities);
  const national = calculateNationalProjectsScore(communityActivities);
  const study = calculateStudyProgramsScore(communityActivities);
  const university = calculateUniversityActivitiesScore(communityActivities);
  const student = calculateStudentCommunityActivitiesScoreV2(communityActivities, HUMAN_LIMITS_V2);
  const promotion = calculatePromotionCommitteeScore(communityActivities);

  const combinedWithPromotion = Math.min(combined + promotion, HUMAN_LIMITS_V2.combinedGroupScore.total);
  const block6 = quality + admin + caravans + community + charitable + publicService + national + study + student;
  const cappedBlock6 = capBetween(block6, HUMAN_LIMITS_V2.block6.total);

  const total = awards + body + conf + thesis + combinedWithPromotion + cappedBlock6 + university;
  return capBetween(total, HUMAN_LIMITS_V2.sectionB.total);
}

// قسم أ القديم (V1): بدون فلتر سنين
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
  return capBetween(score, 20);
}

// ───────── V2: الأبحاث (قسم أ الجديد = 55) ─────────

// أ-1: أبحاث المجلس الأعلى (آخر 5 سنين) — الدرجة [متخصصة, غير متخصصة] حسب شريحة التقييم
function calculateCouncilResearchScoreV2(entries, now) {
  if (!Array.isArray(entries)) return 0;
  const recent = filterResearchEntriesWithinFiveYears(entries, now);
  const table = {
    "7": { true: 5, false: 4 },
    "5-6": { true: 4, false: 3 },
    "3-4": { true: 3, false: 2 },
    "1-2": { true: 2, false: 1 },
  };
  let score = 0;
  for (const entry of recent) {
    if (!entry) continue;
    const row = Object.hasOwn(table, entry.councilRatingBand) ? table[entry.councilRatingBand] : null;
    if (!row) continue;
    score += row[String(entry.isSpecialized === true)];
  }
  return capBetween(score, 20);
}

// أ-2: الأبحاث الدولية (آخر 5 سنين) — الربع × الدور × متخصصة/غير متخصصة
function calculateInternationalResearchScoreV2(entries, now) {
  if (!Array.isArray(entries)) return 0;
  const recent = filterResearchEntriesWithinFiveYears(entries, now);
  const table = {
    q1: { "وحيد": { true: 7, false: 6 }, "مراسل": { true: 6, false: 5 }, "مشارك": { true: 5, false: 4 } },
    q2: { "وحيد": { true: 6, false: 5 }, "مراسل": { true: 5, false: 4 }, "مشارك": { true: 4, false: 3 } },
    q3: { "وحيد": { true: 5, false: 4 }, "مراسل": { true: 4, false: 3 }, "مشارك": { true: 3, false: 2 } },
    q4: { "وحيد": { true: 4, false: 3 }, "مراسل": { true: 3, false: 2 }, "مشارك": { true: 2, false: 1 } },
  };
  let score = 0;
  for (const entry of recent) {
    if (!entry) continue;
    if (!Object.hasOwn(table, entry.quartile)) continue;
    const byRole = table[entry.quartile];
    if (!Object.hasOwn(byRole, entry.researcherRole)) continue;
    score += byRole[entry.researcherRole][String(entry.isSpecialized === true)];
  }
  return capBetween(score, 35);
}

// ───────── V2: قسم ب الجديد = 45 ─────────

function capBlock6V2(scores) {
  if (typeof scores !== "number") return 0;
  return Math.min(Math.max(scores, 0), 10);
}

function aggregateSectionB(scores, limits) {
  const capTotal = (limits && limits.sectionBTotal) ? limits.sectionBTotal : 45;
  const itemCap = (limits && (limits.awardsGrantsPatents || limits.awardsGrantsPatents === 0)) ? (typeof limits.awardsGrantsPatents === "object" ? (limits.awardsGrantsPatents.total ?? 5) : (limits.awardsGrantsPatents ?? 5)) : 5;
  if (!scores || typeof scores !== "object") return 0;
  const awards = Math.min(Number(scores.awards || scores.awardsGrantsPatents || 0), itemCap);
  const body = Math.min(Number(scores.body || scores.scientificBodyMembership || 0), itemCap);
  const conf = Math.min(Number(scores.conf || scores.conferenceParticipation || 0), itemCap);
  const thesis = Math.min(Number(scores.thesis || scores.thesisSupervision || 0), itemCap);
  const combinedCap = (limits && limits.combinedGroupScore && limits.combinedGroupScore.total) ? 7 : 5;
  const combined = Math.min(Number(scores.combined || scores.combinedGroupScore || 0), combinedCap);
  const promotion = Number(scores.promotion || 0);
  const combinedWithPromotionCap = (limits && limits.combinedGroupScore && limits.combinedGroupScore.total) ? 7 : 5;
  const combinedWithPromotion = Math.min(Math.max(combined + promotion, 0), combinedWithPromotionCap);
  const block6Raw = Number(scores.block6 || 0);
  const cappedBlock6 = Math.min(Math.max(block6Raw, 0), 10);
  const university = Number(scores.university || scores.universityActivities || 0);
  const total = awards + body + conf + thesis + combinedWithPromotion + cappedBlock6 + university;
  return Math.min(Math.max(total, 0), capTotal);
}

// بنود 1-5: السقف من limits (HUMAN_LIMITS_V2 = 7). بدون limits يعود إلى سقف V1 (5)
const itemCapOf = (limits, key, fallback) => limits?.[key]?.total ?? fallback;

function calculateAwardsScoreV2(agp, limits) {
  return capBetween(awardsRaw(agp), itemCapOf(limits, "awardsGrantsPatents", 5));
}

function calculateThesisScoreV2(thesisCount, limits) {
  return capBetween(thesisRaw(thesisCount), itemCapOf(limits, "thesisSupervision", 5));
}

// الهيئات: دولية 1، جمعية متخصصة 0.5، محلية 0.5 — السقف 7
function calculateBodyMembershipScoreV2(body) {
  if (!body || typeof body !== "object") return 0;
  const cap = HUMAN_LIMITS_V2?.scientificBodyMembership?.total ?? 7;
  const score =
    num(body.isInternational?.count) * 1 +
    num(body.isSpecial?.count) * 0.5 +
    num(body.isLocal?.count) * 0.5;
  return capBetween(score, cap);
}

function calculateConferenceScoreV2(conf, limits) {
  return capBetween(conferenceRaw(conf), itemCapOf(limits, "conferenceParticipation", 5));
}

// مكونات بلوك 5 بدون لجان الترقيات (يضيفها الكنترولر ويقصها عند 7)
function calculateCombinedGroupBreakdownV2(sa) {
  if (!sa) {
    return { publicationsScore: 0, reviewActivitiesScore: 0, translationWorksScore: 0, fundedResearchScore: 0, raw: 0 };
  }
  return combinedComponents(sa, 1, 0.5);
}

function calculateCombinedGroupScoreV2(sa, limits) {
  if (!sa) return 0;
  return capBetween(calculateCombinedGroupBreakdownV2(sa).raw, itemCapOf(limits, "combinedGroupScore", 5));
}

// الأنشطة الطلابية: درجتين للنشاط، والبند كله مقصوص عند 2
function calculateStudentCommunityActivitiesScoreV2(communityActivities, limits) {
  const score = communityScore(communityActivities, STUDENT_WEIGHTS_V2);
  return capBetween(score, itemCapOf(limits, "studentCommunityActivities", 2));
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
  filterResearchEntriesWithinFiveYears,
  calculateCouncilResearchScoreV2,
  calculateInternationalResearchScoreV2,
  capBlock6V2,
  aggregateSectionB,
  calculateAwardsScoreV2,
  calculateThesisScoreV2,
  calculateBodyMembershipScoreV2,
  calculateConferenceScoreV2,
  calculateCombinedGroupBreakdownV2,
  calculateCombinedGroupScoreV2,
  calculateStudentCommunityActivitiesScoreV2,
};