const mongoose = require("mongoose");
const Application = require("../../../models/superiority/general/application");
const Evaluation = require("../../../models/superiority/general/evaluation");
const {
  calculateGrades,
  upsertSuggestedGrades,
  EVALUATION_LIMITS: L,
} = require("../../../utils/superiority/general/generalSectorGrades");
const { JUDGE_PROFILE_FIELDS, ACADEMIC_NESTED_POPULATE } = require("../../../utils/academicRefs");
const { STATUS } = require("../../../utils/applicationStatus");
const { JUDGMENT_PENDING_STATUS } = require("../../../validators/superiority/generalEvaluationValidators");
// ───────── دوال عامة ─────────

const PRIVILEGED_ROLES = ["admin", "supervisor"];

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);
const getRequesterId = (req) => String(req.user._id || req.user.id);
const isPrivileged = (role) => PRIVILEGED_ROLES.includes(role);

const toNum = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (value) => Math.round(value * 100) / 100;

const isAssignedJudge = (application, userId) =>
  (application.judgmentIds || []).some((judge) => String(judge?._id || judge) === userId);

const isOwnerOf = (application, userId) =>
  String(application.applicantId?._id || application.applicantId) === userId;

const ok = (res, data, statusCode = 200, extra = {}) =>
  res.status(statusCode).json({ success: true, ...extra, data });

const fail = (res, statusCode, message, extra = {}) =>
  res.status(statusCode).json({ success: false, message, ...extra });

// ───────── الثوابت ─────────

// populate للمحكّم على حقل التقييم المفرد (judgmentId) بدل judgmentIds بتاع الطلب
const EVALUATION_JUDGE_POPULATE = {
  path: "judgmentId",
  select: JUDGE_PROFILE_FIELDS,
  populate: ACADEMIC_NESTED_POPULATE,
};

const REPLACED_STATUS = "مستبدل";
const REJECTED_STATUS = "مرفوض";

// الحالات اللي بتُستبعد من حساب متوسط الدرجات النهائي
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

const MSG = {
  INVALID_ID: "صيغة الـ ID غير صحيحة",
  APPLICATION_NOT_FOUND: "الطلب غير موجود",
  NOT_ASSIGNED_JUDGE: "غير مسموح لك، لست من المحكمين المعينين على هذا الطلب",
  EVALUATION_NOT_FOUND: "التقييم غير موجود",
  FORBIDDEN_VIEW: "غير مسموح لك بعرض تقييمات هذا الطلب",
  FORBIDDEN_EDIT: "غير مسموح لك بتعديل هذا التقييم",
  EVALUATION_LOCKED: "لا يمكن تعديل التقييم بعد قرار المراجعة",
  ALREADY_EVALUATED: "لقد قمت بتقييم هذا الطلب من قبل",
  CANNOT_EVALUATE_DRAFT: "لا يمكن تقييم طلب لم يتم تقديمه بعد",
};

// بيجيب الطلب، ولو فيه مشكلة بيرد بنفسه ويرجّع null
const findApplicationOrFail = async (res, id) => {
  if (!isValidId(id)) {
    fail(res, 400, MSG.INVALID_ID);
    return null;
  }
  const application = await Application.findById(id);
  if (!application) {
    fail(res, 404, MSG.APPLICATION_NOT_FOUND);
    return null;
  }
  return application;
};

// أخطاء Mongoose → 400، والباقي لـ error middleware
const handleError = (err, res, next) => {
  if (err.name === "ValidationError" || err.name === "CastError") {
    const message =
      err.name === "CastError"
        ? MSG.INVALID_ID
        : Object.values(err.errors || {})[0]?.message || "بيانات غير صالحة";
    return fail(res, 400, message);
  }
  return next(err);
};

// ───────── الصلاحيات ─────────

// الإدارة أو محكّم معيّن
const canViewEvaluations = (application, user) => {
  const userId = String(user._id || user.id);
  return isPrivileged(user.role) || isAssignedJudge(application, userId);
};

// الدرجات المقترحة: الإدارة + المحكّم المعيّن + صاحب الطلب نفسه
const canViewGrades = (application, user) => {
  const userId = String(user._id || user.id);
  return (
    isPrivileged(user.role) || isOwnerOf(application, userId) || isAssignedJudge(application, userId)
  );
};

// ───────── الحسابات ─────────

const clamp = (value, max) => Math.min(Math.max(toNum(value), 0), max);

// بيبني التقييم كامل (الدرجات مقصوصة على الحدود + الإجماليات) من مدخلات المحكّم
const buildEvaluation = (payload = {}) => {
  const s = payload.scipScore || {};
  const hindexScore = clamp(s.hindexScore, L.scipScore.hindexScore);
  const citationsScore = clamp(s.citationsScore, L.scipScore.citationsScore);
  const scipScore = {
    hindexScore,
    citationsScore,
    total: clamp(hindexScore + citationsScore, L.scipScore.total),
  };

  const i = payload.internationalResearchEvaluationScore || {};
  const intlLimits = L.internationalResearchEvaluationScore;
  const researchRoleScore = clamp(i.researchRoleScore, intlLimits.researchRoleScore);
  const quartileScore = clamp(i.quartileScore, intlLimits.quartileScore);
  const internationalResearchEvaluationScore = {
    researchRoleScore,
    quartileScore,
    total: clamp(researchRoleScore + quartileScore, intlLimits.total),
  };

  const a = payload.scientificActivity || {};
  const scientificActivity = {};
  let activitySum = 0;
  for (const key of ACTIVITY_KEYS) {
    const value = clamp(a[key], L.scientificActivity[key]);
    scientificActivity[key] = value;
    activitySum += value;
  }
  scientificActivity.total = clamp(activitySum, L.scientificActivity.total);

  const finalScore = clamp(
    scipScore.total + internationalResearchEvaluationScore.total + scientificActivity.total,
    L.finalScore,
  );

  return { scipScore, internationalResearchEvaluationScore, scientificActivity, finalScore };
};

// المرفوض والمستبدل بس هما اللي بيتستبعدوا من المتوسط
const isCountedEvaluation = (evaluation) =>
  !EXCLUDED_JUDGMENT_STATUSES.includes(evaluation?.statusOfJudgment);

// متوسط الدرجات النهائية للتقييمات المحسوبة (null لو مفيش)
const averageOf = (evaluations) => {
  const counted = evaluations.filter(isCountedEvaluation);
  const average = counted.length
    ? round2(counted.reduce((sum, e) => sum + toNum(e.evaluation?.finalScore), 0) / counted.length)
    : null;
  return { counted, average };
};

// بيعيد حساب finalAvgScore و judgmentsBy من جدول التقييمات.
// بنكتبهم بـ updateOne بدل application.save() عشان مفيش تحميل ولا فحص للطلب كله.
const refreshApplicationScores = async (application) => {
  const evaluations = await Evaluation.find({ application: application._id }).lean();
  const { average } = averageOf(evaluations);
  const judgmentsBy = [...new Set(evaluations.map((e) => String(e.judgmentId)))];

  const update =
    average === null
      ? { $set: { judgmentsBy }, $unset: { finalAvgScore: 1 } }
      : { $set: { judgmentsBy, finalAvgScore: average } };
  await Application.updateOne({ _id: application._id }, update);

  return evaluations;
};

// ملخص جاهز للرد: المقترح + المتوسط + العدّادات
const buildSummary = (application, evaluations) => {
  const { counted, average } = averageOf(evaluations);
  const { evaluation: suggested, scoreDetails } = calculateGrades(application);

  return {
    suggested: { evaluation: suggested, scoreDetails },
    finalAvgScore: average,
    evaluationsCount: evaluations.length,
    countedEvaluations: counted.length,
  };
};

// ───────── الدرجات المقترحة ─────────

// بتعرض الدرجات المقترحة للطلب (محسوبة من البيانات) وبتحدّث مستند Grades
const getSuggestedGrades = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    if (!canViewGrades(application, req.user)) return fail(res, 403, MSG.FORBIDDEN_VIEW);

    // حساب واحد بس: بناخد الناتج من عملية الحفظ (upsert) نفسها
    let evaluation;
    let scoreDetails;
    try {
      ({ evaluation, scoreDetails } = await upsertSuggestedGrades(application));
    } catch (err) {
      console.error("getSuggestedGrades: فشل حفظ Grades", err.message);
      ({ evaluation, scoreDetails } = calculateGrades(application));
    }

    return ok(res, {
      evaluation,
      scoreDetails,
      limits: L,
      status: application.status,
      referenceCode: application.referenceCode ?? null,
      // المتوسط النهائي للإدارة فقط
      finalAvgScore: isPrivileged(req.user.role) ? application.finalAvgScore ?? null : null,
    });
  } catch (err) {
    return handleError(err, res, next);
  }
};

// ───────── تقييمات المحكّمين ─────────

const createEvaluation = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    const requesterId = getRequesterId(req);
    if (req.user.role !== "judge" || !isAssignedJudge(application, requesterId)) {
      return fail(res, 403, MSG.NOT_ASSIGNED_JUDGE);
    }
    if (application.status === STATUS.DRAFT) return fail(res, 400, MSG.CANNOT_EVALUATE_DRAFT);

    const alreadyEvaluated = await Evaluation.exists({
      application: application._id,
      judgmentId: requesterId,
    });
    if (alreadyEvaluated) return fail(res, 409, MSG.ALREADY_EVALUATED);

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
      // ضغطتين سريعتين ورا بعض (بيتفعّل لما نضيف unique index على application + judgmentId)
      if (err?.code === 11000) return fail(res, 409, MSG.ALREADY_EVALUATED);
      throw err;
    }

    const evaluations = await refreshApplicationScores(application);
    return ok(res, { evaluation, summary: buildSummary(application, evaluations) }, 201);
  } catch (err) {
    return handleError(err, res, next);
  }
};

// تعديل تقييم (صاحب التقييم بس، وقبل قرار المراجعة)
const updateEvaluation = async (req, res, next) => {
  try {
    if (!isValidId(req.params.evaluationId)) return fail(res, 400, MSG.INVALID_ID);

    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    const evaluation = await Evaluation.findOne({
      _id: req.params.evaluationId,
      application: application._id,
    });
    if (!evaluation) return fail(res, 404, MSG.EVALUATION_NOT_FOUND);

    if (String(evaluation.judgmentId) !== getRequesterId(req)) {
      return fail(res, 403, MSG.FORBIDDEN_EDIT);
    }
    if (evaluation.statusOfJudgment !== JUDGMENT_PENDING_STATUS) {
      return fail(res, 403, MSG.EVALUATION_LOCKED);
    }

    evaluation.evaluation = buildEvaluation(req.body.evaluation);
    await evaluation.save();

    const evaluations = await refreshApplicationScores(application);
    return ok(res, { evaluation, summary: buildSummary(application, evaluations) });
  } catch (err) {
    return handleError(err, res, next);
  }
};

// قرار الـ supervisor على تقييم محكّم: قبول / رفض / استبدال
const updateJudgmentStatus = async (req, res, next) => {
  try {
    if (!isValidId(req.params.evaluationId)) return fail(res, 400, MSG.INVALID_ID);

    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    const evaluation = await Evaluation.findOneAndUpdate(
      { _id: req.params.evaluationId, application: application._id },
      { $set: { statusOfJudgment: req.body.statusOfJudgment } },
      { new: true, runValidators: true },
    );
    if (!evaluation) return fail(res, 404, MSG.EVALUATION_NOT_FOUND);

    const evaluations = await refreshApplicationScores(application);
    return ok(res, { evaluation, summary: buildSummary(application, evaluations) });
  } catch (err) {
    return handleError(err, res, next);
  }
};

// حذف تقييم (الإدارة بس، والصلاحية على مستوى الراوت)
const deleteEvaluation = async (req, res, next) => {
  try {
    if (!isValidId(req.params.evaluationId)) return fail(res, 400, MSG.INVALID_ID);

    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    const evaluation = await Evaluation.findOneAndDelete({
      _id: req.params.evaluationId,
      application: application._id,
    });
    if (!evaluation) return fail(res, 404, MSG.EVALUATION_NOT_FOUND);

    const evaluations = await refreshApplicationScores(application);
    return ok(res, {
      summary: buildSummary(application, evaluations),
      message: "تم حذف التقييم بنجاح",
    });
  } catch (err) {
    return handleError(err, res, next);
  }
};

// ───────── عرض التقييمات ─────────

// كل تقييمات الطلب (الإدارة)
const getAllEvaluations = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    const evaluations = await Evaluation.find({ application: application._id })
      .populate(EVALUATION_JUDGE_POPULATE)
      .sort({ createdAt: -1 })
      .lean();

    return ok(res, { evaluations, summary: buildSummary(application, evaluations) });
  } catch (err) {
    return handleError(err, res, next);
  }
};

// تقييم المحكّم الحالي على الطلب (من غير ما نحمّل الطلب كله)
const getMyEvaluation = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return fail(res, 400, MSG.INVALID_ID);

    const [applicationExists, evaluation] = await Promise.all([
      Application.exists({ _id: id }),
      Evaluation.findOne({ application: id, judgmentId: getRequesterId(req) }).lean(),
    ]);

    if (!applicationExists) return fail(res, 404, MSG.APPLICATION_NOT_FOUND);
    if (!evaluation) return fail(res, 404, MSG.EVALUATION_NOT_FOUND);

    return ok(res, { evaluation });
  } catch (err) {
    return handleError(err, res, next);
  }
};

/*
 * ملخص التقييمات: المقترح + المتوسط.
 * الإدارة بتشوف كل التقييمات، والمحكّم بيشوف ملخص مجمّع + تقييمه هو بس.
 */
const getEvaluationSummary = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    if (!canViewEvaluations(application, req.user)) return fail(res, 403, MSG.FORBIDDEN_VIEW);

    const query = Evaluation.find({ application: application._id }).sort({ createdAt: -1 });
    const privileged = isPrivileged(req.user.role);

    // الـ populate (بيانات المحكّمين) للإدارة بس؛ المحكّم محتاج بياناته هو بس
    if (privileged) query.populate(EVALUATION_JUDGE_POPULATE);
    const evaluations = await query.lean();

    const summary = buildSummary(application, evaluations);
    if (privileged) return ok(res, { ...summary, evaluations });

    // المحكّم بيشوف تقييمه هو بس + المقترح، ومفيش أي بيانات تخص باقي المحكّمين
    const requesterId = getRequesterId(req);
    const mine = evaluations.find((e) => String(e.judgmentId) === requesterId) || null;
    if (mine) await Evaluation.populate(mine, EVALUATION_JUDGE_POPULATE);

    return ok(res, { ...summary, finalAvgScore: null, mine });
  } catch (err) {
    return handleError(err, res, next);
  }
};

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