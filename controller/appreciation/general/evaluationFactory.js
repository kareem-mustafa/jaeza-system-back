// مصنع كنترولر تقييمات جائزة التقديرية — القطاع العلمي.
// المنطق نفسه لكل الجوائز؛ الاختلافات (السقوف والموديلات) تُمرَّر من deps،
// وهي مبنية أصلًا على scoringConfig الخاص بالقطاع.

const {
  JUDGE_PROFILE_FIELDS,
  ACADEMIC_NESTED_POPULATE,
} = require("../../../utils/appreciation/general/academicRefs");
const { STATUS } = require("../../../utils/appreciation/general/applicationStatus");
const { GLOBAL_ERRORS } = require("../../../errors/appreciation/general");
const {
  JUDGE_PROGRESS_STATUS,
} = require("../../../utils/appreciation/general/judgeProgress");
const { createModuleLogger } = require("../../../utils/logger");
const {
  filterCountedEvaluations,
} = require("../../../services/fourthArbitratorService");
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
    normalizeEvaluation,
    limits,
    judgmentPendingStatus,
    loggerModule = "appreciationGeneral/evaluation",
  } = deps;

  const log = createModuleLogger(loggerModule);

  const hasJudgeFinished = (application, judgeId) =>
    (application.judgeProgress || []).some(
      (item) =>
        idOf(item.judgeId) === judgeId &&
        item.status === JUDGE_PROGRESS_STATUS.FINISHED,
    );

  const canViewEvaluations = (application, user) =>
    isPrivileged(user.role) || isAssignedJudge(application, userIdOf(user)) ||
    isOwnerOf(application, userIdOf(user));

  // الإجماليات (finalScore والمجاميع) محسوبة ومقصوصة على السقوف دائمًا
  const buildEvaluation = (payload, application) =>
    normalizeEvaluation(payload || {}, application, limits);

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

  const averageOf = (evaluations, application) => {
    const counted = filterCountedEvaluations(evaluations, application).filter(
      isCountedEvaluation,
    );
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
    const { counted, average } = averageOf(evaluations, application);
    const judgmentsBy = [...new Set(counted.map((e) => String(e.judgmentId)))];

    // المتوسط النهائي يُخزَّن في مستندات الـevaluations نفسها، ويتحدّث لما أي محكّم يحفظ
    await Promise.all([
      Evaluation.updateMany(
        { application: application._id },
        average === null
          ? { $set: { finalAvgScore: null } }
          : { $set: { finalAvgScore: average } },
      ),
      Application.updateOne(
        { _id: application._id },
        { $set: { judgmentsBy, finalAvgScore: average } },
      ),
    ]);

    return evaluations;
  };

  const buildSummary = (evaluations, application) => {
    const { counted, average } = averageOf(evaluations, application);

    return {
      finalAvgScore: average,
      evaluationsCount: counted.length,
      countedEvaluations: counted.length,
      totalEvaluationsCount: evaluations.length,
      // المحكم الرابع يظهر متميزًا في الملخص والإدارة
      fourthArbitrator: application?.fourthArbitrator?.judgeId
        ? {
            judgeId: application.fourthArbitrator.judgeId,
            status: application.fourthArbitrator.status ?? null,
            countedInAverage: counted.some(
              (entry) =>
                String(entry.judgmentId?._id || entry.judgmentId) ===
                String(
                  application.fourthArbitrator.judgeId?._id ||
                    application.fourthArbitrator.judgeId,
                ),
            ),
          }
        : null,
    };
  };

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
      data: { evaluation, summary: buildSummary(evaluations, application) },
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
      data: { evaluation, summary: buildSummary(evaluations, application) },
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
      data: { evaluation, summary: buildSummary(evaluations, application) },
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
        summary: buildSummary(evaluations, application),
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
      data: { evaluations, summary: buildSummary(evaluations, application) },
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
        data: { ...buildSummary(evaluations, application), evaluations },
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
        ...buildSummary(evaluations, application),
        finalAvgScore: null,
        mine,
      },
    });
  });

  return {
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
