/**
 * حارس تقييم المحكم الرابع: لا يُقبل منه تقييم قبل تفعيله،
 * ولا يُقبل تقييمه إن لم يكن معيّنًا على الطلب أصلًا (يتولّاه الكنترولر).
 */

const { GLOBAL_ERRORS } = require("../config/formRules");
const { FOURTH_ARBITRATOR_STATUS } = require("../config/arbitration");
const { isFourthJudge } = require("../services/fourthArbitratorService");

const makeFourthArbitratorEvaluationGate = (Application) => async (req, res, next) => {
  try {
    const application = await Application.findById(req.params.id)
      .select("applicantId judgmentIds fourthArbitrator")
      .lean();
    if (!application) return next();

    const userId = String(req.user?._id || req.user?.id);
    if (
      isFourthJudge(application, userId) &&
      application.fourthArbitrator?.status !== FOURTH_ARBITRATOR_STATUS.ACTIVE
    ) {
      return res.status(403).json({
        success: false,
        code: "FOURTH_ARBITRATOR_NOT_ACTIVE",
        ...GLOBAL_ERRORS.FOURTH_ARBITRATOR_NOT_ACTIVE,
      });
    }
    return next();
  } catch (err) {
    return next(err);
  }
};

module.exports = { makeFourthArbitratorEvaluationGate };
