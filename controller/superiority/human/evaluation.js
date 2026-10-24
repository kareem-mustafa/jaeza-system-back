const mongoose = require("mongoose");
const Application = require("../../../models/superiority/human/application");
const Evaluation = require("../../../models/superiority/human/evaluation");
const {
  calculateGrades,
  upsertSuggestedGrades,
  decorateScoreDetails,
  EVALUATION_LIMITS: L,
} = require("../../../utils/superiority/human/generalSectorGrades");
const { JUDGE_PROFILE_FIELDS, ACADEMIC_NESTED_POPULATE } = require("../../../utils/academicRefs");
const { STATUS } = require("../../../utils/applicationStatus");
const { JUDGMENT_PENDING_STATUS } = require("../../../validators/superiority/humanEvaluationValidators");
const { JUDGE_PROGRESS_STATUS } = require("../../../utils/superiority/human/judgeProgress");
const { calculateAwardsScore, calculateThesisScore, calculateBodyMembershipScore, calculateConferenceScore, calculateCombinedGroupScore, calculateQualityScore, calculateAdminPositionsScore, calculateCaravansConsultationsScore, calculateCommunityProgramsScore, calculateCharitableAssociationsScore, calculatePublicServiceWorksScore, calculateNationalProjectsScore, calculateStudyProgramsScore, calculatePromotionCommitteeScore, calculateSectionCScore, calculateUniversityActivitiesScore, calculateStudentCommunityActivitiesScore, calculatePublicationTierScore, calculateResearchRoleScore, calculateCouncilResearchScore } = require("../../../utils/superiority/human/humanCScoring");

// ───────── utilities ─────────

const PRIVILEGED_ROLES = ["admin", "supervisor"];

const REPLACED_STATUS = "مستبدل";
const REJECTED_STATUS = "مرفوض";
// التقييمات دي بتتستبعد من المتوسط وعدّاد المحكّمين
const EXCLUDED_JUDGMENT_STATUSES = [REJECTED_STATUS, REPLACED_STATUS];

const PART1_KEYS = [
  "awardsGrantsPatents",
  "scientificBodyMembership",
  "conferenceParticipation",
  "thesisSupervision",
  "combinedGroupScore",
];
const BLOCK5_COMPONENT_KEYS = [
  "publicationsScore",
  "reviewActivitiesScore",
  "translationWorksScore",
  "fundedResearchScore",
];
const BLOCK6_KEYS = [
  "studyPrograms",
  "nationalProjects",
  "caravansConsultations",
  "communityPrograms",
  "charitableAssociations",
  "publicServiceWorks",
  "qualityActivities",
  "studentCommunityActivities",
  "administrativePositions",
];

// الحقول الكافية لحساب المتوسط والعدّادات (من غير تحميل التقييم كامل)
const SUMMARY_FIELDS = "judgmentId statusOfJudgment evaluation.finalScore";

// populate المحكّم على حقل judgmentId في التقييم
const EVALUATION_JUDGE_POPULATE = { path: "judgmentId", select: "name email role" };

const MSG = {
  INVALID_ID: "معرف غير صالح",
  APPLICATION_NOT_FOUND: "الطلب غير موجود",
  EVALUATION_NOT_FOUND: "التقييم غير موجود",
  FORBIDDEN_VIEW: "ليس لديك صلاحية عرض هذا التقييم",
  FORBIDDEN_EDIT: "ليس لديك صلاحية تعديل هذا التقييم",
  NOT_ASSIGNED_JUDGE: "أنت لست محكّمًا معيّنًا على هذا الطلب",
  EVALUATION_LOCKED: "التقييم مُقفل حاليًا",
  ALREADY_EVALUATED: "لقد قيّمت بالفعل هذا الطلب",
  CANNOT_EVALUATE_DRAFT: "لا يمكن تقييم الطلب وهو في مرحلة المسودة",
  EVALUATION_DELETED: "تم حذف التقييم بنجاح",
};

const toNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (v) => Math.round(v * 100) / 100;
const clamp = (v, max) => Math.min(max, Math.max(toNum(v), 0));

// ───────── التحكم في الوصول ─────────

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);
const userIdOf = (user) => String(user._id || user.id);
const idOf = (ref) => String(ref?._id || ref);

const isPrivileged = (role) => PRIVILEGED_ROLES.includes(role);
const fail = (res, statusCode, message, code) => res.status(statusCode).json({ success: false, message, code });
const ok = (res, data, statusCode = 200) => res.status(statusCode).json({ success: true, data });

const withErrorHandling = (handler) => async (req, res, next) => {
  try {
    await handler(req, res, next);
  } catch (err) {
    console.error(`[${handler.name}] ${err.message}`, err.stack);
    if (!res.headersSent) {
      return fail(res, 500, "خطأ داخلي في الخادم", "INTERNAL_ERROR");
    }
    next(err);
  }
};

const isCountedEvaluation = (evaluation) => !EXCLUDED_JUDGMENT_STATUSES.includes(evaluation?.statusOfJudgment);

const averageOf = (evaluations) => {
  const counted = evaluations.filter(isCountedEvaluation);
  const total = counted.reduce((sum, e) => sum + toNum(e.evaluation?.finalScore), 0);
  return { counted, average: counted.length ? round2(total / counted.length) : null };
};

const failLocked = (res) => fail(res, 403, MSG.EVALUATION_LOCKED, "EVALUATION_LOCKED");

const refreshApplicationScores = async (application) => {
  const evaluations = await Evaluation.find({ application: application._id }).select(SUMMARY_FIELDS).lean();
  const { counted, average } = averageOf(evaluations);
  const judgmentsBy = [...new Set(counted.map((e) => String(e.judgmentId)))];

  await Application.updateOne(
    { _id: application._id },
    average === null
      ? { $set: { judgmentsBy }, $unset: { finalAvgScore: 1 } }
      : { $set: { judgmentsBy, finalAvgScore: average } },
  );

  return evaluations;
};

const buildSummary = (application, evaluations) => {
  const { counted, average } = averageOf(evaluations);
  const { evaluation } = buildEvaluation({ ...calculateHumanScores(application) });

  return {
    suggested: { evaluation, scoreDetails: [] },
    finalAvgScore: average,
    evaluationsCount: counted.length,
    countedEvaluations: counted.length,
    totalEvaluationsCount: evaluations.length,
  };
};

const findApplicationOrFail = async (res, id) => {
  if (!isValidId(id)) return fail(res, 400, MSG.INVALID_ID);
  const application = await Application.findById(id);
  if (!application) return fail(res, 404, MSG.APPLICATION_NOT_FOUND);
  return application;
};

const isOwnerOf = (application, userId) => idOf(application.applicantId) === userId;
const isAssignedJudge = (application, userId) => application.judges?.some((j) => idOf(j.judge) === userId);
const hasJudgeFinished = (application, judgeId) => application.evaluations?.some((e) => idOf(e.judge) === judgeId && e.statusOfJudgment === "مقبول");

const canViewEvaluations = (application, user) => {
  if (isPrivileged(user.role)) return true;
  if (isOwnerOf(application, userIdOf(user))) return true;
  if (isAssignedJudge(application, userIdOf(user))) return true;
  return false;
};

const canViewGrades = (application, user) => {
  if (isPrivileged(user.role)) return true;
  if (isOwnerOf(application, userIdOf(user))) return true;
  return false;
};

// ───────── الدرجات ─────────

const calculateHumanScores = (application) => {
  if (!application) return {};
  const sa = application.scientificActivity || {};
  const scores = {};

  // 1. الجوائز والمنح وبراءات الاختراع: عالمي=2، إقليمي=1، محلي=0.5، cap عند 5
  const agp = sa.awardsGrantsPatents || {};
  const global = agp.isGlobal || {};
  const regional = agp.isRegional || {};
  const local = agp.isLocal || {};
  let awardsRaw = 0;
  awardsRaw += (Number(global.award?.count) || 0) * 2;
  awardsRaw += (Number(global.grants?.count) || 0) * 2;
  awardsRaw += (Number(global.patents?.count) || 0) * 2;
  awardsRaw += (Number(regional.award?.count) || 0) * 1;
  awardsRaw += (Number(regional.grants?.count) || 0) * 1;
  awardsRaw += (Number(local.award?.count) || 0) * 0.5;
  scores.awardsGrantsPatents = Math.min(Math.max(awardsRaw, 0), 5);

  // 2. الإشراف على الرسائل: 1 نقطة لكل رسالتين، cap عند 5
  const thesisCount = Number(sa.thesisSupervision?.isSupervised?.count) || 0;
  scores.thesisSupervision = Math.min(Math.floor(thesisCount / 2), 5);

  // 3. مجموعة المؤلفات+التحكيم+الترجمة+المشروعات: cap عند 5
  const scopeWeights = { international: 2, local: 1, chapter: 0.5, review: 0.5 };
  const publicationsScore = (sa.publishedWorks || []).reduce((sum, w) => sum + (scopeWeights[w.scope] || 0), 0);
  const review = sa.reviewActivities || {};
  const reviewScore = (Number(review.isInternational?.count) || 0) * 1 + (Number(review.isThesis?.count) || 0) * 0.5 + (Number(review.isBook?.count) || 0) * 0.5;
  const translationCount = Number(sa.academicActivities?.bookTranslation?.count) || 0;
  const translationScore = translationCount > 0 ? 3 : 0; // 3 نقاط إجماليًا
  const funded = sa.fundedResearch || {};
  const fundedScore = (Number(funded.isMain?.count) || 0) * 2 + (Number(funded.isParticipant?.count) || 0) * 1;
  const promotionCount = (sa.communityActivities || []).reduce((sum, e) => {
  const titles = Array.isArray(e.title) ? e.title : [e.title];
  const c = Number(e.count) || 1;
  return sum + (titles.includes('عضوية لجان ترقيات') ? c : 0);
}, 0);
  const combinedRaw = publicationsScore + reviewScore + translationScore + fundedScore + promotionCount * 1;
  scores.combinedGroupScore = Math.min(Math.max(combinedRaw, 0), 5);
  scores.publicationsScore = publicationsScore;
  scores.reviewActivitiesScore = reviewScore;
  scores.translationWorksScore = translationScore;
  scores.fundedResearchScore = fundedScore;

  // 4. الانضمام لهيئات النشر: عالمي=1، خاص=1، محلي=0.5، cap عند 5
  const body = sa.scientificBodyMembership || {};
  const bodyScore = (Number(body.isInternational?.count) || 0) * 1 + (Number(body.isSpecial?.count) || 0) * 1 + (Number(body.isLocal?.count) || 0) * 0.5;
  scores.scientificBodyMembership = Math.min(Math.max(bodyScore, 0), 5);

  // 5. المؤتمرات: عالمي=1، محلي=0.5، تنظيم/تنظيم الجلسات=0.5، معرض=0.5، cap عند 5
  const conf = sa.conferenceParticipation || {};
  const confScore = (Number(conf.isInternationalConference?.count) || 0) * 1 + (Number(conf.isLocalConference?.count) || 0) * 0.5 + (Number(conf.isParticipatingConference?.count) || 0) * 0.5 + (Number(conf.isInternationalArtsExhibition?.count) || 0) * 0.5 + (Number(conf.isLocalArtsExhibition?.count) || 0) * 0.5;
  scores.conferenceParticipation = Math.min(Math.max(confScore, 0), 5);

  // 6. الجودة: مدير وحدة=3، رئيس معيار=2، عضو=1 (لا cap مستقل؛ جزء من cap 15 لبلوك 6)
  const communityActivities = sa.communityActivities || [];
  let qualityScore = 0;
  for (const entry of communityActivities) {
    const titles = Array.isArray(entry.title) ? entry.title : [entry.title];
    const count = Number(entry.count) || 1;
    for (const title of titles) {
      if (title === 'مدير وحدة الجودة بالكلية') qualityScore += 3 * count;
      else if (title === 'رئيس معيار') qualityScore += 2 * count;
      else if (title === 'عضو بأحد المعايير') qualityScore += 1 * count;
    }
  }
  scores.qualityActivities = Math.max(qualityScore, 0);

  // 7. المناصب: رئيس جامعة/نائب رئيس=5، عميد=4، رئيس قسم=3 (لا cap مستقل؛ جزء من cap 15 لبلوك 6)
  const adminPositions = sa.administrativePositions || [];
  const adminWeights = { 'رئيس جامعة': 5, 'نائب رئيس جامعة': 5, 'مناصب مرموقة خارج الجامعة': 5, 'عميد كلية': 4, 'وكيل كلية': 4, 'رئيس قسم': 3, 'مدير برنامج أكاديمي': 3 };
  let adminScore = 0;
  for (const entry of adminPositions) {
    const titles = Array.isArray(entry.title) ? entry.title : [entry.title];
    for (const title of titles) {
      adminScore += adminWeights[title] || 0;
    }
  }
  scores.administrativePositions = Math.max(adminScore, 0);

  // 8. القوافل/الاستشارات: 2 لكل منها، cap عند 2
  let caravansScore = 0;
  for (const entry of communityActivities) {
    const titles = Array.isArray(entry.title) ? entry.title : [entry.title];
    const count = Number(entry.count) || 1;
    for (const title of titles) {
      if (title === 'القوافل' || title === 'استشارات وخدمات مجتمعية') {
        caravansScore += 2 * count;
      }
    }
  }
  scores.caravansConsultations = Math.min(Math.max(caravansScore, 0), 2);

  // 9. البرامج: 2 لكل منها، cap عند 2
  let communityScore = 0;
  for (const entry of communityActivities) {
    const titles = Array.isArray(entry.title) ? entry.title : [entry.title];
    const count = Number(entry.count) || 1;
    for (const title of titles) {
      if (title === 'برامج ذات مردود مجتمعي') {
        communityScore += 2 * count;
      }
    }
  }
  scores.communityPrograms = Math.min(Math.max(communityScore, 0), 2);

  // 10. الجمعيات الخيرية: 2 لكل منها، cap عند 2
  let charitableScore = 0;
  for (const entry of communityActivities) {
    const titles = Array.isArray(entry.title) ? entry.title : [entry.title];
    const count = Number(entry.count) || 1;
    for (const title of titles) {
      if (title === 'الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني') {
        charitableScore += 2 * count;
      }
    }
  }
  scores.charitableAssociations = Math.min(Math.max(charitableScore, 0), 2);

  // 11. الأعمال الخيرية: 2 لكل منها، cap عند 2
  let publicServiceScore = 0;
  for (const entry of communityActivities) {
    const titles = Array.isArray(entry.title) ? entry.title : [entry.title];
    const count = Number(entry.count) || 1;
    for (const title of titles) {
      if (title === 'مشاركة في أعمال إنشائية' || title === 'مشاركة في أعمال إنسانية') {
        publicServiceScore += 2 * count;
      }
    }
  }
  scores.publicServiceWorks = Math.min(Math.max(publicServiceScore, 0), 2);

  // 12. المشاريع القومية: 3 لكل منها، cap عند 3
  let nationalScore = 0;
  for (const entry of communityActivities) {
    const titles = Array.isArray(entry.title) ? entry.title : [entry.title];
    const count = Number(entry.count) || 1;
    for (const title of titles) {
      if (title === 'المشاريع القومية') {
        nationalScore += 3 * count;
      }
    }
  }
  scores.nationalProjects = Math.min(Math.max(nationalScore, 0), 3);

  // 13. البرامج الدراسية: 2 لكل منها، cap عند 2
  let studyScore = 0;
  for (const entry of communityActivities) {
    const titles = Array.isArray(entry.title) ? entry.title : [entry.title];
    const count = Number(entry.count) || 1;
    for (const title of titles) {
      if (title === 'المشاركة في إعداد وتنفيذ البرامج الدراسية') {
        studyScore += 2 * count;
      }
    }
  }
  scores.studyPrograms = Math.min(Math.max(studyScore, 0), 2);

  // 14. الأنشطة الجامعية: بدون درجة (TODO)
  scores.universityActivities = 0;

  // 15. الأنشطة الطلابية: 1 لكل نشاط، cap عند 2
  let studentScore = 0;
  for (const entry of communityActivities) {
    const titles = Array.isArray(entry.title) ? entry.title : [entry.title];
    const count = Number(entry.count) || 1;
    for (const title of titles) {
      if (title === 'أنشطة طلابية ومجتمعية') {
        studentScore += 1 * count;
      }
    }
  }
  scores.studentCommunityActivities = Math.max(studentScore, 0);

  // قسم ب: التقييم العلمي للبحوث الدولية (server-side)
  const intlResearch = application.internationalResearchEvaluation || [];
  const publicationTierScore = calculatePublicationTierScore(intlResearch);
  const researchRoleScore = calculateResearchRoleScore(intlResearch);
  const intlTotal = Math.min(researchRoleScore + publicationTierScore, L.internationalResearchEvaluationScore.total);

  // قسم أ: بحوث معتمدة من المجلس (server-side)
  const councilApprovedResearchScore = calculateCouncilResearchScore(application.councilApprovedResearch);

  return {
    councilApprovedResearchScore,
    scientificActivity: scores,
    internationalResearchEvaluationScore: {
      total: intlTotal,
      researchRoleScore,
      publicationTierScore,
    },
  };
};

const buildEvaluation = ({ councilApprovedResearchScore = 0, internationalResearchEvaluationScore = {}, scientificActivity = {} } = {}) => {
  // القسم أ
  const sectionA = clamp(councilApprovedResearchScore, L.councilApprovedResearchScore.total);

  // القسم ب: التقييم العلمي للبحوث الدولية (server-side من calculateHumanScores، يتجاهل قيم الـ client)
  const intlLimits = L.internationalResearchEvaluationScore;
  const researchRoleScore = clamp(internationalResearchEvaluationScore.researchRoleScore, intlLimits.researchRoleScore);
  const publicationTierScore = clamp(internationalResearchEvaluationScore.publicationTierScore, intlLimits.publicationTierScore);
  const international = {
    researchRoleScore,
    publicationTierScore,
    total: clamp(researchRoleScore + publicationTierScore, intlLimits.total),
  };

  // القسم ج
  const part2Max = L.part2Total.total;
  const activity = {};

  let part1Sum = 0;
  for (const key of PART1_KEYS) {
    activity[key] = clamp(scientificActivity[key], L[key].total);
    part1Sum += activity[key];
  }

  // مكونات بلوك 5: بتتخزن للعرض بس، وما بتدخلش في المجموع
  for (const key of BLOCK5_COMPONENT_KEYS) {
    activity[key] = clamp(scientificActivity[key], Infinity);
  }

  let block6Sum = 0;
  for (const key of BLOCK6_KEYS) {
    const itemMax = L[key]?.total ?? part2Max; // الجودة والمناصب والطلابية: بدون حد فردي
    activity[key] = clamp(scientificActivity[key], itemMax);
    block6Sum += activity[key];
  }
  activity.universityActivities = 0; // TODO: من غير درجة

  const scientificActivityTotal = clamp(part1Sum + Math.min(block6Sum, part2Max), L.scientificActivityTotal.total);
  const finalScore = clamp(sectionA + international.total + scientificActivityTotal, L.finalScore);

  return {
    councilApprovedResearchScore: sectionA,
    internationalResearchEvaluationScore: international,
    scientificActivity: activity,
    scientificActivityTotal,
    finalScore,
  };
};

// ───────── مسارات API ─────────

// اقتراح الدرجات (الإدارة بتطلبها للتصحيح)
const getSuggestedGrades = withErrorHandling(async (req, res) => {
  const application = await findApplicationOrFail(res, req.params.id);
  if (!application) return;

  if (!canViewGrades(application, req.user)) return fail(res, 403, MSG.FORBIDDEN_VIEW);

  const { evaluation, scoreDetails } = calculateGrades(application);
  upsertSuggestedGrades(application).catch((err) =>
    console.error("getSuggestedGrades: فشل حفظ Grades", err.message),
  );

  return ok(res, {
    evaluation,
    scoreDetails: decorateScoreDetails(scoreDetails, application),
    limits: L,
    status: application.status,
    referenceCode: application.referenceCode ?? null,
    finalAvgScore: isPrivileged(req.user.role) ? application.finalAvgScore ?? null : null,
  });
});

// تقييم محكّم
const createEvaluation = withErrorHandling(async (req, res) => {
  const application = await findApplicationOrFail(res, req.params.id);
  if (!application) return;

  const requesterId = userIdOf(req.user);
  if (req.user.role !== "judge" || !isAssignedJudge(application, requesterId)) {
    return fail(res, 403, MSG.NOT_ASSIGNED_JUDGE);
  }
  if (application.status === STATUS.DRAFT) return fail(res, 400, MSG.CANNOT_EVALUATE_DRAFT);
  if (application.status === STATUS.EVALUATED || hasJudgeFinished(application, requesterId)) {
    return failLocked(res);
  }

  const alreadyEvaluated = await Evaluation.exists({ application: application._id, judgmentId: requesterId });
  if (alreadyEvaluated) return fail(res, 409, MSG.ALREADY_EVALUATED, "ALREADY_EVALUATED");

  const evaluation = new Evaluation({
    awardId: application.awardId,
    applicantId: application.applicantId,
    judgmentId: requesterId,
    application: application._id,
    evaluation: buildEvaluation({ ...req.body.evaluation, ...calculateHumanScores(application) }),
    statusOfJudgment: JUDGMENT_PENDING_STATUS,
  });

  try {
    await evaluation.save();
  } catch (err) {
    if (err?.code === 11000) return fail(res, 409, MSG.ALREADY_EVALUATED, "ALREADY_EVALUATED");
    throw err;
  }

  const evaluations = await refreshApplicationScores(application);
  return ok(res, { evaluation, summary: buildSummary(application, evaluations) }, 201);
});

// تعديل تقييم
const updateEvaluation = withErrorHandling(async (req, res) => {
  const { id, evaluationId } = req.params;
  if (!isValidId(id) || !isValidId(evaluationId)) return fail(res, 400, MSG.INVALID_ID);

  const [application, evaluation] = await Promise.all([
    Application.findById(id),
    Evaluation.findOne({ _id: evaluationId, application: id }),
  ]);
  if (!application) return fail(res, 404, MSG.APPLICATION_NOT_FOUND);
  if (!evaluation) return fail(res, 404, MSG.EVALUATION_NOT_FOUND);

  if (String(evaluation.judgmentId) !== userIdOf(req.user)) return fail(res, 403, MSG.FORBIDDEN_EDIT);
  if (
    application.status === STATUS.EVALUATED ||
    evaluation.lockedByJudgeAt ||
    evaluation.statusOfJudgment !== JUDGMENT_PENDING_STATUS
  ) {
    return failLocked(res);
  }

  evaluation.evaluation = buildEvaluation({ ...req.body.evaluation, ...calculateHumanScores(application) });
  await evaluation.save();

  const evaluations = await refreshApplicationScores(application);
  return ok(res, { evaluation, summary: buildSummary(application, evaluations) });
});

// قرار الـ supervisor على تقييم محكّم: قبول / رفض / استبدال
const updateJudgmentStatus = withErrorHandling(async (req, res) => {
  const { id, evaluationId } = req.params;
  if (!isValidId(evaluationId)) return fail(res, 400, MSG.INVALID_ID);

  const application = await findApplicationOrFail(res, id);
  if (!application) return;

  const evaluation = await Evaluation.findOneAndUpdate(
    { _id: evaluationId, application: application._id },
    { $set: { statusOfJudgment: req.body.statusOfJudgment } },
    { new: true, runValidators: true },
  );
  if (!evaluation) return fail(res, 404, MSG.EVALUATION_NOT_FOUND);

  const evaluations = await refreshApplicationScores(application);
  return ok(res, { evaluation, summary: buildSummary(application, evaluations) });
});

// حذف تقييم
const deleteEvaluation = withErrorHandling(async (req, res) => {
  const { id, evaluationId } = req.params;
  if (!isValidId(evaluationId)) return fail(res, 400, MSG.INVALID_ID);

  const application = await findApplicationOrFail(res, id);
  if (!application) return;

  const evaluation = await Evaluation.findOneAndDelete({ _id: evaluationId, application: application._id });
  if (!evaluation) return fail(res, 404, MSG.EVALUATION_NOT_FOUND);

  const evaluations = await refreshApplicationScores(application);
  return ok(res, { summary: buildSummary(application, evaluations), message: MSG.EVALUATION_DELETED });
});

// عرض كل التقييمات (للإدارة)
const getAllEvaluations = withErrorHandling(async (req, res) => {
  const application = await findApplicationOrFail(res, req.params.id);
  if (!application) return;

  const evaluations = await Evaluation.find({ application: application._id })
    .populate(EVALUATION_JUDGE_POPULATE)
    .sort({ createdAt: -1 })
    .lean();

  return ok(res, { evaluations, summary: buildSummary(application, evaluations) });
});

// تقييم المحكّم الحالي
const getMyEvaluation = withErrorHandling(async (req, res) => {
  const { id } = req.params;
  if (!isValidId(id)) return fail(res, 400, MSG.INVALID_ID);

  const [applicationExists, evaluation] = await Promise.all([
    Application.exists({ _id: id }),
    Evaluation.findOne({ application: id, judgmentId: userIdOf(req.user) }).lean(),
  ]);
  if (!applicationExists) return fail(res, 404, MSG.APPLICATION_NOT_FOUND);
  if (!evaluation) return fail(res, 404, MSG.EVALUATION_NOT_FOUND);

  return ok(res, { evaluation });
});

// ملخص التقييمات: الإدارة بتشوف الكل، والمحكّم بيشوف ملخص مجمّع + تقييمه هو بس
const getEvaluationSummary = withErrorHandling(async (req, res) => {
  const application = await findApplicationOrFail(res, req.params.id);
  if (!application) return;

  if (!canViewEvaluations(application, req.user)) return fail(res, 403, MSG.FORBIDDEN_VIEW);

  if (isPrivileged(req.user.role)) {
    const evaluations = await Evaluation.find({ application: application._id })
      .populate(EVALUATION_JUDGE_POPULATE)
      .sort({ createdAt: -1 })
      .lean();
    return ok(res, { ...buildSummary(application, evaluations), evaluations });
  }

  const [evaluations, mine] = await Promise.all([
    Evaluation.find({ application: application._id }).select(SUMMARY_FIELDS).lean(),
    Evaluation.findOne({ application: application._id, judgmentId: userIdOf(req.user) })
      .populate(EVALUATION_JUDGE_POPULATE)
      .lean(),
  ]);

  return ok(res, { ...buildSummary(application, evaluations), finalAvgScore: null, mine });
});

module.exports = {
  getSuggestedGrades,
  createEvaluation,
  updateEvaluation,
  updateJudgmentStatus,
  deleteEvaluation,
  getAllEvaluations,
  getMyEvaluation,
  getEvaluationSummary,
  calculateHumanScores,
  buildEvaluation,
};