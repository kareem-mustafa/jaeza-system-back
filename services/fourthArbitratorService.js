/**
 * خدمة المحكم الرابع — المصدر الوحيد لشروط التفعيل.
 *
 * «اكتمال التحكيم» يعني: ثلاثة محكّمين أساسيين نشطين معيّنين، وكلٌّ منهم
 * أنهاه (judgeProgress = finished)، ولكلٍّ تقييم محفوظ ومقفل وغير مرفوض/
 * مستبدل، والطلب ليس مسودة، والجائزة ليست مفتوحة.
 */

const Award = require("../models/global/Award");
const {
  FOURTH_ARBITRATOR_STATUS,
  ARBITRATOR_SLOT,
  PRIMARY_ARBITRATORS_COUNT,
  VALID_JUDGMENT_STATUSES,
  FOURTH_ARBITRATOR_COUNTED_IN_AVERAGE,
} = require("../config/arbitration");
const { AWARD_OPEN_STATUS } = require("../utils/awardStatus");

const idOf = (ref) => String(ref?._id || ref || "");

const isFourthJudge = (application, userId) =>
  Boolean(userId) && idOf(application?.fourthArbitrator?.judgeId) === String(userId);

/** المحكّمون الأساسيون: من judgeProgress (slot != fourth)، وإلا judgmentIds */
const primaryJudgeIds = (application) => {
  const progress = Array.isArray(application?.judgeProgress) ? application.judgeProgress : [];
  const fromProgress = progress
    .filter((entry) => (entry?.slot || ARBITRATOR_SLOT.PRIMARY) !== ARBITRATOR_SLOT.FOURTH)
    .map((entry) => idOf(entry?.judgeId))
    .filter(Boolean);
  if (fromProgress.length > 0) return fromProgress;
  return (application?.judgmentIds || [])
    .map(idOf)
    .filter(Boolean)
    .filter((id) => !isFourthJudge(application, id));
};

const progressOf = (application, judgeId) =>
  (application?.judgeProgress || []).find((entry) => idOf(entry?.judgeId) === judgeId) || null;

/**
 * فحص شامل لأهلية تفعيل المحكم الرابع.
 * @returns {Promise<{allowed:boolean, eligible:boolean, reasons:string[],
 *   primaryJudgeIds:string[], finishedJudgeIds:string[], fourthStatus:string}>}
 */
const evaluateFourthArbitrator = async (
  application,
  { Evaluation = null, AwardModel = Award } = {},
) => {
  const reasons = [];
  const primaryIds = primaryJudgeIds(application);
  const uniquePrimary = [...new Set(primaryIds)];
  const finishedJudgeIds = uniquePrimary.filter((judgeId) => {
    const progress = progressOf(application, judgeId);
    return progress?.status === "finished";
  });

  if (uniquePrimary.length < PRIMARY_ARBITRATORS_COUNT) {
    reasons.push("PRIMARY_JUDGES_INCOMPLETE");
  }
  if (finishedJudgeIds.length < PRIMARY_ARBITRATORS_COUNT) {
    reasons.push("PRIMARY_JUDGES_NOT_FINISHED");
  }

  if (application?.status === "draft") {
    reasons.push("APPLICATION_IS_DRAFT");
  }

  if (Evaluation) {
    const evaluations = await Evaluation.find({
      application: application?._id,
      judgmentId: { $in: uniquePrimary },
    })
      .select("judgmentId statusOfJudgment lockedByJudgeAt evaluation.finalScore")
      .lean();
    for (const judgeId of uniquePrimary) {
      const evaluation = evaluations.find((entry) => idOf(entry.judgmentId) === judgeId);
      if (
        !evaluation ||
        !evaluation.lockedByJudgeAt ||
        evaluation.evaluation?.finalScore == null ||
        !VALID_JUDGMENT_STATUSES.includes(evaluation.statusOfJudgment)
      ) {
        reasons.push("PRIMARY_EVALUATIONS_INCOMPLETE");
        break;
      }
    }
  }

  // الجائزة لا يجوز أن تكون مفتوحة (نفس بوابة التحكيم الحالية)
  if (application?.awardId && AwardModel) {
    const award = await AwardModel.findById(application.awardId).select("status").lean();
    if (award?.status === AWARD_OPEN_STATUS) reasons.push("AWARD_STILL_OPEN");
  }

  const fourthStatus = application?.fourthArbitrator?.status || FOURTH_ARBITRATOR_STATUS.DISABLED;
  if (fourthStatus === FOURTH_ARBITRATOR_STATUS.ACTIVE) reasons.push("FOURTH_ALREADY_ACTIVE");

  // الأهلية = اكتمال الأساسيين فقط؛ التفعيل = الأهلية + عدم وجود تفعيل سابق
  const eligibleReasons = reasons.filter((reason) => reason !== "FOURTH_ALREADY_ACTIVE");
  return {
    eligible: eligibleReasons.length === 0,
    allowed: reasons.length === 0,
    reasons,
    primaryJudgeIds: uniquePrimary,
    finishedJudgeIds,
    fourthStatus,
    fourthJudgeId: application?.fourthArbitrator?.judgeId || null,
  };
};

/** تحديث علامة fourthArbitratorEligible على الطلب (Idempotent) */
const refreshFourthArbitratorEligible = async (application, { Evaluation = null } = {}) => {
  if (!application?._id) return null;
  const result = await evaluateFourthArbitrator(application, { Evaluation });
  const current = Boolean(application.fourthArbitratorEligible);
  if (current !== result.eligible) {
    await application.constructor.updateOne(
      { _id: application._id },
      {
        $set: {
          fourthArbitratorEligible: result.eligible,
          fourthArbitratorEligibleAt: result.eligible ? new Date() : null,
        },
      },
    );
  }
  return result;
};

/**
 * تفعيل المحكم الرابع بشكل ذرّي: شرط اكتمال الأهلية + عدم وجود تفعيل سابق
 * + عدم تكرار نفس المحكّم. يعيد null عند فشل الشرط (Race أو تجاوز).
 */
const activateFourthArbitrator = async (
  Application,
  { applicationId, judgeId, actorId, reason = null } = {},
) => {
  const now = new Date();
  return Application.findOneAndUpdate(
    {
      _id: applicationId,
      fourthArbitratorEligible: true,
      "fourthArbitrator.status": { $ne: FOURTH_ARBITRATOR_STATUS.ACTIVE },
      $or: [
        { "fourthArbitrator.judgeId": null },
        { "fourthArbitrator.judgeId": { $exists: false } },
        { "fourthArbitrator.judgeId": judgeId },
      ],
    },
    {
      $set: {
        "fourthArbitrator.judgeId": judgeId,
        "fourthArbitrator.status": FOURTH_ARBITRATOR_STATUS.ACTIVE,
        "fourthArbitrator.assignedAt": now,
        "fourthArbitrator.activatedAt": now,
        "fourthArbitrator.activatedBy": actorId || null,
        "fourthArbitrator.reason": reason,
      },
      $addToSet: { judgmentIds: judgeId },
      $push: {
        judgeProgress: {
          judgeId,
          slot: ARBITRATOR_SLOT.FOURTH,
          status: "not_started",
          startedAt: null,
          finishedAt: null,
        },
      },
    },
    { new: true, runValidators: true },
  );
};

/**
 * إعادة بناء تقدّم المحكّمين الأساسيين دون المساس بالمحكم الرابع:
 * سجل الرابع يُحفظ بحالته (منتهٍ/جارٍ) بعد أي استبدال أو إعادة تعيين،
 * ولا يُصفَّر إلى «لم يبدأ». مشتركة بين مصانع الجوائز الست.
 */
const mergeJudgeProgress = (application, judgeIds, makeDefault) => {
  const previous = new Map(
    (application.judgeProgress || []).map((item) => [
      String(item.judgeId?._id || item.judgeId),
      item,
    ]),
  );
  const fourthProgress = (application.judgeProgress || []).filter(
    (item) => item?.slot === ARBITRATOR_SLOT.FOURTH,
  );
  application.judgeProgress = [
    ...judgeIds.map(
      (judgeId) => previous.get(String(judgeId)) || makeDefault(judgeId),
    ),
    ...fourthProgress.filter(
      (item) => !judgeIds.some((judgeId) => String(judgeId) === String(item.judgeId)),
    ),
  ];
  return application.judgeProgress;
};

/**
 * دالة مركزية واحدة تحدّد أي التقييمات تدخل في المتوسط.
 * القرار الإداري في config/arbitration.js (سطر واحد).
 */
const filterCountedEvaluations = (evaluations, application) => {
  if (FOURTH_ARBITRATOR_COUNTED_IN_AVERAGE) return evaluations;
  const fourthId = idOf(application?.fourthArbitrator?.judgeId);
  if (!fourthId) return evaluations;
  return evaluations.filter((entry) => !isFourthJudge(application, idOf(entry?.judgmentId)));
};

module.exports = {
  isFourthJudge,
  primaryJudgeIds,
  progressOf,
  evaluateFourthArbitrator,
  refreshFourthArbitratorEligible,
  activateFourthArbitrator,
  mergeJudgeProgress,
  filterCountedEvaluations,
  ARBITRATOR_SLOT,
  FOURTH_ARBITRATOR_STATUS,
};
