const { sanitizeResearchEvaluations } = require("../researchEvaluationRows");
// المحرّك الوحيد لحساب درجات جائزتي التشجيعية والتقديرية (العلوم الإنسانية).
// الاستمارتان تختلفان في السقوف والبنود فقط، وكل اختلاف يأتي من ملف config
// الخاص بالجائزة. لا توجد أي نسخة ثانية من جداول الدرجات أو منطق الحساب هنا.

const {
  RECENT_YEARS_WINDOW,
  isWithinRecentWindow,
  submissionDateOf,
} = require("../encouraging/general/evaluationLimits");

const toNum = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (value) => Math.round(value * 100) / 100;
const cap = (value, max) => Math.min(max, Math.max(0, round2(value)));
const clamp = cap;

const titlesOf = (entry) =>
  (Array.isArray(entry?.title) ? entry.title : [entry?.title]).filter(Boolean);

// عدّاد بند نشاط: العنصر غير المفعّل = 0، والناقص عدّاده = 1
const flagCount = (flag) => {
  if (!flag) return 0;
  const n = Number(flag.count);
  if (Number.isFinite(n)) return Math.max(0, n);
  return flag.active === true ? 1 : 0;
};

const rolesOf = (entry) => {
  if (Array.isArray(entry?.researcherRoles) && entry.researcherRoles.length > 0) {
    return entry.researcherRoles;
  }
  const roles = [];
  if (entry?.researcherRole) roles.push(entry.researcherRole);
  if (entry?.isFirstAuthor === true) roles.push("باحث اول");
  if (entry?.isCorrespondingAuthor === true) roles.push("باحث مراسل");
  return roles;
};

const isFirstAndCorresponding = (entry) => {
  if (entry?.researcherRole === "وحيد") return true;
  const roles = rolesOf(entry);
  const first = roles.some((role) => role === "باحث اول" || role === "باحث أول");
  const corresponding = roles.includes("باحث مراسل");
  return first && corresponding;
};

const internationalRoleOf = (entry) => {
  if (entry?.researcherRole) return entry.researcherRole;
  const roles = rolesOf(entry);
  if (roles.includes("باحث مراسل")) return "مراسل";
  if (roles.some((role) => role === "باحث اول" || role === "باحث أول")) return "وحيد";
  return "مشارك";
};

const isRecent = (entry, referenceDate) =>
  isWithinRecentWindow(entry?.publishDate, referenceDate);

const councilEntryScore = (entry, tables) => {
  if (!entry) return 0;
  const row = tables.COUNCIL_TABLE[entry.councilRatingBand];
  if (row) return row[String(entry.isSpecialized === true)] ?? 0;
  if (entry.isScopusIndexed === true) return tables.SCOPUS_INDEXED_POINTS;
  return 0;
};

const internationalEntryScore = (entry, tables) => {
  if (!entry) return 0;
  const byRole = tables.INTERNATIONAL_TABLE[entry.quartile];
  const role = internationalRoleOf(entry);
  if (byRole?.[role]) return byRole[role][String(entry.isSpecialized === true)] ?? 0;
  if (entry.isScopusIndexed === true) return tables.SCOPUS_INDEXED_POINTS;
  return 0;
};

// قسم «التقييم العلمي للبحوث الدولية» (التشجيعية): 3 Scoups / 2 مجلس 4-7 / 1 مجلس 1-3
const researchTypeScoreOf = (entry, tables) => {
  if (!entry) return 0;
  if (entry.quartile || entry.isScopusIndexed === true) {
    return tables.SCOPUS_INDEXED_POINTS;
  }
  if (entry.councilRatingBand === "1-2") return 1;
  if (tables.COUNCIL_TABLE[entry.councilRatingBand]) return 2;
  return 0;
};

const communityScoreOf = (entries, tables) => {
  if (!Array.isArray(entries)) return 0;
  let score = 0;
  for (const entry of entries) {
    if (!entry) continue;
    const count = Number(entry.count) > 0 ? Number(entry.count) : 1;
    for (const title of titlesOf(entry)) {
      if (title === "مناصب إدارية") continue;
      score += (tables.COMMUNITY_ACTIVITY_WEIGHTS[title] || 0) * count;
    }
  }
  return score;
};

const administrativeScoreOf = (entries, tables) => {
  if (!Array.isArray(entries)) return 0;
  let score = 0;
  for (const entry of entries) {
    if (!entry) continue;
    if (!titlesOf(entry).includes("مناصب إدارية")) continue;
    const position = String(entry.administrativePosition || "").trim();
    score += tables.ADMINISTRATIVE_WEIGHTS[position] || 0;
  }
  return score;
};

// ───────── بنود النشاط العلمي ─────────

const scoreAwards = (activity, tables, config) => {
  const agp = activity.awardsGrantsPatents || {};
  const localWeight = config.weights?.localAward ?? 0;
  return round2(
    tables.AWARDS_POINTS.global *
      (flagCount(agp.isGlobal?.award) +
        flagCount(agp.isGlobal?.grants) +
        flagCount(agp.isGlobal?.patents)) +
      tables.AWARDS_POINTS.regional *
        (flagCount(agp.isRegional?.award) + flagCount(agp.isRegional?.grants)) +
      localWeight * flagCount(agp.isLocal?.award),
  );
};

const scoreBodies = (activity, tables, config) => {
  const body = activity.scientificBodyMembership || {};
  const localWeight = config.weights?.localBodyMembership ?? 0.5;
  return round2(
    tables.BODY_POINTS.international * flagCount(body.isInternational) +
      tables.BODY_POINTS.specialized * flagCount(body.isSpecial) +
      localWeight * flagCount(body.isLocal),
  );
};

const scoreConferences = (activity, tables) => {
  const conf = activity.conferenceParticipation || {};
  return round2(
    tables.CONFERENCE_POINTS.international *
      flagCount(conf.isInternationalConference) +
      tables.CONFERENCE_POINTS.local * flagCount(conf.isLocalConference) +
      tables.CONFERENCE_POINTS.participating *
        flagCount(conf.isParticipatingConference) +
      tables.CONFERENCE_POINTS.internationalExhibition *
        flagCount(conf.isInternationalArtsExhibition) +
      tables.CONFERENCE_POINTS.localExhibition *
        flagCount(conf.isLocalArtsExhibition),
  );
};

const publishedWorksScore = (activity, tables) =>
  (Array.isArray(activity.publishedWorks) ? activity.publishedWorks : []).reduce(
    (sum, work) => sum + (tables.BOOK_POINTS[work?.scope] || 0),
    0,
  );

const reviewScore = (activity, tables) => {
  const review = activity.reviewActivities || {};
  return round2(
    tables.REVIEW_POINTS.international * flagCount(review.isInternational) +
      tables.REVIEW_POINTS.local * flagCount(review.isLocal) +
      tables.REVIEW_POINTS.thesis * flagCount(review.isThesis) +
      tables.REVIEW_POINTS.book * flagCount(review.isBook) +
      tables.REVIEW_POINTS.promotionCommittee *
        flagCount(review.isPromotionCommittee),
  );
};

const thesisScore = (activity, tables) => {
  const supervision =
    activity.thesisSupervision || activity.academicActivities?.thesisSupervision;
  return round2(tables.THESIS_POINT * flagCount(supervision?.isSupervised));
};

const translationScore = (activity, tables) =>
  round2(
    tables.TRANSLATION_POINT *
      flagCount(activity.academicActivities?.bookTranslation),
  );

const fundedScore = (activity, tables) => {
  const funded = activity.fundedResearch || {};
  return round2(
    tables.FUNDED_POINTS.main * flagCount(funded.isMain) +
      tables.FUNDED_POINTS.participant * flagCount(funded.isParticipant) +
      tables.FUNDED_POINTS.university * flagCount(funded.isUni) +
      tables.FUNDED_POINTS.centerOrLab * flagCount(funded.isCenterOrLab),
  );
};

const activityItemScore = (kind, activity, tables, config, communityEntries) => {
  switch (kind) {
    case "awardsGrantsPatents":
      return scoreAwards(activity, tables, config);
    case "scientificBodyMembership":
      return scoreBodies(activity, tables, config);
    case "conferenceParticipation":
      return scoreConferences(activity, tables);
    case "thesisSupervision":
      return thesisScore(activity, tables);
    case "academicZ2":
      return round2(
        thesisScore(activity, tables) +
          publishedWorksScore(activity, tables) +
          reviewScore(activity, tables) +
          translationScore(activity, tables),
      );
    case "combined":
      return round2(
        publishedWorksScore(activity, tables) +
          reviewScore(activity, tables) +
          fundedScore(activity, tables) +
          translationScore(activity, tables),
      );
    case "fundedResearch":
      return fundedScore(activity, tables);
    case "communityCombined":
      return round2(
        communityScoreOf(communityEntries, tables) +
          administrativeScoreOf(communityEntries, tables),
      );
    default:
      return 0;
  }
};

// ───────── الحساب الكامل من بيانات الطلب ─────────

const calculateHumanGrades = (application, config) => {
  const app = application || {};
  const activity = app.scientificActivity || {};
  const tables = config.tables;
  const referenceDate = submissionDateOf(app);
  const details = [];

  const councilEntries = (app.councilApprovedResearch || []).filter((entry) =>
    isRecent(entry, referenceDate),
  );
  const internationalEntries = (app.internationalResearchEvaluation || []).filter(
    (entry) => isRecent(entry, referenceDate),
  );

  const councilScore = round2(
    councilEntries.reduce(
      (sum, entry) => sum + councilEntryScore(entry, tables),
      0,
    ),
  );
  const internationalScore = round2(
    internationalEntries.reduce(
      (sum, entry) => sum + internationalEntryScore(entry, tables),
      0,
    ),
  );
  const publishingTotal = cap(
    councilScore + internationalScore,
    config.limits.publishing,
  );

  details.push({
    key: "councilApprovedResearchScore",
    formula: "Council rating table + international quartile table (last 5 years)",
    quantity: councilEntries.length + internationalEntries.length,
    councilScore,
    internationalScore,
    score: publishingTotal,
    limit: config.limits.publishing,
  });

  const evaluation = { councilApprovedResearchScore: publishingTotal };

  if (config.limits.researchEvaluation) {
    const limits = config.limits.researchEvaluation;
    const allResearch = [...councilEntries, ...internationalEntries];
    // نمط "table": كل بحث بدرجة جدوله كاملة (زي التقديرية)؛ النمط الافتراضي 3/2/1
    const councilSet = new Set(councilEntries);
    const entryScoreOf =
      config.researchDetail?.kind === "table"
        ? (entry) =>
            councilSet.has(entry)
              ? councilEntryScore(entry, tables)
              : internationalEntryScore(entry, tables)
        : (entry) => researchTypeScoreOf(entry, tables);
    const researchTypeScore = cap(
      allResearch.reduce((sum, entry) => sum + entryScoreOf(entry), 0),
      limits.researchTypeScore,
    );
    const researchRoleScore = cap(
      allResearch.reduce(
        (sum, entry) =>
          sum + (isFirstAndCorresponding(entry) ? limits.rolePoints : 0),
        0,
      ),
      limits.researchRoleScore,
    );
    evaluation.internationalResearchEvaluationScore = {
      researchTypeScore,
      researchRoleScore,
      total: cap(
        researchTypeScore + researchRoleScore,
        limits.total,
      ),
    };
    details.push(
      {
        key: "internationalResearchEvaluationScore.researchTypeScore",
        formula:
          config.researchDetail?.kind === "table"
            ? "Each research gets its full council/quartile table score (max 7 each), section cap per limits"
            : "Scopus=3, Council 4-7=2, Council 1-3=1 (max 12)",
        quantity: allResearch.length,
        score: researchTypeScore,
        limit: limits.researchTypeScore,
      },
      {
        key: "internationalResearchEvaluationScore.researchRoleScore",
        formula: "0.5 for each research where applicant is first and corresponding author",
        quantity: allResearch.filter(isFirstAndCorresponding).length,
        score: researchRoleScore,
        limit: limits.researchRoleScore,
      },
      {
        key: "internationalResearchEvaluationScore.total",
        formula: "researchTypeScore + researchRoleScore",
        score: evaluation.internationalResearchEvaluationScore.total,
        limit: limits.total,
      },
    );
  }

  const communityEntries = Array.isArray(activity.communityActivities)
    ? activity.communityActivities
    : [];

  const activityScore = { total: 0 };
  let activitySum = 0;
  for (const item of config.activityItems) {
    const value = cap(
      activityItemScore(item.kind, activity, tables, config, communityEntries),
      item.max,
    );
    activityScore[item.key] = value;
    activitySum += value;
    details.push({
      key: `scientificActivity.${item.key}`,
      formula: item.formula || item.kind,
      score: value,
      limit: item.max,
    });
  }
  activityScore.total = cap(activitySum, config.limits.activity.total);
  evaluation.scientificActivity = activityScore;
  details.push({
    key: "scientificActivity.total",
    formula: "sum of scientific activity items",
    score: activityScore.total,
    limit: config.limits.activity.total,
  });

  if (config.limits.community) {
    const limits = config.limits.community;
    const communitySub = cap(
      communityScoreOf(communityEntries, tables),
      limits.communityActivitiesSub,
    );
    const administrative = cap(
      administrativeScoreOf(communityEntries, tables),
      limits.administrativePositions,
    );
    evaluation.communityActivities = {
      communityActivitiesSub: communitySub,
      administrativePositions: administrative,
      total: cap(communitySub + administrative, limits.total),
    };
    details.push(
      {
        key: "communityActivities.communityActivitiesSub",
        formula: "weighted community activity titles",
        score: communitySub,
        limit: limits.communityActivitiesSub,
      },
      {
        key: "communityActivities.administrativePositions",
        formula: "president/VP/prestigious=5, dean/vice-dean=4, dept head/program director=3",
        score: administrative,
        limit: limits.administrativePositions,
      },
      {
        key: "communityActivities.total",
        formula: "communityActivitiesSub + administrativePositions",
        score: evaluation.communityActivities.total,
        limit: limits.total,
      },
    );
  }

  evaluation.finalScore = cap(
    publishingTotal +
      (evaluation.internationalResearchEvaluationScore?.total || 0) +
      activityScore.total +
      (evaluation.communityActivities?.total || 0),
    config.limits.finalScore,
  );
  details.push({
    key: "finalScore",
    formula: "sum of all sections",
    score: evaluation.finalScore,
    limit: config.limits.finalScore,
  });

  const researchScores = [...councilEntries, ...internationalEntries].map((entry) => {
    const councilSet = new Set(councilEntries);
    const perResearch =
      config.researchDetail.target === "publishing" ||
      config.researchDetail?.kind === "table"
        ? councilSet.has(entry)
          ? councilEntryScore(entry, tables)
          : internationalEntryScore(entry, tables)
        : researchTypeScoreOf(entry, tables);
    return {
      researchId: entry?._id,
      researchScore: perResearch,
      researcherRoleScore: isFirstAndCorresponding(entry)
        ? config.researchDetail.maxRoleScore
        : 0,
    };
  });

  return { evaluation, scoreDetails: details, researchScores };
};

// ───────── التحقق من درجات المحكّم ─────────

const normalizeResearchScores = (input, application, config) => {
  if (!Array.isArray(input) || input.length === 0) return null;

  const validIds = new Set(
    [
      ...(application?.councilApprovedResearch || []),
      ...(application?.internationalResearchEvaluation || []),
    ].map((entry) => String(entry?._id)),
  );

  const researchScores = input
    .filter((item) => item && validIds.has(String(item.researchId)))
    .map((item) => ({
      researchId: item.researchId,
      researchScore: cap(
        toNum(item.researchScore),
        config.researchDetail.maxResearchScore,
      ),
      researcherRoleScore: cap(
        toNum(item.researcherRoleScore),
        config.researchDetail.maxRoleScore,
      ),
    }));

  if (config.researchDetail.target === "publishing") {
    const total = cap(
      researchScores.reduce((sum, item) => sum + item.researchScore, 0),
      config.limits.publishing,
    );
    return {
      researchScores,
      patch: { councilApprovedResearchScore: total },
    };
  }

  const limits = config.limits.researchEvaluation;
  const researchTypeScore = cap(
    researchScores.reduce((sum, item) => sum + item.researchScore, 0),
    limits.researchTypeScore,
  );
  const researchRoleScore = cap(
    researchScores.reduce((sum, item) => sum + item.researcherRoleScore, 0),
    limits.researchRoleScore,
  );
  return {
    researchScores,
    patch: {
      internationalResearchEvaluationScore: {
        researchTypeScore,
        researchRoleScore,
        total: cap(researchTypeScore + researchRoleScore, limits.total),
      },
    },
  };
};

// ───────── تقييم المحكّم (نسخة مقصوصة على السقوف) ─────────

const normalizeEvaluation = (input = {}, application, config) => {
  const perResearch = normalizeResearchScores(
    input.researchScores,
    application,
    config,
  );

  const publishingCap = config.limits.publishing;
  const publishing = perResearch?.patch?.councilApprovedResearchScore !== undefined
    ? perResearch.patch.councilApprovedResearchScore
    : clamp(input.councilApprovedResearchScore, publishingCap);

  const evaluation = { councilApprovedResearchScore: publishing };

  if (config.limits.researchEvaluation) {
    const limits = config.limits.researchEvaluation;
    const patch = perResearch?.patch?.internationalResearchEvaluationScore;
    const type = patch
      ? patch.researchTypeScore
      : clamp(
          input.internationalResearchEvaluationScore?.researchTypeScore,
          limits.researchTypeScore,
        );
    const role = patch
      ? patch.researchRoleScore
      : clamp(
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

  evaluation.finalScore = clamp(
    publishing +
      (evaluation.internationalResearchEvaluationScore?.total || 0) +
      activity.total +
      (evaluation.communityActivities?.total || 0),
    config.limits.finalScore,
  );

  if (perResearch) evaluation.researchScores = perResearch.researchScores;

  const researchEvaluationRows = sanitizeResearchEvaluations(input.researchEvaluations);
  if (researchEvaluationRows) {
    evaluation.researchEvaluations = researchEvaluationRows;
  }
  return evaluation;
};

const decorateScoreDetails = (details, config) => {
  if (!Array.isArray(details)) return details;
  return details.map((detail) => {
    const info = config.scoreInfo?.[detail?.key] || {};
    return {
      ...detail,
      label: info.label,
      hint: info.hint,
      max: detail?.limit,
      suggested: detail?.score,
    };
  });
};

const upsertSuggestedGrades = async (application, config) => {
  const Grades = require(config.gradesModelPath);
  const { evaluation, scoreDetails } = calculateHumanGrades(application, config);
  return Grades.findOneAndUpdate(
    { application: application._id },
    {
      awardId: application.awardId,
      applicantId: application.applicantId,
      application: application._id,
      evaluation,
      scoreDetails,
    },
    { upsert: true, returnDocument: "after" },
  );
};

module.exports = {
  RECENT_YEARS_WINDOW,
  toNum,
  round2,
  cap,
  clamp,
  flagCount,
  titlesOf,
  rolesOf,
  isFirstAndCorresponding,
  isRecent,
  councilEntryScore,
  internationalEntryScore,
  researchTypeScoreOf,
  communityScoreOf,
  administrativeScoreOf,
  calculateHumanGrades,
  normalizeResearchScores,
  normalizeEvaluation,
  decorateScoreDetails,
  upsertSuggestedGrades,
};
