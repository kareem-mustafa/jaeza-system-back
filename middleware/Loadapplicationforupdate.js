const mongoose = require("mongoose");
const Application = require("../models/scientificPublishing/Application");
const { resolveAwardTypeFromAwardId } = require("../utils/multer");

const PRIVILEGED_ROLES = ["admin", "supervisor"];

const EDITABLE_STATUSES = ["draft", "pending"];

const HIDE_UNOWNED_APPLICATIONS = true;

const EDITOR_ROLES = {
  PRIVILEGED: "privileged",
  REVIEWER: "reviewer",
  OWNER: "owner",
};

const MESSAGES = {
  unauthenticated: "غير مصرح لك، سجّل الدخول أولاً",
  invalidId: "صيغة الـ ID غير صحيحة",
  notFound: "الطلب غير موجود",
  forbidden: "غير مسموح لك بتعديل هذا الطلب",
  locked: "لا يمكن تعديل الطلب بعد بدء التحكيم عليه",
};

const fail = (res, status, message) =>
  res.status(status).json({ success: false, message });

const sameId = (a, b) => a != null && b != null && String(a) === String(b);

const isPrivileged = (user) => PRIVILEGED_ROLES.includes(user?.role);

const isAssignedReviewer = (application, userId) =>
  (application.judgmentIds ?? []).some((id) => sameId(id, userId));

const resolveEditorRole = ({ privileged, isOwner }) => {
  if (privileged) return EDITOR_ROLES.PRIVILEGED;
  return isOwner ? EDITOR_ROLES.OWNER : EDITOR_ROLES.REVIEWER;
};

const loadApplicationForUpdate = async (req, res, next) => {
  try {
    const requesterId = req.user?._id ?? req.user?.id;
    if (!requesterId) return fail(res, 401, MESSAGES.unauthenticated);

    if (!mongoose.isValidObjectId(req.params.id)) {
      return fail(res, 400, MESSAGES.invalidId);
    }

    const application = await Application.findById(req.params.id);
    if (!application) return fail(res, 404, MESSAGES.notFound);

    const privileged = isPrivileged(req.user);
    const isOwner = sameId(application.applicantId, requesterId);
    const assignedReviewer = isAssignedReviewer(application, requesterId);

    const canBypass = privileged || (assignedReviewer && !isOwner);

    if (!canBypass) {
      if (!isOwner) {
        return HIDE_UNOWNED_APPLICATIONS
          ? fail(res, 404, MESSAGES.notFound)
          : fail(res, 403, MESSAGES.forbidden);
      }

      if (!EDITABLE_STATUSES.includes(application.status)) {
        return fail(res, 403, MESSAGES.locked);
      }
    }

    req._existingApplication = application;
    req._isOwner = isOwner;
    req._canBypassEditRestrictions = canBypass;
    req._editorRole = resolveEditorRole({ privileged, isOwner });

    req._updateFilter = canBypass
      ? { _id: application._id }
      : {
          _id: application._id,
          applicantId: requesterId,
          status: { $in: EDITABLE_STATUSES },
        };

    if (req.is("multipart/form-data")) {
      req._resolvedAwardType = await resolveAwardTypeFromAwardId(
        application.awardId,
      );
    }

    next();
  } catch (err) {
    next(err);
  }
};

module.exports = loadApplicationForUpdate;
