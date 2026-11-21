const { sanitizeResearchEvaluations } = require("../../../utils/researchEvaluationRows");
const { sanitizeReviewer, sanitizeEvaluationNotes } = require("../../../utils/evaluationMetaFields");
const mongoose = require("mongoose");
const Application = require("../../../models/superiority/general/application");
const Evaluation = require("../../../models/superiority/general/evaluation");
const {
  calculateGrades,
  normalizeResearchScores,
  upsertSuggestedGrades,
  decorateScoreDetails,
  EVALUATION_LIMITS: L,
} = require("../../../utils/superiority/general/generalSectorGrades");
const { JUDGE_PROFILE_FIELDS, ACADEMIC_NESTED_POPULATE } = require("../../../utils/academicRefs");
const { STATUS } = require("../../../utils/applicationStatus");
const { GLOBAL_ERRORS } = require("../../../config/formRules");
const { JUDGMENT_PENDING_STATUS } = require("../../../validators/superiority/generalEvaluationValidators");
const { JUDGE_PROGRESS_STATUS } = require("../../../utils/judgeProgress");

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

// بيغلّف الـ handler بـ try/catch موحّد
const withErrorHandling = (handler) => async (req, res, next) => {
  try {
    await handler(req, res);
  } catch (err) {
    next(err);
  }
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
const buildEvaluation = (
  { scipScore = {}, internationalResearchEvaluationScore = {}, scientificActivity = {}, researchScores , researchEvaluations, reviewer, notes } = {},
  application,
) => {
  const hindexScore = clamp(scipScore.hindexScore, L.scipScore.hindexScore);
  const citationsScore = clamp(scipScore.citationsScore, L.scipScore.citationsScore);
  const scip = {
    hindexScore,
    citationsScore,
    total: clamp(hindexScore + citationsScore, L.scipScore.total),
  };

  const intlLimits = L.internationalResearchEvaluationScore;
  // عند إرسال تفصيل لكل بحث تُحسب درجات القسم من مجموعه، وإلا تُقرأ الحقول الإجمالية كما هي.
  const perResearch = normalizeResearchScores(researchScores, application);
  const researchRoleScore = perResearch
    ? perResearch.researchRoleScore
    : clamp(internationalResearchEvaluationScore.researchRoleScore, intlLimits.researchRoleScore);
  const quartileScore = perResearch
    ? perResearch.quartileScore
    : clamp(internationalResearchEvaluationScore.quartileScore, intlLimits.quartileScore);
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

  const evaluation = {
    scipScore: scip,
    internationalResearchEvaluationScore: international,
    scientificActivity: activity,
    finalScore: clamp(scip.total + international.total + activity.total, L.finalScore),
  };
  if (perResearch) evaluation.researchScores = perResearch.researchScores;

  const researchEvaluationRows = sanitizeResearchEvaluations(researchEvaluations);
  if (researchEvaluationRows) {
    evaluation.researchEvaluations = researchEvaluationRows;
  }

  // بيانات المحكّم وملاحظات البنود تُحفظ كما هي (نصوص فقط) ولا تؤثر على الإجماليات
  const reviewerInfo = sanitizeReviewer(reviewer);
  if (reviewerInfo) evaluation.reviewer = reviewerInfo;
  const itemNotes = sanitizeEvaluationNotes(notes);
  if (itemNotes) evaluation.notes = itemNotes;

  return evaluation;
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
  const { evaluation, scoreDetails, researchScores } = calculateGrades(application);

  return {
    suggested: {
      evaluation,
      researchScores,
      scoreDetails: decorateScoreDetails(scoreDetails, application),
    },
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
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
  }
  const application = await Application.findById(req.params.id);
  if (!application) {
    return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
  }

  if (!canViewGrades(application, req.user)) return res.status(403).json({ success: false, code: "FORBIDDEN_VIEW", ...GLOBAL_ERRORS.FORBIDDEN_VIEW });

  const { evaluation, scoreDetails, researchScores } = calculateGrades(application);
  upsertSuggestedGrades(application).catch((err) =>
    console.error("getSuggestedGrades: فشل حفظ Grades", err.message),
  );

  return res.status(200).json({ success: true, data: {
    evaluation,
    researchScores,
    scoreDetails: decorateScoreDetails(scoreDetails, application),
    limits: L,
    status: application.status,
    referenceCode: application.referenceCode ?? null,
    // المتوسط النهائي للإدارة فقط
    finalAvgScore: isPrivileged(req.user.role) ? application.finalAvgScore ?? null : null,
  } });
});

// ───────── تقييمات المحكّمين ─────────

const createEvaluation = withErrorHandling(async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
  }
  const application = await Application.findById(req.params.id);
  if (!application) {
    return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
  }

  const requesterId = userIdOf(req.user);
  if (req.user.role !== "judge" || !isAssignedJudge(application, requesterId)) {
    return res.status(403).json({ success: false, code: "NOT_ASSIGNED_JUDGE", ...GLOBAL_ERRORS.NOT_ASSIGNED_JUDGE });
  }
  if (application.status === STATUS.DRAFT) return res.status(400).json({ success: false, code: "CANNOT_EVALUATE_DRAFT", ...GLOBAL_ERRORS.CANNOT_EVALUATE_DRAFT });
  if (application.status === STATUS.EVALUATED || hasJudgeFinished(application, requesterId)) {
    return res.status(403).json({ success: false, code: "EVALUATION_LOCKED", ...GLOBAL_ERRORS.EVALUATION_LOCKED });
  }

  const alreadyEvaluated = await Evaluation.exists({ application: application._id, judgmentId: requesterId });
  if (alreadyEvaluated) return res.status(409).json({ success: false, code: "ALREADY_EVALUATED", ...GLOBAL_ERRORS.ALREADY_EVALUATED });

  const evaluation = new Evaluation({
    awardId: application.awardId,
    applicantId: application.applicantId,
    judgmentId: requesterId,
    application: application._id,
    evaluation: buildEvaluation(req.body.evaluation, application),
    statusOfJudgment: JUDGMENT_PENDING_STATUS,
  });

  try {
    await evaluation.save();
  } catch (err) {
    // ضغطتين متتاليتين بسرعة (بيتفعّل بعد إضافة unique index على application + judgmentId)
    if (err?.code === 11000) return res.status(409).json({ success: false, code: "ALREADY_EVALUATED", ...GLOBAL_ERRORS.ALREADY_EVALUATED });
    throw err;
  }

  const evaluations = await refreshApplicationScores(application);
  return res.status(201).json({ success: true, data: { evaluation, summary: buildSummary(application, evaluations) } });
});

// تعديل تقييم: صاحب التقييم بس، وقبل قرار المراجعة
const updateEvaluation = withErrorHandling(async (req, res) => {
  const { id, evaluationId } = req.params;
  if (!isValidId(id) || !isValidId(evaluationId)) return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });

  // الاستعلامين مستقلين، فبنشغّلهم بالتوازي
  const [application, evaluation] = await Promise.all([
    Application.findById(id),
    Evaluation.findOne({ _id: evaluationId, application: id }),
  ]);
  if (!application) return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
  if (!evaluation) return res.status(404).json({ success: false, code: "EVALUATION_NOT_FOUND", ...GLOBAL_ERRORS.EVALUATION_NOT_FOUND });

  if (String(evaluation.judgmentId) !== userIdOf(req.user)) return res.status(403).json({ success: false, code: "FORBIDDEN_EDIT", ...GLOBAL_ERRORS.FORBIDDEN_EDIT });
  if (
    application.status === STATUS.EVALUATED ||
    evaluation.lockedByJudgeAt ||
    evaluation.statusOfJudgment !== JUDGMENT_PENDING_STATUS
  ) {
    return res.status(403).json({ success: false, code: "EVALUATION_LOCKED", ...GLOBAL_ERRORS.EVALUATION_LOCKED });
  }

  evaluation.evaluation = buildEvaluation(req.body.evaluation, application);
  await evaluation.save();

  const evaluations = await refreshApplicationScores(application);
  return res.status(200).json({ success: true, data: { evaluation, summary: buildSummary(application, evaluations) } });
});

// قرار الـ supervisor على تقييم محكّم: قبول / رفض / استبدال
const updateJudgmentStatus = withErrorHandling(async (req, res) => {
  const { id, evaluationId } = req.params;
  if (!isValidId(evaluationId)) return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });

  if (!isValidId(id)) {
    return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
  }
  const application = await Application.findById(id);
  if (!application) {
    return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
  }

  const evaluation = await Evaluation.findOneAndUpdate(
    { _id: evaluationId, application: application._id },
    { $set: { statusOfJudgment: req.body.statusOfJudgment } },
    { new: true, runValidators: true },
  );
  if (!evaluation) return res.status(404).json({ success: false, code: "EVALUATION_NOT_FOUND", ...GLOBAL_ERRORS.EVALUATION_NOT_FOUND });

  const evaluations = await refreshApplicationScores(application);
  return res.status(200).json({ success: true, data: { evaluation, summary: buildSummary(application, evaluations) } });
});

// حذف تقييم (الصلاحية على مستوى الراوت)
const deleteEvaluation = withErrorHandling(async (req, res) => {
  const { id, evaluationId } = req.params;
  if (!isValidId(evaluationId)) return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });

  if (!isValidId(id)) {
    return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
  }
  const application = await Application.findById(id);
  if (!application) {
    return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
  }

  const evaluation = await Evaluation.findOneAndDelete({ _id: evaluationId, application: application._id });
  if (!evaluation) return res.status(404).json({ success: false, code: "EVALUATION_NOT_FOUND", ...GLOBAL_ERRORS.EVALUATION_NOT_FOUND });

  const evaluations = await refreshApplicationScores(application);
  return res.status(200).json({ success: true, data: { summary: buildSummary(application, evaluations), message: "تم حذف التقييم بنجاح" } });
});

// ───────── عرض التقييمات ─────────

// كل تقييمات الطلب (الإدارة)
const getAllEvaluations = withErrorHandling(async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
  }
  const application = await Application.findById(req.params.id);
  if (!application) {
    return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
  }

  const evaluations = await Evaluation.find({ application: application._id })
    .populate(EVALUATION_JUDGE_POPULATE)
    .sort({ createdAt: -1 })
    .lean();

  return res.status(200).json({ success: true, data: { evaluations, summary: buildSummary(application, evaluations) } });
});

// تقييم المحكّم الحالي (من غير تحميل الطلب كله)
const getMyEvaluation = withErrorHandling(async (req, res) => {
  const { id } = req.params;
  if (!isValidId(id)) return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });

  const [applicationExists, evaluation] = await Promise.all([
    Application.exists({ _id: id }),
    Evaluation.findOne({ application: id, judgmentId: userIdOf(req.user) }).lean(),
  ]);
  if (!applicationExists) return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
  if (!evaluation) return res.status(404).json({ success: false, code: "EVALUATION_NOT_FOUND", ...GLOBAL_ERRORS.EVALUATION_NOT_FOUND });

  return res.status(200).json({ success: true, data: { evaluation } });
});

// ملخص التقييمات: الإدارة بتشوف الكل، والمحكّم بيشوف ملخص مجمّع + تقييمه هو بس
const getEvaluationSummary = withErrorHandling(async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
  }
  const application = await Application.findById(req.params.id);
  if (!application) {
    return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
  }

  if (!canViewEvaluations(application, req.user)) return res.status(403).json({ success: false, code: "FORBIDDEN_VIEW", ...GLOBAL_ERRORS.FORBIDDEN_VIEW });

  if (isPrivileged(req.user.role)) {
    const evaluations = await Evaluation.find({ application: application._id })
      .populate(EVALUATION_JUDGE_POPULATE)
      .sort({ createdAt: -1 })
      .lean();
    return res.status(200).json({ success: true, data: { ...buildSummary(application, evaluations), evaluations } });
  }

  // المحكّم: الحقول الخفيفة للملخص + تقييمه هو بس (مع الـ populate) بالتوازي
  const [evaluations, mine] = await Promise.all([
    Evaluation.find({ application: application._id }).select(SUMMARY_FIELDS).lean(),
    Evaluation.findOne({ application: application._id, judgmentId: userIdOf(req.user) })
      .populate(EVALUATION_JUDGE_POPULATE)
      .lean(),
  ]);

  return res.status(200).json({ success: true, data: { ...buildSummary(application, evaluations), finalAvgScore: null, mine } });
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