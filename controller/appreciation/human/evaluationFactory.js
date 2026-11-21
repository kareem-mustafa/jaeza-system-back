// مصنع كنترولر تقييمات جوائز العلوم الإنسانية (العلوم الإنسانية).
// المنطق نفسه للجائزتين؛ الاختلافات (السقوف والفاليديشن والموديلات)
// تُمرَّر من deps، وهي مبنية أصلًا على scoringConfig الخاص بكل جائزة.

const {
  JUDGE_PROFILE_FIELDS,
  ACADEMIC_NESTED_POPULATE,
} = require("../../../utils/appreciation/human/academicRefs");
const { STATUS } = require("../../../utils/appreciation/human/applicationStatus");
const { GLOBAL_ERRORS } = require("../../../errors/appreciation/human");
const {
  JUDGE_PROGRESS_STATUS,
} = require("../../../utils/appreciation/human/judgeProgress");
const { createModuleLogger } = require("../../../utils/logger");
const {
  PRIVILEGED_ROLES,
  isValidId,
  isPrivileged,
  idOf,
  isOwnerOf,
  isAssignedJudge,
} = require("./sharedHelpers");

const REPLACED_STATUS = "مستبدل";
const REJECTED_STATUS = "مرفوض";
// التقييمات دي بتتستبعد من المتوسط وعدّاد المحكّمين
const EXCLUDED_JUDGMENT_STATUSES = [REJECTED_STATUS, REPLACED_STATUS];

// الحقول الكافية لحساب المتوسط والعدّادات
const SUMMARY_FIELDS = "judgmentId statusOfJudgment evaluation.finalScore";

const EVALUATION_JUDGE_POPULATE = {
  path: "judgmentId",
  select: JUDGE_PROFILE_FIELDS,
  populate: ACADEMIC_NESTED_POPULATE,
};

const userIdOf = (user) => String(user._id || user.id);

const toNum = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (value) => Math.round(value * 100) / 100;

const withErrorHandling = (handler) => async (req, res, next) => {
  try {
    await handler(req, res);
  } catch (err) {
    next(err);
  }
};

const createEvaluationController = (deps) => {
  const {
    Application,
    Evaluation,
    calculateGrades,
    normalizeEvaluation,
    validateResearchScores,
    decorateScoreDetails,
    limits,
    judgmentPendingStatus,
    loggerModule = "humanAwards/evaluation",
  } = deps;

  const log = createModuleLogger(loggerModule);

  const hasJudgeFinished = (application, judgeId) =>
    (application.judgeProgress || []).some(
      (item) =>
        idOf(item.judgeId) === judgeId &&
        item.status === JUDGE_PROGRESS_STATUS.FINISHED,
    );

  const canViewEvaluations = (application, user) =>
    isPrivileged(user.role) || isAssignedJudge(application, userIdOf(user));

  const canViewGrades = (application, user) =>
    canViewEvaluations(application, user) ||
    isOwnerOf(application, userIdOf(user));

  // الإجماليات (finalScore والسقوف) محسوبة ومقصوصة على السيرفر دائمًا
  const buildEvaluation = (payload, application) =>
    normalizeEvaluation(payload || {}, application);

  /**
   * يرفض أي درجة بحث تتجاوز حدّها الخاص (بحث المجلس 5، البحث الدولي 5 + درجة
   * دور الباحث: وحيد 2/مراسل 1). التحقق هنا لأن حدود البحث تعتمد على نوعه في الطلب.
   */
  const researchScoreErrorsOf = (payload, application) => {
    if (typeof validateResearchScores !== "function") return [];
    return validateResearchScores(payload?.researchScores, application) || [];
  };

  // يُحتفظ بمفتاح الحقل كما هو لربطه بالواجهة، ويُضاف وصف عربي مبسّط
  // حتى لا تظهر مسارات الحقول التقنية للمستخدم.
  const researchScoreFieldLabel = (field) => {
    const match = String(field || "").match(/^researchScores\.(\d+)\.(.+)$/);
    if (!match) return "درجة البحث";
    const index = Number(match[1]) + 1;
    if (match[2] === "researchId") return `البحث رقم ${index}`;
    if (match[2] === "researcherRoleScore") return `درجة دور الباحث في البحث رقم ${index}`;
    return `درجة البحث رقم ${index}`;
  };

  const rejectResearchScoreErrors = (res, errors) => {
    if (!errors.length) return false;
    log.warn("evaluation.submit", {
      code: "VALIDATION_ERROR",
      fields: errors.length,
    });
    res.status(400).json({
      success: false,
      code: "VALIDATION_ERROR",
      message: "درجات الأبحاث خارج الحدود المسموح بها.",
      errors: errors.map((error) => ({
        ...error,
        label: researchScoreFieldLabel(error.field),
        message: `${researchScoreFieldLabel(error.field)}: ${error.message}`,
      })),
    });
    return true;
  };

  const isCountedEvaluation = (evaluation) =>
    !EXCLUDED_JUDGMENT_STATUSES.includes(evaluation?.statusOfJudgment);

  // رد خطأ موحّد من GLOBAL_ERRORS
  const failJson = (res, statusCode, code) =>
    res.status(statusCode).json({ success: false, code, ...GLOBAL_ERRORS[code] });

  // يتحقق من الـ id ويجلب الطلب للقراءة فقط (lean)؛ عند الفشل يرسل الرد بنفسه ويرجع null
  const loadApplicationOrFail = async (res, id) => {
    if (!isValidId(id)) {
      failJson(res, 400, "INVALID_ID");
      return null;
    }
    const application = await Application.findById(id).lean();
    if (!application) {
      failJson(res, 404, "APPLICATION_NOT_FOUND");
      return null;
    }
    return application;
  };

  const averageOf = (evaluations) => {
    const counted = evaluations.filter(isCountedEvaluation);
    const total = counted.reduce(
      (sum, e) => sum + toNum(e.evaluation?.finalScore),
      0,
    );
    return {
      counted,
      average: counted.length ? round2(total / counted.length) : null,
    };
  };

  const refreshApplicationScores = async (application) => {
    const evaluations = await Evaluation.find({ application: application._id })
      .select(SUMMARY_FIELDS)
      .lean();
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
    const { evaluation, scoreDetails, researchScores } = calculateGrades(application);

    return {
      suggested: {
        evaluation,
        scoreDetails: decorateScoreDetails(scoreDetails),
        researchScores,
      },
      finalAvgScore: average,
      evaluationsCount: counted.length,
      countedEvaluations: counted.length,
      totalEvaluationsCount: evaluations.length,
    };
  };

  const getSuggestedGrades = withErrorHandling(async (req, res) => {
    const application = await loadApplicationOrFail(res, req.params.id);
    if (!application) return;

    if (!canViewGrades(application, req.user)) {
      return res
        .status(403)
        .json({ success: false, code: "FORBIDDEN_VIEW", ...GLOBAL_ERRORS.FORBIDDEN_VIEW });
    }

    // قراءة فقط: الدرجات المقترحة تُحفظ عند إنشاء الطلب/تحديثه، ولا يجري
    // أي تعديل على قاعدة البيانات أثناء طلب GET.
    const { evaluation, scoreDetails, researchScores } = calculateGrades(application);

    return res.status(200).json({
      success: true,
      data: {
        evaluation,
        scoreDetails: decorateScoreDetails(scoreDetails),
        researchScores,
        limits,
        status: application.status,
        referenceCode: application.referenceCode ?? null,
        finalAvgScore: isPrivileged(req.user.role)
          ? application.finalAvgScore ?? null
          : null,
      },
    });
  });

  const createEvaluation = withErrorHandling(async (req, res) => {
    const application = await loadApplicationOrFail(res, req.params.id);
    if (!application) return;

    const requesterId = userIdOf(req.user);
    // كل رفض لتسجيل تقييم يُسجَّل warn (كود الرفض + سياق آمن)
    const rejectEvaluation = (statusCode, code) => {
      log.warn("evaluation.submit", {
        code,
        applicationId: application._id,
        actorId: requesterId,
      });
      return res.status(statusCode).json({
        success: false,
        code,
        ...GLOBAL_ERRORS[code],
      });
    };

    if (
      req.user.role !== "judge" ||
      !isAssignedJudge(application, requesterId)
    ) {
      return rejectEvaluation(403, "NOT_ASSIGNED_JUDGE");
    }
    if (application.status === STATUS.DRAFT) {
      return rejectEvaluation(400, "CANNOT_EVALUATE_DRAFT");
    }
    if (
      application.status === STATUS.EVALUATED ||
      hasJudgeFinished(application, requesterId)
    ) {
      return rejectEvaluation(403, "EVALUATION_LOCKED");
    }

    // إذا كان المحكّم قد استُبدل سابقًا ثم أُعيد تكليفه، يُزال تقييمه القديم
    // «المستبدل» حتى يتمكن من إدخال تقييم جديد دون الاصطدام بفهرس uniqueness.
    const previousEvaluation = await Evaluation.findOne({
      application: application._id,
      judgmentId: requesterId,
    });
    if (previousEvaluation) {
      if (previousEvaluation.statusOfJudgment !== REPLACED_STATUS) {
        return rejectEvaluation(409, "ALREADY_EVALUATED");
      }
      await Evaluation.deleteOne({ _id: previousEvaluation._id });
    }

    if (
      rejectResearchScoreErrors(
        res,
        researchScoreErrorsOf(req.body.evaluation, application),
      )
    ) {
      return;
    }

    const evaluation = new Evaluation({
      awardId: application.awardId,
      applicantId: application.applicantId,
      judgmentId: requesterId,
      application: application._id,
      evaluation: buildEvaluation(req.body.evaluation, application),
      statusOfJudgment: judgmentPendingStatus,
    });

    try {
      await evaluation.save();
    } catch (err) {
      if (err?.code === 11000) {
        return rejectEvaluation(409, "ALREADY_EVALUATED");
      }
      throw err;
    }

    const evaluations = await refreshApplicationScores(application);
    log.info("evaluation.submit", {
      applicationId: application._id,
      actorId: requesterId,
      evaluationId: evaluation._id,
      statusOfJudgment: evaluation.statusOfJudgment,
    });
    return res.status(201).json({
      success: true,
      data: { evaluation, summary: buildSummary(application, evaluations) },
    });
  });

  const updateEvaluation = withErrorHandling(async (req, res) => {
    const { id, evaluationId } = req.params;
    if (!isValidId(id) || !isValidId(evaluationId)) {
      return failJson(res, 400, "INVALID_ID");
    }

    const [application, evaluation] = await Promise.all([
      Application.findById(id),
      Evaluation.findOne({ _id: evaluationId, application: id }),
    ]);
    if (!application) {
      return failJson(res, 404, "APPLICATION_NOT_FOUND");
    }
    if (!evaluation) {
      return failJson(res, 404, "EVALUATION_NOT_FOUND");
    }

    if (String(evaluation.judgmentId) !== userIdOf(req.user)) {
      log.warn("evaluation.edit", {
        code: "FORBIDDEN_EDIT",
        applicationId: application._id,
        evaluationId,
        actorId: userIdOf(req.user),
      });
      return res.status(403).json({
        success: false,
        code: "FORBIDDEN_EDIT",
        ...GLOBAL_ERRORS.FORBIDDEN_EDIT,
      });
    }
    if (
      application.status === STATUS.EVALUATED ||
      evaluation.lockedByJudgeAt ||
      evaluation.statusOfJudgment !== judgmentPendingStatus
    ) {
      log.warn("evaluation.edit", {
        code: "EVALUATION_LOCKED",
        applicationId: application._id,
        evaluationId,
        actorId: userIdOf(req.user),
      });
      return res.status(403).json({
        success: false,
        code: "EVALUATION_LOCKED",
        ...GLOBAL_ERRORS.EVALUATION_LOCKED,
      });
    }

    if (
      rejectResearchScoreErrors(
        res,
        researchScoreErrorsOf(req.body.evaluation, application),
      )
    ) {
      return;
    }

    evaluation.evaluation = buildEvaluation(req.body.evaluation, application);
    await evaluation.save();

    const evaluations = await refreshApplicationScores(application);
    log.info("evaluation.edit", {
      applicationId: application._id,
      actorId: userIdOf(req.user),
      evaluationId: evaluation._id,
    });
    return res.status(200).json({
      success: true,
      data: { evaluation, summary: buildSummary(application, evaluations) },
    });
  });

  const updateJudgmentStatus = withErrorHandling(async (req, res) => {
    const { id, evaluationId } = req.params;
    if (!isValidId(id) || !isValidId(evaluationId)) {
      return failJson(res, 400, "INVALID_ID");
    }
    const application = await Application.findById(id);
    if (!application) {
      return failJson(res, 404, "APPLICATION_NOT_FOUND");
    }
    // بعد إعلان النتيجة (تم التقييم) لا يُسمح بتغيير حالة التحكيم
    if (application.status === STATUS.EVALUATED) {
      log.warn("evaluation.status-change", {
        code: "EVALUATION_LOCKED",
        applicationId: application._id,
        evaluationId,
        actorId: userIdOf(req.user),
      });
      return res.status(403).json({
        success: false,
        code: "EVALUATION_LOCKED",
        ...GLOBAL_ERRORS.EVALUATION_LOCKED,
      });
    }

    const evaluation = await Evaluation.findOneAndUpdate(
      { _id: evaluationId, application: application._id },
      { $set: { statusOfJudgment: req.body.statusOfJudgment } },
      { new: true, runValidators: true },
    );
    if (!evaluation) {
      return res.status(404).json({
        success: false,
        code: "EVALUATION_NOT_FOUND",
        ...GLOBAL_ERRORS.EVALUATION_NOT_FOUND,
      });
    }

    const evaluations = await refreshApplicationScores(application);
    log.info("evaluation.status-change", {
      applicationId: application._id,
      actorId: userIdOf(req.user),
      evaluationId: evaluation._id,
      statusOfJudgment: evaluation.statusOfJudgment,
    });
    return res.status(200).json({
      success: true,
      data: { evaluation, summary: buildSummary(application, evaluations) },
    });
  });

  const deleteEvaluation = withErrorHandling(async (req, res) => {
    const { id, evaluationId } = req.params;
    if (!isValidId(id) || !isValidId(evaluationId)) {
      return failJson(res, 400, "INVALID_ID");
    }
    const application = await Application.findById(id);
    if (!application) {
      return failJson(res, 404, "APPLICATION_NOT_FOUND");
    }
    // بعد إعلان النتيجة (تم التقييم) لا يُسمح بحذف التقييمات
    if (application.status === STATUS.EVALUATED) {
      log.warn("evaluation.delete", {
        code: "EVALUATION_LOCKED",
        applicationId: application._id,
        evaluationId,
        actorId: userIdOf(req.user),
      });
      return res.status(403).json({
        success: false,
        code: "EVALUATION_LOCKED",
        ...GLOBAL_ERRORS.EVALUATION_LOCKED,
      });
    }

    const evaluation = await Evaluation.findOneAndDelete({
      _id: evaluationId,
      application: application._id,
    });
    if (!evaluation) {
      return res.status(404).json({
        success: false,
        code: "EVALUATION_NOT_FOUND",
        ...GLOBAL_ERRORS.EVALUATION_NOT_FOUND,
      });
    }

    const evaluations = await refreshApplicationScores(application);
    log.info("evaluation.delete", {
      applicationId: application._id,
      actorId: userIdOf(req.user),
      evaluationId: evaluation._id,
    });
    return res.status(200).json({
      success: true,
      data: {
        summary: buildSummary(application, evaluations),
        message: "تم حذف التقييم بنجاح",
      },
    });
  });

  const getAllEvaluations = withErrorHandling(async (req, res) => {
    const application = await loadApplicationOrFail(res, req.params.id);
    if (!application) return;

    const evaluations = await Evaluation.find({ application: application._id })
      .populate(EVALUATION_JUDGE_POPULATE)
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      data: { evaluations, summary: buildSummary(application, evaluations) },
    });
  });

  const getMyEvaluation = withErrorHandling(async (req, res) => {
    const { id } = req.params;
    const application = await loadApplicationOrFail(res, id);
    if (!application) return;

    const evaluation = await Evaluation.findOne({
      application: id,
      judgmentId: userIdOf(req.user),
    }).lean();
    if (!evaluation) {
      return failJson(res, 404, "EVALUATION_NOT_FOUND");
    }

    return res.status(200).json({ success: true, data: { evaluation } });
  });

  const getEvaluationSummary = withErrorHandling(async (req, res) => {
    const application = await loadApplicationOrFail(res, req.params.id);
    if (!application) return;

    if (!canViewEvaluations(application, req.user)) {
      return res
        .status(403)
        .json({ success: false, code: "FORBIDDEN_VIEW", ...GLOBAL_ERRORS.FORBIDDEN_VIEW });
    }

    if (isPrivileged(req.user.role)) {
      const evaluations = await Evaluation.find({
        application: application._id,
      })
        .populate(EVALUATION_JUDGE_POPULATE)
        .sort({ createdAt: -1 })
        .lean();
      return res.status(200).json({
        success: true,
        data: { ...buildSummary(application, evaluations), evaluations },
      });
    }

    const [evaluations, mine] = await Promise.all([
      Evaluation.find({ application: application._id })
        .select(SUMMARY_FIELDS)
        .lean(),
      Evaluation.findOne({
        application: application._id,
        judgmentId: userIdOf(req.user),
      })
        .populate(EVALUATION_JUDGE_POPULATE)
        .lean(),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        ...buildSummary(application, evaluations),
        finalAvgScore: null,
        mine,
      },
    });
  });

  return {
    getSuggestedGrades,
    createEvaluation,
    updateEvaluation,
    updateJudgmentStatus,
    deleteEvaluation,
    getAllEvaluations,
    getMyEvaluation,
    getEvaluationSummary,
    buildEvaluation,
  };
};

module.exports = { createEvaluationController };
