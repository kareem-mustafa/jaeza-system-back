const mongoose = require("mongoose");
const ScientificPublishingApplication = require("../models/scientificPublishing/Application");
const Award = require("../models/global/Award");
const { resolveAwardUploadMeta } = require("../utils/multer");
const { canApplicantEdit } = require("../utils/applicationStatus");

// الأدوار الإدارية
const PRIVILEGED_ROLES = ["admin", "supervisor"];

// لو true: غير المالك يشوف 404 بدل 403 (عشان منكشفش إن الطلب موجود)
const HIDE_UNOWNED_APPLICATIONS = true;

// دور الشخص اللي بيعدّل الطلب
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
  locked:
    "لا يمكن تعديل الطلب حالياً — التعديل متاح للمسودة/المعلّق أثناء فتح الجائزة، وللطلب قيد التعديل بعد التظلم أثناء فترة تظلم الجائزة",
};

// رد فشل بنفس شكل الـ controller: { success: false, message, code? }
const fail = (res, statusCode, message, code) =>
  res.status(statusCode).json({ success: false, message, code });

const failUnowned = (res) =>
  HIDE_UNOWNED_APPLICATIONS ? fail(res, 404, MESSAGES.notFound) : fail(res, 403, MESSAGES.forbidden);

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
    if (!requesterId) return fail(res, 401, MESSAGES.unauthenticated);
    if (!mongoose.isValidObjectId(req.params.id)) return fail(res, 400, MESSAGES.invalidId);

    const application = await Application.findById(req.params.id);
    if (!application) return fail(res, 404, MESSAGES.notFound);

    const privileged = isPrivileged(req.user);
    const isOwner = sameId(application.applicantId, requesterId);
    const canBypass = privileged || (isAssignedReviewer(application, requesterId) && !isOwner);

    // غير المالك من غير صلاحية بيترفض قبل أي query تاني
    if (!canBypass && !isOwner) return failUnowned(res);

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
      return fail(res, 403, MESSAGES.locked, "APPLICATION_LOCKED");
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