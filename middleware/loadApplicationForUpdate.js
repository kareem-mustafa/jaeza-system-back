const mongoose = require("mongoose");
const ScientificPublishingApplication = require("../models/scientificPublishing/Application");
const Award = require("../models/global/Award");
const { resolveAwardUploadMeta } = require("../utils/multer");
const { canApplicantEdit } = require("../utils/applicationStatus");
const { GLOBAL_ERRORS } = require("../config/formRules");

// الأدوار الإدارية
const PRIVILEGED_ROLES = ["admin", "supervisor"];

// دور الشخص اللي بيعدّل الطلب
const EDITOR_ROLES = {
  PRIVILEGED: "privileged",
  REVIEWER: "reviewer",
  OWNER: "owner",
};

// مقارنة id بأمان (بتتعامل مع ObjectId ونص)
const sameId = (a, b) => a != null && b != null && String(a) === String(b);

const isPrivileged = (user) => PRIVILEGED_ROLES.includes(user?.role);

const isAssignedReviewer = (application, userId) =>
  (application.judgmentIds ?? []).some((id) => sameId(id, userId));

const resolveEditorRole = ({ privileged, isOwner }) => {
  if (privileged) return EDITOR_ROLES.PRIVILEGED;
  return isOwner ? EDITOR_ROLES.OWNER : EDITOR_ROLES.REVIEWER;
};

/*
 * factory بيبني الـ middleware لموديل طلب معيّن (النشر العلمي / القطاع العام)،
 * فنفس المنطق بيتشارك من غير تكرار وكل قطاع بيستدعيه بموديله.
 */
const makeLoadApplicationForUpdate = (Application) => async (req, res, next) => {
  try {
    const requesterId = req.user?._id ?? req.user?.id;
    if (!requesterId) {
      return res
        .status(401)
        .json({ success: false, code: "UNAUTHENTICATED", ...GLOBAL_ERRORS.UNAUTHENTICATED });
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res
        .status(400)
        .json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }

    const application = await Application.findById(req.params.id);
    if (!application) {
      return res
        .status(404)
        .json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
    }

    const privileged = isPrivileged(req.user);
    const isOwner = sameId(application.applicantId, requesterId);
    const canBypass = privileged || (isAssignedReviewer(application, requesterId) && !isOwner);

    // غير المالك من غير صلاحية بيترفض قبل أي query تاني (404 عشان منكشفش وجود الطلب)
    if (!canBypass && !isOwner) {
      return res
        .status(404)
        .json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
    }

    // المالك بس هو اللي حالة الجائزة بتحدد لو يقدر يعدّل (open للمسودة/المعلّق، grievance للتعديل بعد التظلم)
    const needsAwardStatus = !canBypass;
    // multer محتاج نوع الجائزة والقطاع عشان يخزّن الملفات في المكان الصح
    const needsUploadMeta = req.is("multipart/form-data");

    // الاستعلامين مستقلين، فبنشغّلهم بالتوازي
    const [award, uploadMeta] = await Promise.all([
      needsAwardStatus ? Award.findById(application.awardId).select("status").lean() : null,
      needsUploadMeta ? resolveAwardUploadMeta(application.awardId) : null,
    ]);

    if (needsAwardStatus && !canApplicantEdit(application.status, award?.status)) {
      return res
        .status(403)
        .json({ success: false, code: "APPLICATION_LOCKED", ...GLOBAL_ERRORS.APPLICATION_LOCKED });
    }

    req._existingApplication = application;
    req._isOwner = isOwner;
    req._canBypassEditRestrictions = canBypass;
    req._editorRole = resolveEditorRole({ privileged, isOwner });

    if (needsUploadMeta) {
      req._resolvedAwardType = uploadMeta?.awardType ?? null;
      req._resolvedSector = uploadMeta?.sector ?? null;
    }

    next();
  } catch (err) {
    next(err);
  }
};

// الافتراضي: النشر العلمي (نفس السلوك القديم)
module.exports = makeLoadApplicationForUpdate(ScientificPublishingApplication);
module.exports.makeLoadApplicationForUpdate = makeLoadApplicationForUpdate;
