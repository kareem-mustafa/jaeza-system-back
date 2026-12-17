const {
  JUDGE_PROFILE_FIELDS,
  ACADEMIC_NESTED_POPULATE,
} = require("../../../utils/encouraging/human/references");
const { STATUS } = require("../../../utils/encouraging/human/status");
const { GLOBAL_ERRORS } = require("../../../errors/encouraging/human");
const {
  JUDGE_PROGRESS_STATUS,
} = require("../../../utils/encouraging/human/status");
const { createModuleLogger } = require("../../../utils/logger");
const scoreVisibility = require("../../../utils/scoreVisibility");
const { sectionAveragesFrom } = require("../../../utils/evaluationScoring");
const {
  fourthJudgeId,
} = require("../../../services/fourthJudge");
const mongoose = require("mongoose");

const PRIVILEGED_ROLES = ["admin", "supervisor"];

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

const isPrivileged = (role) => PRIVILEGED_ROLES.includes(role);

const idOf = (ref) => String(ref?._id || ref);

const isOwnerOf = (application, userId) => idOf(application.applicantId) === userId;

const isAssignedJudge = (application, userId) =>
  (application.judgmentIds || []).some((judge) => idOf(judge) === userId);

const REPLACED_STATUS = "مستبدل";
const REJECTED_STATUS = "مرفوض";

const EXCLUDED_JUDGMENT_STATUSES = [REJECTED_STATUS, REPLACED_STATUS];

const SUMMARY_FIELDS = "judgeId statusOfJudgment evaluation.finalScore";

const EVALUATION_JUDGE_POPULATE = {
  path: "judgeId",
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
    loggerModule = "encouraging/human/evaluation",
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

  const buildEvaluation = (payload, application) =>
    normalizeEvaluation(payload || {}, application);

  // درجات الأبحاث لازم تكون لأبحاث موجودة على الطلب نفسه (المجلس + الدولي)
  // — أي researchId غريب يُرفض هنا بدل ما يتخزن كدرجة يتيمة.
  const ownedResearchIds = (application) => {
    const ids = new Set();
    for (const list of [
      application?.councilApprovedResearch,
      application?.internationalResearchEvaluation,
    ]) {
      if (!Array.isArray(list)) continue;
      for (const entry of list) {
        const id = String(entry?._id || "").trim().toLowerCase();
        if (id) ids.add(id);
      }
    }
    return ids;
  };

  const hasForeignResearchId = (payload, application) => {
    const owned = ownedResearchIds(application);
    for (const list of [payload?.councilApproved, payload?.researchScores]) {
      if (!Array.isArray(list)) continue;
      for (const row of list) {
        const researchId = row?.researchId;
        if (researchId === null || researchId === undefined || researchId === "") continue;
        if (!owned.has(String(researchId).trim().toLowerCase())) return true;
      }
    }
    return false;
  };

  const isCountedEvaluation = (evaluation) =>
    !EXCLUDED_JUDGMENT_STATUSES.includes(evaluation?.statusOfJudgment);

  const failJson = (res, statusCode, code) =>
    res.status(statusCode).json({ success: false, code, ...GLOBAL_ERRORS[code] });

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
    const { counted, average } = averageOf(evaluations, application);
    const judgmentsBy = [...new Set(counted.map((e) => String(e.judgeId)))];

    await Promise.all([
      Application.updateOne(
        { _id: application._id },
        { $set: { judgmentsBy, finalAvgScore: average } },
      ),
      Evaluation.updateMany(
        { application: application._id },
        [{ $set: { myFinalScore: "$evaluation.finalScore" } }],
        { updatePipeline: true },
      ),
    ]);

    return evaluations;
  };

  /**
   * القسم في دليل الدرجات ← مجموعات التقييم التي يتكوّن منها.
   * المفاتيح هي نفس مفاتيح أقسام الواجهة (award-scoring.config)، والقيم
   * هي مفاتيح المجموعات التي يرسلها نموذج التقييم في الطلب.
   */
  const SECTION_GROUPS = {
    scientificPublishing: ['councilApprovedResearchScore', 'internationalResearchScore'],
    scientificActivity: ['scientificActivity'],
  };

  const buildSummary = (evaluations, application, user) => {
    const { counted, average } = averageOf(evaluations, application);
    const collectScoreAverages = (objs) => {
      const sums = {};
      const counts = {};
      const visit = (value, path) => {
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          Object.entries(value).forEach(([k, v]) => visit(v, path ? `${path}.${k}` : k));
        } else if (typeof value === 'number' && Number.isFinite(value)) {
          sums[path] = (sums[path] || 0) + value;
          counts[path] = (counts[path] || 0) + 1;
        }
      };
      (objs || []).forEach((ev) => visit(ev?.evaluation || {}, ''));
      const out = {};
      Object.keys(sums).forEach((p) => {
        const parts = p.split('.');
        let node = out;
        parts.forEach((part, idx) => {
          if (idx === parts.length - 1) {
            node[part] = Math.round((sums[p] / counts[p]) * 100) / 100;
          } else {
            node[part] = node[part] || {};
            node = node[part];
          }
        });
      });
      return out;
    };
    const scoreAverages = collectScoreAverages(counted);
    const sectionAverages = sectionAveragesFrom(scoreAverages, SECTION_GROUPS);



    const summary = {
      finalAvgScore: average,
      scoreAverages,
      sectionAverages,
      evaluationsCount: counted.length,
      countedEvaluations: counted.length,
      totalEvaluationsCount: evaluations.length,

      fourthJudge: fourthJudgeId(application)
        ? { judgeId: fourthJudgeId(application), statusLabel: "محكم رابع" }
        : null,

      replacedJudges: (application?.replacedJudges || []).map((entry) => ({
        judgeId: entry.judge,
        statusLabel: "مستبدل",
        finalScore: entry.finalScore ?? null,
      })),
    };

    return scoreVisibility.shapeSummary(summary, application, user);
  };

  const createEvaluation = withErrorHandling(async (req, res) => {
    const application = await loadApplicationOrFail(res, req.params.id);
    if (!application) return;

    const requesterId = userIdOf(req.user);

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

    // الفحص قبل أي كتابة (بما فيها حذف التقييم المستبدَل) حتى لا يضيع شيء عند الرفض.
    if (hasForeignResearchId(req.body.evaluation, application)) {
      return rejectEvaluation(400, "EVALUATION_RESEARCH_NOT_FOUND");
    }

    let previousQuery = Evaluation.findOne({
      application: application._id,
      judgeId: requesterId,
    });
    if (previousQuery && typeof previousQuery.select === "function") {
      previousQuery = previousQuery.select("_id statusOfJudgment");
    }
    const previousEvaluation =
      previousQuery && typeof previousQuery.lean === "function"
        ? await previousQuery.lean()
        : await previousQuery;
    if (previousEvaluation) {
      if (previousEvaluation.statusOfJudgment !== REPLACED_STATUS) {
        return rejectEvaluation(409, "ALREADY_EVALUATED");
      }
      await Evaluation.deleteOne({ _id: previousEvaluation._id });
    }

    const evaluation = new Evaluation({
      awardId: application.awardId,
      applicantId: application.applicantId,
      judgeId: requesterId,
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
      data: { evaluation, summary: buildSummary(evaluations, application, req.user) },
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

    if (String(evaluation.judgeId) !== userIdOf(req.user)) {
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

    if (hasForeignResearchId(req.body.evaluation, application)) {
      log.warn("evaluation.edit", {
        code: "EVALUATION_RESEARCH_NOT_FOUND",
        applicationId: application._id,
        evaluationId,
        actorId: userIdOf(req.user),
      });
      return res.status(400).json({
        success: false,
        code: "EVALUATION_RESEARCH_NOT_FOUND",
        ...GLOBAL_ERRORS.EVALUATION_RESEARCH_NOT_FOUND,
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
      data: { evaluation, summary: buildSummary(evaluations, application, req.user) },
    });
  });

  const updateJudgmentStatus = withErrorHandling(async (req, res) => {
    const { id, evaluationId } = req.params;
    if (!isValidId(id) || !isValidId(evaluationId)) {
      return failJson(res, 400, "INVALID_ID");
    }
    let applicationQuery = Application.findById(id);
    if (applicationQuery && typeof applicationQuery.select === "function") {
      applicationQuery = applicationQuery.select("status judgeProgress replacedJudges");
    }
    const application =
      applicationQuery && typeof applicationQuery.lean === "function"
        ? await applicationQuery.lean()
        : await applicationQuery;
    if (!application) {
      return failJson(res, 404, "APPLICATION_NOT_FOUND");
    }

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
      { returnDocument: "after", runValidators: true },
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
      data: { evaluation, summary: buildSummary(evaluations, application, req.user) },
    });
  });

  const deleteEvaluation = withErrorHandling(async (req, res) => {
    const { id, evaluationId } = req.params;
    if (!isValidId(id) || !isValidId(evaluationId)) {
      return failJson(res, 400, "INVALID_ID");
    }
    let applicationQuery = Application.findById(id);
    if (applicationQuery && typeof applicationQuery.select === "function") {
      applicationQuery = applicationQuery.select("status judgeProgress replacedJudges");
    }
    const application =
      applicationQuery && typeof applicationQuery.lean === "function"
        ? await applicationQuery.lean()
        : await applicationQuery;
    if (!application) {
      return failJson(res, 404, "APPLICATION_NOT_FOUND");
    }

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
        summary: buildSummary(evaluations, application, req.user),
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
      data: { evaluations, summary: buildSummary(evaluations, application, req.user) },
    });
  });

  const getMyEvaluation = withErrorHandling(async (req, res) => {
    const { id } = req.params;
    const application = await loadApplicationOrFail(res, id);
    if (!application) return;

    const evaluation = await Evaluation.findOne({
      application: id,
      judgeId: userIdOf(req.user),
    }).populate(EVALUATION_JUDGE_POPULATE)
    .lean();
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
        data: { ...buildSummary(evaluations, application, req.user), evaluations },
      });
    }

    const [evaluations, mine] = await Promise.all([
      Evaluation.find({ application: application._id })
        .select(SUMMARY_FIELDS)
        .lean(),
      Evaluation.findOne({
        application: application._id,
        judgeId: userIdOf(req.user),
      })
        .populate(EVALUATION_JUDGE_POPULATE)
        .lean(),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        ...buildSummary(evaluations, application, req.user),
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
