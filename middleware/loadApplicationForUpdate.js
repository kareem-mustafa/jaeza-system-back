const mongoose = require("mongoose");
const ScientificPublishingApplication = require("../models/scientificPublishing/Application");
const { resolveAwardUploadMeta } = require("../utils/multer");
const { EDITABLE_STATUSES } = require("../utils/applicationStatus");

/* ================================================================== */
/* الثوابت والرسائل                                                     */
/* ================================================================== */

/* الأدوار الإدارية */
const PRIVILEGED_ROLES = ["admin", "supervisor"];

/* لو true: غير المالك يشوف 404 بدل 403 (عشان منكشفش إن الطلب موجود) */
const HIDE_UNOWNED_APPLICATIONS = true;

/* دور الشخص اللي بيعدّل الطلب */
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
  locked: "لا يمكن تعديل الطلب إلا في حالات: مسودة، معلّق، أو قيد تظلم",
};

/* ================================================================== */
/* دوال مساعدة                                                          */
/* ================================================================== */

/* رد فشل بنفس شكل الـ controller: { success: false, message } */
const fail = (res, statusCode, message) =>
  res.status(statusCode).json({ success: false, message });

/* مقارنة id بأمان (بتتعامل مع ObjectId ونص) */
const sameId = (a, b) => a != null && b != null && String(a) === String(b);

/* هل المستخدم دوره إداري؟ */
const isPrivileged = (user) => PRIVILEGED_ROLES.includes(user?.role);

/* هل المستخدم محكّم معيّن على الطلب؟ */
const isAssignedReviewer = (application, userId) =>
  (application.judgmentIds ?? []).some((id) => sameId(id, userId));

/* تحديد دور المعدّل: إداري، أو مالك، أو محكّم معيّن */
const resolveEditorRole = ({ privileged, isOwner }) => {
  if (privileged) return EDITOR_ROLES.PRIVILEGED;
  return isOwner ? EDITOR_ROLES.OWNER : EDITOR_ROLES.REVIEWER;
};

/* ================================================================== */
/* الـ Middleware                                                       */
/* ================================================================== */

/*
 * factory بيبني الـmiddleware لموديل طلب معيّن (النشر العلمي / القطاع العام).
 * كده نفس المنطق بيتشارك من غير تكرار، وكل قطاع بيستدعيه بموديله.
 */
const makeLoadApplicationForUpdate = (Application) => async (req, res, next) => {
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

    // نوع الجائزة والقطاع بيتحددوا هنا عشان multer يعرف يخزّن الملفات في المكان الصح
    if (req.is("multipart/form-data")) {
      const meta = await resolveAwardUploadMeta(application.awardId);
      req._resolvedAwardType = meta?.awardType ?? null;
      req._resolvedSector = meta?.sector ?? null;
    }

    next();
  } catch (err) {
    next(err);
  }
};

/* الافتراضي: نفس السلوك القديم بالظبط (النشر العلمي) */
module.exports = makeLoadApplicationForUpdate(ScientificPublishingApplication);
module.exports.makeLoadApplicationForUpdate = makeLoadApplicationForUpdate;