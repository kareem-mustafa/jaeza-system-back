/**
 * كنترولر المحكم الرابع — مشترك بين الجوائز الست.
 * لا يحتوي أي منطق خاص بجائزة؛ الموديل يُمرَّر من مسار كل جائزة.
 */

const User = require("../../models/global/User");
const { GLOBAL_ERRORS } = require("../../config/formRules");
const { FOURTH_ARBITRATOR_STATUS } = require("../../config/arbitration");
const {
  evaluateFourthArbitrator,
  activateFourthArbitrator,
  isFourthJudge,
} = require("../../services/fourthArbitratorService");

const isValidId = (id) => /^[0-9a-fA-F]{24}$/.test(String(id || ""));

const fail = (res, statusCode, code, extra = {}) =>
  res.status(statusCode).json({
    success: false,
    code,
    ...(GLOBAL_ERRORS[code] || {}),
    ...extra,
  });

const reasonMessages = {
  PRIMARY_JUDGES_INCOMPLETE: "لم يكتمل تعيين المحكّمين الأساسيين الثلاثة على الطلب.",
  PRIMARY_JUDGES_NOT_FINISHED: "لم يُنهِ المحكّمون الأساسيون الثلاثة تحكيمهم بعد.",
  PRIMARY_EVALUATIONS_INCOMPLETE: "لم تُحفظ تقييمات المحكّمين الأساسيين مكتملة ومقفلة بعد.",
  APPLICATION_IS_DRAFT: "الطلب ما زال مسودة، ولا يمكن بدء التحكيم عليه.",
  AWARD_STILL_OPEN: "باب التقديم على الجائزة ما زال مفتوحًا، ويُغلق أولًا ثم يُستكمل التحكيم.",
  FOURTH_ALREADY_ACTIVE: "تم تفعيل المحكم الرابع على هذا الطلب من قبل.",
};

const reasonsWithMessages = (reasons = []) =>
  reasons.map((code) => ({ code, message: reasonMessages[code] || code }));

const makeFourthArbitratorController = ({ Application, Evaluation }) => {
  /** GET /:id/fourth-arbitrator — حالة الأهلية والتفعيل */
  const status = async (req, res, next) => {
    try {
      if (!isValidId(req.params.id)) return fail(res, 400, "INVALID_ID");
      const application = await Application.findById(req.params.id).lean();
      if (!application) return fail(res, 404, "APPLICATION_NOT_FOUND");

      const result = await evaluateFourthArbitrator(application, { Evaluation });
      return res.status(200).json({
        success: true,
        data: {
          applicationId: application._id,
          eligible: result.eligible,
          allowed: result.allowed,
          reasons: reasonsWithMessages(result.reasons),
          primaryJudgeIds: result.primaryJudgeIds,
          finishedJudgeIds: result.finishedJudgeIds,
          fourthArbitrator: application.fourthArbitrator || null,
        },
      });
    } catch (err) {
      return next(err);
    }
  };

  /** POST /:id/fourth-arbitrator — تعيين المحكم الرابع وتفعيله */
  const activate = async (req, res, next) => {
    try {
      const { id } = req.params;
      const { judgeId, reason } = req.body || {};
      if (!isValidId(id) || !isValidId(judgeId)) return fail(res, 400, "INVALID_ID");

      const application = await Application.findById(id);
      if (!application) return fail(res, 404, "APPLICATION_NOT_FOUND");

      const actorId = req.user?._id || req.user?.id;
      const result = await evaluateFourthArbitrator(application.toObject(), { Evaluation });

      if (result.fourthStatus === FOURTH_ARBITRATOR_STATUS.ACTIVE) {
        return fail(res, 409, "FOURTH_ARBITRATOR_ALREADY_ACTIVE");
      }
      if (!result.eligible || !result.allowed) {
        return fail(res, 409, "FOURTH_ARBITRATOR_NOT_ELIGIBLE", {
          reasons: reasonsWithMessages(result.reasons),
          primaryJudgeIds: result.primaryJudgeIds,
          finishedJudgeIds: result.finishedJudgeIds,
        });
      }
      if (result.primaryJudgeIds.includes(String(judgeId))) {
        return fail(res, 409, "FOURTH_ARBITRATOR_JUDGE_CONFLICT");
      }
      if (isFourthJudge(application.toObject(), judgeId)) {
        return fail(res, 409, "FOURTH_ARBITRATOR_ALREADY_ACTIVE");
      }

      const judge = await User.findOne({ _id: judgeId, role: "judge", isActive: true })
        .select("_id")
        .lean();
      if (!judge) return fail(res, 400, "FOURTH_ARBITRATOR_INVALID_JUDGE");

      if (String(application.applicantId) === String(judgeId)) {
        return fail(res, 400, "FOURTH_ARBITRATOR_INVALID_JUDGE");
      }

      const updated = await activateFourthArbitrator(Application, {
        applicationId: application._id,
        judgeId,
        actorId,
        reason: reason || null,
      });
      if (!updated) {
        // تفعيل متزامن أو تغيّرت الشروط بين الفحص والكتابة
        return fail(res, 409, "FOURTH_ARBITRATOR_NOT_ELIGIBLE", {
          reasons: reasonsWithMessages(["FOURTH_ALREADY_ACTIVE"]),
        });
      }

      return res.status(200).json({
        success: true,
        data: {
          applicationId: updated._id,
          eligible: true,
          allowed: false,
          fourthJudgeId: judgeId,
          fourthArbitrator: updated.fourthArbitrator,
        },
      });
    } catch (err) {
      return next(err);
    }
  };

  return { status, activate };
};

module.exports = { makeFourthArbitratorController, reasonMessages };
