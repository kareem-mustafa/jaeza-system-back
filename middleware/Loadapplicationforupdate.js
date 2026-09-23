const mongoose = require("mongoose");
const Application = require("../models/scientificPublishing/Application");
const { resolveAwardTypeFromAwardId } = require("../utils/multer");

// الأدوار اللي تقدر تعدّل أي طلب في أي حالة
const PRIVILEGED_ROLES = ["admin", "supervisor"];

const EDITABLE_STATUSES = ["draft", "pending"];

const isPrivileged = (user) => PRIVILEGED_ROLES.includes(user?.role);

const isAssignedReviewer = (application, userId) =>
  (application.judgmentIds ?? []).some((id) => id && id.equals(userId));

const loadApplicationForUpdate = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res
        .status(400)
        .json({ success: false, message: "صيغة الـ ID غير صحيحة" });
    }

    const application = await Application.findById(req.params.id).lean(false);

    if (!application) {
      return res.status(404).json({
        success: false,
        message: "الطلب غير موجود",
      });
    }

    const requesterId = req.user._id;
    const privileged = isPrivileged(req.user);
    const assignedReviewer = isAssignedReviewer(application, requesterId);
    const isOwner = application.applicantId.equals(requesterId);

    // Admin / Super Supervisor / المحكّم المعيّن: يتخطّوا فحص الملكية وفحص الحالة
    const canBypass = privileged || assignedReviewer;

    if (!canBypass) {
      if (!isOwner) {
        return res.status(403).json({
          success: false,
          message: "غير مسموح لك بتعديل هذا الطلب",
        });
      }

      if (!EDITABLE_STATUSES.includes(application.status)) {
        return res.status(403).json({
          success: false,
          message: "لا يمكن تعديل الطلب بعد بدء التحكيم عليه",
        });
      }
    }

    req._existingApplication = application;
    req._isOwner = isOwner;
    req._canBypassEditRestrictions = canBypass;
    req._resolvedAwardType = await resolveAwardTypeFromAwardId(application.awardId);

    next();
  } catch (err) {
    next(err);
  }
};

module.exports = loadApplicationForUpdate;