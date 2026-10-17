const mongoose = require("mongoose");
const Application = require("../../../models/superiority/general/application");
const Evaluation = require("../../../models/superiority/general/evaluation");
const {
  calculateGrades,
  upsertSuggestedGrades,
  EVALUATION_LIMITS: L,
} = require("../../../utils/superiority/general/generalSectorGrades");
const {
  JUDGE_PROFILE_FIELDS,
  ACADEMIC_NESTED_POPULATE,
} = require("../../../utils/academicRefs");
const {
  JUDGMENT_PENDING_STATUS,
} = require("../../../validators/superiority/generalEvaluationValidators");

/* populate للمحكّم على حقل التقييم المفرد (judgmentId) بدل judgmentIds بتاع الطلب */
const EVALUATION_JUDGE_POPULATE = {
  path: "judgmentId",
  select: JUDGE_PROFILE_FIELDS,
  populate: ACADEMIC_NESTED_POPULATE,
};

/* ================================================================== */
/* 1) الثوابت والرسائل                                                  */
/* ================================================================== */

const PRIVILEGED_ROLES = ["admin", "supervisor"];
const REPLACED_STATUS = "مستبدل";
const REJECTED_STATUS = "مرفوض";

/* الحالات اللي بتُستبعد من حساب متوسط الدرجات النهائي (المرفوض والمستبدل) */
const EXCLUDED_JUDGMENT_STATUSES = [REJECTED_STATUS, REPLACED_STATUS];

const MSG = {
  INVALID_ID: "صيغة الـ ID غير صحيحة",
  APPLICATION_NOT_FOUND: "الطلب غير موجود",
  EVALUATION_NOT_FOUND: "التقييم غير موجود",
  NOT_ASSIGNED_JUDGE: "غير مسموح لك، لست من المحكمين المعينين على هذا الطلب",
  FORBIDDEN_VIEW: "غير مسموح لك بعرض تقييمات هذا الطلب",
  FORBIDDEN_EDIT: "غير مسموح لك بتعديل هذا التقييم",
  EVALUATION_LOCKED: "لا يمكن تعديل التقييم بعد قرار المراجعة",
  ALREADY_EVALUATED: "لقد قمت بتقييم هذا الطلب من قبل",
  CANNOT_EVALUATE_DRAFT: "لا يمكن تقييم طلب لم يتم تقديمه بعد",
};

/* ================================================================== */
/* 2) دوال مساعدة                                                       */
/* ================================================================== */

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);
const getRequesterId = (req) => String(req.user._id || req.user.id);
const isPrivileged = (role) => PRIVILEGED_ROLES.includes(role);

/* هل التقييم ده بيتحسب في متوسط الدرجات؟ (المرفوض والمستبدل بس هما اللي بيتستبعدوا) */
const isCountedEvaluation = (evaluation) =>
  !EXCLUDED_JUDGMENT_STATUSES.includes(evaluation?.statusOfJudgment);

const ok = (res, data, statusCode = 200, extra = {}) =>
  res.status(statusCode).json({ success: true, ...extra, data });

const fail = (res, statusCode, message, extra = {}) =>
  res.status(statusCode).json({ success: false, message, ...extra });

const toNum = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (v) => Math.round(v * 100) / 100;
const clamp = (value, max) => Math.min(Math.max(toNum(value), 0), max);

/* هل المستخدم محكّم معيّن على الطلب؟ */
const isAssignedJudge = (application, userId) =>
  (application.judgmentIds || []).some(
    (judge) => String(judge?._id || judge) === userId,
  );

/* هل المستخدم صاحب الطلب؟ */
const isOwnerOf = (application, userId) =>
  String(application.applicantId?._id || application.applicantId) === userId;

/* هل المستخدم يقدر يشوف تقييمات/درجات الطلب؟ (إداري أو محكّم معيّن) */
const canViewEvaluations = (application, user) => {
  const userId = String(user._id || user.id);
  return isPrivileged(user.role) || isAssignedJudge(application, userId);
};

/* الدرجات المقترحة: الإدارة + المحكّم المعيّن + صاحب الطلب نفسه */
const canViewGrades = (application, user) => {
  const userId = String(user._id || user.id);
  return (
    isPrivileged(user.role) ||
    isOwnerOf(application, userId) ||
    isAssignedJudge(application, userId)
  );
};

/* بيجيب الطلب، ولو فيه مشكلة بيرد بنفسه ويرجّع null */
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

/* أخطاء Mongoose → 400، والباقي لـ error middleware */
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

/* ================================================================== */
/* 3) حساب التقييم (الإجماليات بتتحسب هنا، مش من العميل)                 */
/* ================================================================== */

/* بيبني التقييم كامل (leaves مقصوصة على الحدود + الإجماليات) من مدخلات المحكّم */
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
  const researchRoleScore = clamp(
    i.researchRoleScore,
    L.internationalResearchEvaluationScore.researchRoleScore,
  );
  const quartileScore = clamp(
    i.quartileScore,
    L.internationalResearchEvaluationScore.quartileScore,
  );
  const internationalResearchEvaluationScore = {
    researchRoleScore,
    quartileScore,
    total: clamp(
      researchRoleScore + quartileScore,
      L.internationalResearchEvaluationScore.total,
    ),
  };

  const a = payload.scientificActivity || {};
  const activityKeys = [
    "awardsGrantsPatents",
    "scientificBodyMembership",
    "conferenceParticipation",
    "thesisSupervision",
    "publishedWorks",
    "reviewActivities",
    "fundedResearch",
    "communityActivities",
  ];
  const scientificActivity = {};
  let activitySum = 0;
  for (const key of activityKeys) {
    const value = clamp(a[key], L.scientificActivity[key]);
    scientificActivity[key] = value;
    activitySum += value;
  }
  scientificActivity.total = clamp(activitySum, L.scientificActivity.total);

  const finalScore = clamp(
    scipScore.total +
      internationalResearchEvaluationScore.total +
      scientificActivity.total,
    L.finalScore,
  );

  return {
    scipScore,
    internationalResearchEvaluationScore,
    scientificActivity,
    finalScore,
  };
};

/* ================================================================== */
/* 4) تحديث ملخص الطلب (المتوسط + المحكّمون اللي سلّموا)                 */
/* ================================================================== */

/* بيعيد حساب finalAvgScore (بدون "مرفوض"/"مستبدل") و judgmentsBy من جدول التقييمات */
const refreshApplicationScores = async (application) => {
  const evaluations = await Evaluation.find({ application: application._id });
  const counted = evaluations.filter(isCountedEvaluation);

  application.finalAvgScore = counted.length
    ? round2(
        counted.reduce((sum, e) => sum + toNum(e.evaluation?.finalScore), 0) /
          counted.length,
      )
    : undefined;

  application.judgmentsBy = [
    ...new Set(evaluations.map((e) => String(e.judgmentId))),
  ];

  await application.save();
  return { evaluations, counted };
};

/* ملخص جاهز للرد: المقترح + التقييمات + المتوسط */
const buildSummary = (application, evaluations) => {
  const counted = evaluations.filter(isCountedEvaluation);
  const average = counted.length
    ? round2(
        counted.reduce((sum, e) => sum + toNum(e.evaluation?.finalScore), 0) /
          counted.length,
      )
    : null;

  const { evaluation: suggested, scoreDetails } = calculateGrades(application);

  return {
    suggested: { evaluation: suggested, scoreDetails },
    finalAvgScore: average,
    evaluationsCount: evaluations.length,
    countedEvaluations: counted.length,
  };
};

/* ================================================================== */
/* 5) الدرجات المقترحة                                                  */
/* ================================================================== */

/* بتعرض الدرجات المقترحة للطلب (محسوبة من البيانات) وبتحدّث مستند Grades */
const getSuggestedGrades = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    if (!canViewGrades(application, req.user)) {
      return fail(res, 403, MSG.FORBIDDEN_VIEW);
    }

    /* المتوسط النهائي (المحسوب من تقييمات المحكّمين) للإدارة فقط */
    const showAverage = isPrivileged(req.user.role);

    /* حساب واحد بس: بناخد الناتج من عملية الحفظ (upsert) نفسه */
    let evaluation;
    let scoreDetails;
    try {
      const saved = await upsertSuggestedGrades(application);
      evaluation = saved.evaluation;
      scoreDetails = saved.scoreDetails;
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
      finalAvgScore: showAverage ? application.finalAvgScore ?? null : null,
    });
  } catch (err) {
    return handleError(err, res, next);
  }
};

/* ================================================================== */
/* 6) تقديم وتعديل وحذف التقييم                                          */
/* ================================================================== */

/* تقديم تقييم المحكّم على الطلب */
const createEvaluation = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    const requesterId = getRequesterId(req);
    if (req.user.role !== "judge" || !isAssignedJudge(application, requesterId)) {
      return fail(res, 403, MSG.NOT_ASSIGNED_JUDGE);
    }
    if (application.status === "draft") {
      return fail(res, 400, MSG.CANNOT_EVALUATE_DRAFT);
    }

    const existing = await Evaluation.findOne({
      application: application._id,
      judgmentId: requesterId,
    });
    if (existing) return fail(res, 409, MSG.ALREADY_EVALUATED);

    const evaluation = new Evaluation({
      awardId: application.awardId,
      applicantId: application.applicantId,
      judgmentId: requesterId,
      application: application._id,
      evaluation: buildEvaluation(req.body.evaluation),
      statusOfJudgment: JUDGMENT_PENDING_STATUS,
    });
    await evaluation.save();

    const { evaluations } = await refreshApplicationScores(application);

    return ok(
      res,
      { evaluation, summary: buildSummary(application, evaluations) },
      201,
    );
  } catch (err) {
    return handleError(err, res, next);
  }
};

/* تعديل تقييم (صاحب التقييم بس) */
const updateEvaluation = async (req, res, next) => {
  try {
    if (!isValidId(req.params.evaluationId)) {
      return fail(res, 400, MSG.INVALID_ID);
    }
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

    const { evaluations } = await refreshApplicationScores(application);

    return ok(res, {
      evaluation,
      summary: buildSummary(application, evaluations),
    });
  } catch (err) {
    return handleError(err, res, next);
  }
};

/* قرار الـ supervisor على تقييم محكّم: قبول / رفض / استبدال */
const updateJudgmentStatus = async (req, res, next) => {
  try {
    if (!isValidId(req.params.evaluationId)) {
      return fail(res, 400, MSG.INVALID_ID);
    }
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    const evaluation = await Evaluation.findOne({
      _id: req.params.evaluationId,
      application: application._id,
    });
    if (!evaluation) return fail(res, 404, MSG.EVALUATION_NOT_FOUND);

    evaluation.statusOfJudgment = req.body.statusOfJudgment;
    await evaluation.save();

    const { evaluations } = await refreshApplicationScores(application);

    return ok(res, {
      evaluation,
      summary: buildSummary(application, evaluations),
    });
  } catch (err) {
    return handleError(err, res, next);
  }
};

/* حذف تقييم (الإدارة بس، والصلاحية على مستوى الراوت) */
const deleteEvaluation = async (req, res, next) => {
  try {
    if (!isValidId(req.params.evaluationId)) {
      return fail(res, 400, MSG.INVALID_ID);
    }
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    const evaluation = await Evaluation.findOneAndDelete({
      _id: req.params.evaluationId,
      application: application._id,
    });
    if (!evaluation) return fail(res, 404, MSG.EVALUATION_NOT_FOUND);

    const { evaluations } = await refreshApplicationScores(application);

    return ok(res, {
      summary: buildSummary(application, evaluations),
      message: "تم حذف التقييم بنجاح",
    });
  } catch (err) {
    return handleError(err, res, next);
  }
};

/* ================================================================== */
/* 7) عرض التقييمات                                                      */
/* ================================================================== */

/* كل تقييمات الطلب (الإدارة) */
const getAllEvaluations = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    const evaluations = await Evaluation.find({ application: application._id })
      .populate(EVALUATION_JUDGE_POPULATE)
      .sort({ createdAt: -1 });

    return ok(res, {
      evaluations,
      summary: buildSummary(application, evaluations),
    });
  } catch (err) {
    return handleError(err, res, next);
  }
};

/* تقييم المحكّم الحالي على الطلب */
const getMyEvaluation = async (req, res, next) => {
  try {
    const application = await findApplicationOrFail(res, req.params.id);
    if (!application) return;

    const evaluation = await Evaluation.findOne({
      application: application._id,
      judgmentId: getRequesterId(req),
    });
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

    if (!canViewEvaluations(application, req.user)) {
      return fail(res, 403, MSG.FORBIDDEN_VIEW);
    }

    const evaluations = await Evaluation.find({ application: application._id })
      .populate(EVALUATION_JUDGE_POPULATE)
      .sort({ createdAt: -1 });

    const summary = buildSummary(application, evaluations);

    if (isPrivileged(req.user.role)) {
      return ok(res, { ...summary, evaluations });
    }

    /* المحكّم بيشوف تقييمه هو بس + المقترح، ومفيش أي بيانات تخص باقي المحكّمين */
    const mine = evaluations.find(
      (e) => String(e.judgmentId?._id || e.judgmentId) === getRequesterId(req),
    );
    return ok(res, { ...summary, finalAvgScore: null, mine: mine || null });
  } catch (err) {
    return handleError(err, res, next);
  }
};

/* ================================================================== */
/* التصدير                                                              */
/* ================================================================== */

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
