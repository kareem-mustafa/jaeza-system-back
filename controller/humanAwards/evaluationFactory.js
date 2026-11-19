// مصنع كنترولر تقييمات جوائز العلوم الإنسانية (التشجيعية والتقديرية).
// المنطق نفسه للجائزتين؛ الاختلافات (السقوف والفاليديشن والموديلات)
// تُمرَّر من deps، وهي مبنية أصلًا على scoringConfig الخاص بكل جائزة.

const mongoose = require("mongoose");
const {
  JUDGE_PROFILE_FIELDS,
  ACADEMIC_NESTED_POPULATE,
} = require("../../utils/academicRefs");
const { STATUS } = require("../../utils/applicationStatus");
const { GLOBAL_ERRORS } = require("../../config/formRules");
const {
  JUDGE_PROGRESS_STATUS,
} = require("../../utils/superiority/general/judgeProgress");

const PRIVILEGED_ROLES = ["admin", "supervisor"];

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

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);
const userIdOf = (user) => String(user._id || user.id);
const idOf = (ref) => String(ref?._id || ref);
const isPrivileged = (role) => PRIVILEGED_ROLES.includes(role);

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
    upsertSuggestedGrades,
    decorateScoreDetails,
    limits,
    judgmentPendingStatus,
  } = deps;

  const isAssignedJudge = (application, userId) =>
    (application.judgmentIds || []).some((judge) => idOf(judge) === userId);

  const isOwnerOf = (application, userId) =>
    idOf(application.applicantId) === userId;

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

  const buildEvaluation = (payload, application) => {
    const normalized = normalizeEvaluation(payload || {}, application);
    return {
      ...normalized,
      // الإجماليات محسوبة من السيرفر دائمًا
      finalScore: normalized.finalScore,
    };
  };

  /**
   * يرفض أي درجة بحث تتجاوز حدّها الخاص (بحث المجلس 5، البحث الدولي 7،
   * درجة دور الباحث 1). التحقق هنا لأن حدود البحث تعتمد على نوعه في الطلب.
   */
  const researchScoreErrorsOf = (payload, application) => {
    if (typeof validateResearchScores !== "function") return [];
    return validateResearchScores(payload?.researchScores, application) || [];
  };

  const rejectResearchScoreErrors = (res, errors) => {
    if (!errors.length) return false;
    res.status(400).json({
      success: false,
      code: "VALIDATION_ERROR",
      message: "درجات الأبحاث خارج الحدود المسموح بها.",
      errors,
    });
    return true;
  };

  const isCountedEvaluation = (evaluation) =>
    !EXCLUDED_JUDGMENT_STATUSES.includes(evaluation?.statusOfJudgment);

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
    if (!isValidId(req.params.id)) {
      return res
        .status(400)
        .json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({
        success: false,
        code: "APPLICATION_NOT_FOUND",
        ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND,
      });
    }

    if (!canViewGrades(application, req.user)) {
      return res
        .status(403)
        .json({ success: false, code: "FORBIDDEN_VIEW", ...GLOBAL_ERRORS.FORBIDDEN_VIEW });
    }

    const { evaluation, scoreDetails, researchScores } = calculateGrades(application);
    upsertSuggestedGrades(application).catch((err) =>
      console.error("getSuggestedGrades: فشل حفظ Grades", err.message),
    );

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
    if (!isValidId(req.params.id)) {
      return res
        .status(400)
        .json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({
        success: false,
        code: "APPLICATION_NOT_FOUND",
        ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND,
      });
    }

    const requesterId = userIdOf(req.user);
    if (
      req.user.role !== "judge" ||
      !isAssignedJudge(application, requesterId)
    ) {
      return res.status(403).json({
        success: false,
        code: "NOT_ASSIGNED_JUDGE",
        ...GLOBAL_ERRORS.NOT_ASSIGNED_JUDGE,
      });
    }
    if (application.status === STATUS.DRAFT) {
      return res.status(400).json({
        success: false,
        code: "CANNOT_EVALUATE_DRAFT",
        ...GLOBAL_ERRORS.CANNOT_EVALUATE_DRAFT,
      });
    }
    if (
      application.status === STATUS.EVALUATED ||
      hasJudgeFinished(application, requesterId)
    ) {
      return res.status(403).json({
        success: false,
        code: "EVALUATION_LOCKED",
        ...GLOBAL_ERRORS.EVALUATION_LOCKED,
      });
    }

    const alreadyEvaluated = await Evaluation.exists({
      application: application._id,
      judgmentId: requesterId,
    });
    if (alreadyEvaluated) {
      return res.status(409).json({
        success: false,
        code: "ALREADY_EVALUATED",
        ...GLOBAL_ERRORS.ALREADY_EVALUATED,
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
        return res.status(409).json({
          success: false,
          code: "ALREADY_EVALUATED",
          ...GLOBAL_ERRORS.ALREADY_EVALUATED,
        });
      }
      throw err;
    }

    const evaluations = await refreshApplicationScores(application);
    return res.status(201).json({
      success: true,
      data: { evaluation, summary: buildSummary(application, evaluations) },
    });
  });

  const updateEvaluation = withErrorHandling(async (req, res) => {
    const { id, evaluationId } = req.params;
    if (!isValidId(id) || !isValidId(evaluationId)) {
      return res
        .status(400)
        .json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }

    const [application, evaluation] = await Promise.all([
      Application.findById(id),
      Evaluation.findOne({ _id: evaluationId, application: id }),
    ]);
    if (!application) {
      return res.status(404).json({
        success: false,
        code: "APPLICATION_NOT_FOUND",
        ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND,
      });
    }
    if (!evaluation) {
      return res.status(404).json({
        success: false,
        code: "EVALUATION_NOT_FOUND",
        ...GLOBAL_ERRORS.EVALUATION_NOT_FOUND,
      });
    }

    if (String(evaluation.judgmentId) !== userIdOf(req.user)) {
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
    return res.status(200).json({
      success: true,
      data: { evaluation, summary: buildSummary(application, evaluations) },
    });
  });

  const updateJudgmentStatus = withErrorHandling(async (req, res) => {
    const { id, evaluationId } = req.params;
    if (!isValidId(evaluationId)) {
      return res
        .status(400)
        .json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    if (!isValidId(id)) {
      return res
        .status(400)
        .json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    const application = await Application.findById(id);
    if (!application) {
      return res.status(404).json({
        success: false,
        code: "APPLICATION_NOT_FOUND",
        ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND,
      });
    }
    // بعد إعلان النتيجة (تم التقييم) مفيش تغيير على حالة التحكيم
    if (application.status === STATUS.EVALUATED) {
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
    return res.status(200).json({
      success: true,
      data: { evaluation, summary: buildSummary(application, evaluations) },
    });
  });

  const deleteEvaluation = withErrorHandling(async (req, res) => {
    const { id, evaluationId } = req.params;
    if (!isValidId(evaluationId)) {
      return res
        .status(400)
        .json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    if (!isValidId(id)) {
      return res
        .status(400)
        .json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    const application = await Application.findById(id);
    if (!application) {
      return res.status(404).json({
        success: false,
        code: "APPLICATION_NOT_FOUND",
        ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND,
      });
    }
    // بعد إعلان النتيجة (تم التقييم) مفيش حذف تقييمات
    if (application.status === STATUS.EVALUATED) {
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
    return res.status(200).json({
      success: true,
      data: {
        summary: buildSummary(application, evaluations),
        message: "تم حذف التقييم بنجاح",
      },
    });
  });

  const getAllEvaluations = withErrorHandling(async (req, res) => {
    if (!isValidId(req.params.id)) {
      return res
        .status(400)
        .json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({
        success: false,
        code: "APPLICATION_NOT_FOUND",
        ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND,
      });
    }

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
    if (!isValidId(id)) {
      return res
        .status(400)
        .json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }

    const [applicationExists, evaluation] = await Promise.all([
      Application.exists({ _id: id }),
      Evaluation.findOne({
        application: id,
        judgmentId: userIdOf(req.user),
      }).lean(),
    ]);
    if (!applicationExists) {
      return res.status(404).json({
        success: false,
        code: "APPLICATION_NOT_FOUND",
        ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND,
      });
    }
    if (!evaluation) {
      return res.status(404).json({
        success: false,
        code: "EVALUATION_NOT_FOUND",
        ...GLOBAL_ERRORS.EVALUATION_NOT_FOUND,
      });
    }

    return res.status(200).json({ success: true, data: { evaluation } });
  });

  const getEvaluationSummary = withErrorHandling(async (req, res) => {
    if (!isValidId(req.params.id)) {
      return res
        .status(400)
        .json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({
        success: false,
        code: "APPLICATION_NOT_FOUND",
        ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND,
      });
    }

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
