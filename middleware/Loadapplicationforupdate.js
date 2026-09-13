const Application = require("../models/scientificPublishing/Application");
const { resolveAwardTypeFromAwardId } = require("../utils/multer");

// لازم يشتغل قبل upload.any() فى راوت التعديل عشان نحدد نوع الجائزة
// من الطلب المحفوظ مسبقًا (مش من body.awardId)، ونرفض أى محاولة تعديل
// غير مصرح بيها قبل ما multer يكتب أى ملفات على الدسك أصلاً.
const loadApplicationForUpdate = async (req, res, next) => {
  try {
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ success: false, message: "الطلب غير موجود" });
    }

    const requesterId = String(req.user._id || req.user.id);
    if (String(application.applicantId) !== requesterId) {
      return res.status(403).json({ success: false, message: "غير مسموح لك بتعديل هذا الطلب" });
    }

    if (!["draft", "pending"].includes(application.status)) {
      return res.status(403).json({ success: false, message: "لا يمكن تعديل الطلب بعد بدء التحكيم عليه" });
    }

    req._existingApplication = application;
    req._resolvedAwardType = await resolveAwardTypeFromAwardId(application.awardId);
    next();
  } catch (err) {
    next(err);
  }
};

module.exports = loadApplicationForUpdate;