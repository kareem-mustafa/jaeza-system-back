const mongoose = require("mongoose");
const Application = require("../../../models/superiority/general/application");
const Evaluation = require("../../../models/superiority/general/evaluation");
const {
  calculateGrades,
  upsertSuggestedGrades,
  decorateScoreDetails,
  EVALUATION_LIMITS: L,
} = require("../../../utils/superiority/general/generalSectorGrades");
const { JUDGE_PROFILE_FIELDS, ACADEMIC_NESTED_POPULATE } = require("../../../utils/academicRefs");
const { STATUS } = require("../../../utils/applicationStatus");
const { JUDGMENT_PENDING_STATUS } = require("../../../validators/superiority/generalEvaluationValidators");
const { JUDGE_PROGRESS_STATUS } = require("../../../utils/superiority/general/judgeProgress");

// ───────── الثوابت ─────────

const PRIVILEGED_ROLES = ["admin", "supervisor"];

const REPLACED_STATUS = "مستبدل";
const REJECTED_STATUS = "مرفوض";
// التقييمات دي بتتستبعد من المتوسط وعدّاد المحكّمين
const EXCLUDED_JUDGMENT_STATUSES = [REJECTED_STATUS, REPLACED_STATUS];

const ACTIVITY_KEYS = [
  "awardsGrantsPatents",
  "scientificBodyMembership",
  "conferenceParticipation",
  "thesisSupervision",
  "publishedWorks",
  "reviewActivities",
  "fundedResearch",
  "communityActivities",
];

// الحقول الكافية لحساب المتوسط والعدّادات (من غير تحميل التقييم كامل)
const SUMMARY_FIELDS = "judgmentId statusOfJudgment evaluation.finalScore";

// populate المحكّم على حقل judgmentId في التقييم
const EVALUATION_JUDGE_POPULATE = {
  path: "judgmentId",
  select: JUDGE_PROFILE_FIELDS,
  populate: ACADEMIC_NESTED_POPULATE,
};

const MSG = {
  INVALID_ID: "صيغة الـ ID غير صحيحة",
  INVALID_DATA: "بيانات غير صالحة",
  APPLICATION_NOT_FOUND: "الطلب غير موجود",
  NOT_ASSIGNED_JUDGE: "غير مسموح لك، لست من المحكمين المعينين على هذا الطلب",
  EVALUATION_NOT_FOUND: "التقييم غير موجود",
  FORBIDDEN_VIEW: "غير مسموح لك بعرض تقييمات هذا الطلب",
  FORBIDDEN_EDIT: "غير مسموح لك بتعديل هذا التقييم",
  EVALUATION_LOCKED: "لا يمكن تعديل التقييم بعد اعتماده أو بعد اكتمال تقييم الطلب.",
  ALREADY_EVALUATED: "لقد قمت بتقييم هذا الطلب من قبل",
  CANNOT_EVALUATE_DRAFT: "لا يمكن تقييم طلب لم يتم تقديمه بعد",
  EVALUATION_DELETED: "تم حذف التقييم بنجاح",
};

// ───────── دوال مساعدة ─────────

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);
const userIdOf = (user) => String(user._id || user.id);
const idOf = (ref) => String(ref?._id || ref);
const isPrivileged = (role) => PRIVILEGED_ROLES.includes(role);

const toNum = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (value) => Math.round(value * 100) / 100;
const clamp = (value, max) => Math.min(Math.max(toNum(value), 0), max);

const ok = (res, data, statusCode = 200) => res.status(statusCode).json({ success: true, data });

const fail = (res, statusCode, message, code) =>
  res.status(statusCode).json({ success: false, message, ...(code && { code }) });

const failLocked = (res) => fail(res, 403, MSG.EVALUATION_LOCKED, "EVALUATION_LOCKED");

// أخطاء Mongoose → 400، والباقي يروح لـ error middleware
const handleError = (err, res, next) => {
  if (err.name === "CastError") return fail(res, 400, MSG.INVALID_ID);
  if (err.name === "ValidationError") {
    return fail(res, 400, Object.values(err.errors || {})[0]?.message || MSG.INVALID_DATA);
  }
  return next(err);
};

// بيغلّف الـ handler بـ try/catch موحّد
const withErrorHandling = (handler) => async (req, res, next) => {
  try {
    await handler(req, res);
  } catch (err) {
    handleError(err, res, next);
  }
};

// بيجيب الطلب، ولو فيه مشكلة بيرد بنفسه ويرجّع null
const findApplicationOrFail = async (res, id) => {
  if (!isValidId(id)) {
    fail(res, 400, MSG.INVALID_ID);
    return null;
  }
  const application = await Application.findById(id);
  if (!application) fail(res, 404, MSG.APPLICATION_NOT_FOUND);
  return application;
};

// ───────── الصلاحيات ─────────

const isAssignedJudge = (application, userId) =>
  (application.judgmentIds || []).some((judge) => idOf(judge) === userId);

const isOwnerOf = (application, userId) => idOf(application.applicantId) === userId;

const hasJudgeFinished = (application, judgeId) =>
  (application.judgeProgress || []).some(
    (item) => idOf(item.judgeId) === judgeId && item.status === JUDGE_PROGRESS_STATUS.FINISHED,
  );

// الإدارة أو محكّم معيّن
const canViewEvaluations = (application, user) =>
  isPrivileged(user.role) || isAssignedJudge(application, userIdOf(user));

// الإدارة أو محكّم معيّن أو صاحب الطلب
const canViewGrades = (application, user) =>
  canViewEvaluations(application, user) || isOwnerOf(application, userIdOf(user));

// ───────── الحسابات ─────────

// بيبني تقييم كامل (الدرجات مقصوصة على الحدود + الإجماليات) من مدخلات المحكّم
const buildEvaluation = ({ scipScore = {}, internationalResearchEvaluationScore = {}, scientificActivity = {} } = {}) => {
  const hindexScore = clamp(scipScore.hindexScore, L.scipScore.hindexScore);
  const citationsScore = clamp(scipScore.citationsScore, L.scipScore.citationsScore);
  const scip = {
    hindexScore,
    citationsScore,
    total: clamp(hindexScore + citationsScore, L.scipScore.total),
  };

  const intlLimits = L.internationalResearchEvaluationScore;
  const researchRoleScore = clamp(internationalResearchEvaluationScore.researchRoleScore, intlLimits.researchRoleScore);
  const quartileScore = clamp(internationalResearchEvaluationScore.quartileScore, intlLimits.quartileScore);
  const international = {
    researchRoleScore,
    quartileScore,
    total: clamp(researchRoleScore + quartileScore, intlLimits.total),
  };

  const activity = {};
  let activitySum = 0;
  for (const key of ACTIVITY_KEYS) {
    activity[key] = clamp(scientificActivity[key], L.scientificActivity[key]);
    activitySum += activity[key];
  }
  activity.total = clamp(activitySum, L.scientificActivity.total);

  return {
    scipScore: scip,
    internationalResearchEvaluationScore: international,
    scientificActivity: activity,
    finalScore: clamp(scip.total + international.total + activity.total, L.finalScore),
  };
};

const isCountedEvaluation = (evaluation) => !EXCLUDED_JUDGMENT_STATUSES.includes(evaluation?.statusOfJudgment);

// متوسط الدرجات النهائية للتقييمات المحسوبة (null لو مفيش)
const averageOf = (evaluations) => {
  const counted = evaluations.filter(isCountedEvaluation);
  const total = counted.reduce((sum, e) => sum + toNum(e.evaluation?.finalScore), 0);
  return { counted, average: counted.length ? round2(total / counted.length) : null };
};

// بيعيد حساب finalAvgScore و judgmentsBy (المحكّمين النشطين بس).
// بنكتب بـ updateOne بدل application.save() عشان نتجنب تحميل وفحص الطلب كله.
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

// ملخص جاهز للرد: المقترح + المتوسط + العدّادات
const buildSummary = (application, evaluations) => {
  const { counted, average } = averageOf(evaluations);
  const { evaluation, scoreDetails } = calculateGrades(application);

  return {
    suggested: { evaluation, scoreDetails: decorateScoreDetails(scoreDetails, application) },
    finalAvgScore: average,
    evaluationsCount: counted.length,
    countedEvaluations: counted.length,
    totalEvaluationsCount: evaluations.length,
  };
};

// ───────── الدرجات المقترحة ─────────

// بترجّع الدرجات المقترحة محسوبة من بيانات الطلب.
// حفظ مستند Grades بيتم في الخلفية عشان الرد ما يستناش الـ DB.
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
    // المتوسط النهائي للإدارة فقط
    finalAvgScore: isPrivileged(req.user.role) ? application.finalAvgScore ?? null : null,
  });
});

// ───────── تقييمات المحكّمين ─────────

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
    evaluation: buildEvaluation(req.body.evaluation),
    statusOfJudgment: JUDGMENT_PENDING_STATUS,
  });

  try {
    await evaluation.save();
  } catch (err) {
    // ضغطتين متتاليتين بسرعة (بيتفعّل بعد إضافة unique index على application + judgmentId)
    if (err?.code === 11000) return fail(res, 409, MSG.ALREADY_EVALUATED, "ALREADY_EVALUATED");
    throw err;
  }

  const evaluations = await refreshApplicationScores(application);
  return ok(res, { evaluation, summary: buildSummary(application, evaluations) }, 201);
});

// تعديل تقييم: صاحب التقييم بس، وقبل قرار المراجعة
const updateEvaluation = withErrorHandling(async (req, res) => {
  const { id, evaluationId } = req.params;
  if (!isValidId(id) || !isValidId(evaluationId)) return fail(res, 400, MSG.INVALID_ID);

  // الاستعلامين مستقلين، فبنشغّلهم بالتوازي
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

  evaluation.evaluation = buildEvaluation(req.body.evaluation);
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

// حذف تقييم (الصلاحية على مستوى الراوت)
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

// ───────── عرض التقييمات ─────────

// كل تقييمات الطلب (الإدارة)
const getAllEvaluations = withErrorHandling(async (req, res) => {
  const application = await findApplicationOrFail(res, req.params.id);
  if (!application) return;

  const evaluations = await Evaluation.find({ application: application._id })
    .populate(EVALUATION_JUDGE_POPULATE)
    .sort({ createdAt: -1 })
    .lean();

  return ok(res, { evaluations, summary: buildSummary(application, evaluations) });
});

// تقييم المحكّم الحالي (من غير تحميل الطلب كله)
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

  // المحكّم: الحقول الخفيفة للملخص + تقييمه هو بس (مع الـ populate) بالتوازي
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
};