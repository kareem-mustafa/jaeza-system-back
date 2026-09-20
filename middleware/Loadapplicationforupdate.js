const Application = require("../models/scientificPublishing/Application");
const { resolveAwardTypeFromAwardId } = require("../utils/multer");

const loadApplicationForUpdate = async (req, res, next) => {
  try {
    const application = await Application.findById(req.params.id).lean(false);

    if (!application) {
      return res.status(404).json({
        success: false,
        message: "الطلب غير موجود",
      });
    }

    const requesterId = req.user._id;
    if (!application.applicantId.equals(requesterId)) {
      return res.status(403).json({
        success: false,
        message: "غير مسموح لك بتعديل هذا الطلب",
      });
    }

    if (!["draft", "pending"].includes(application.status)) {
      return res.status(403).json({
        success: false,
        message: "لا يمكن تعديل الطلب بعد بدء التحكيم عليه",
      });
    }

    req._existingApplication = application;
    req._resolvedAwardType = await resolveAwardTypeFromAwardId(application.awardId);

    next();
  } catch (err) {
    next(err);
  }
};

module.exports = loadApplicationForUpdate;