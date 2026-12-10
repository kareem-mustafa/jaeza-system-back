// أدوات مشترك: AWARD_STATUS، AWARD_STATUS_VALUES، AWARD_STATUS_LABELS، AWARD_OPEN_STATUS، AWARD_GRIEVANCE_STATUS، SCIENTIFIC_PUBLISHING_TITLE، isAwardOpen، isInGrievancePeriod.
const AWARD_STATUS = {
  DRAFT: "draft",
  OPEN: "open",
  CLOSED: "closed",
  GRIEVANCE: "grievance",
  FINISHED: "finished",
};

const AWARD_STATUS_VALUES = Object.values(AWARD_STATUS);

 
const AWARD_STATUS_LABELS = {
  [AWARD_STATUS.DRAFT]: "مسودة",
  [AWARD_STATUS.OPEN]: "مفتوحة",
  [AWARD_STATUS.CLOSED]: "مغلقة",
  [AWARD_STATUS.GRIEVANCE]: "قيد تظلم",
  [AWARD_STATUS.FINISHED]: "مُنجزة",
};

 
const AWARD_OPEN_STATUS = AWARD_STATUS.OPEN;

 
const AWARD_GRIEVANCE_STATUS = AWARD_STATUS.GRIEVANCE;

 
const SCIENTIFIC_PUBLISHING_TITLE = "جائزة مساهمة تكليف النشر العلمى";

 
const isAwardOpen = (award) => award?.status === AWARD_OPEN_STATUS;

 
const isInGrievancePeriod = (award) =>
  award?.status === AWARD_GRIEVANCE_STATUS;

 
const makeAwardNotOpenGate = (Application) => async (req, res, next) => {
  try {
    const application = await Application.findById(req.params.id)
      .select("awardId")
      .lean();
    if (!application?.awardId) return next();

    const Award = require("../models/global/Award");
    const award = await Award.findById(application.awardId).select("status").lean();
    if (award?.status !== AWARD_OPEN_STATUS) return next();

    const { GLOBAL_ERRORS } = require("../config/formRules");
    return res.status(409).json({
      success: false,
      code: "AWARD_STILL_OPEN",
      ...GLOBAL_ERRORS.AWARD_STILL_OPEN,
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  AWARD_STATUS,
  AWARD_STATUS_VALUES,
  AWARD_STATUS_LABELS,
  AWARD_OPEN_STATUS,
  AWARD_GRIEVANCE_STATUS,
  SCIENTIFIC_PUBLISHING_TITLE,
  isAwardOpen,
  isInGrievancePeriod,
  makeAwardNotOpenGate,
};