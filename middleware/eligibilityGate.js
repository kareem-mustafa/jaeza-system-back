/**
 * حارس قيد التقديم (خمس سنوات) — مستقل عن نوع الجائزة.
 *
 * يُثبَّت على مسارات إنشاء/تعديل الطلب في الجوائز الست. يعمل على مستوى
 * الخادم فقط، ولا يعتمد على أي إخفاء في الواجهة الأمامية.
 *
 * - الفحص دائمًا على **صاحب الطلب** (applicantId) لا على المنفّذ، فلو أنشأ
 *   أدمن/محكّم طلبًا بالنيابة عن متقدم يُفحص المتقدم.
 * - أي طلب جديد (مسودة أو نهائي) من مستخدم محجوب يُرفض.
 * - التحويل من مسودة إلى إرسال نهائي يُحجز له حجز ذرّي قبل تنفيذ الكنترولر.
 * - إن فشل الطلب بعد الحجز (4xx/5xx) يُلغى الحجز تلقائيًا.
 */

const { SUBMISSION_STATUS, DRAFT_STATUS } = require("../config/eligibility");
const {
  checkApplicantEligibility,
  bookEligibilitySlot,
  releaseEligibilitySlot,
} = require("../services/eligibilityService");

const PRIVILEGED_ROLES = ["admin", "supervisor"];
const APPLICANT_ROLES = ["applicant", "judge"];

const blockedMessage = (nextEligibleYear, lastParticipationYear) =>
  `نعتذر منكم، لا يمكن تقديم طلب جديد قبل عام ${nextEligibleYear}؛ إذ سبق تقديم طلب في عام ${lastParticipationYear}، وتُطبَّق فترة انتظار مدتها خمس سنوات على جوائز الجامعة الثلاث.`;

const sendBlocked = (res, eligibility) => {
  const message = blockedMessage(
    eligibility.nextEligibleYear,
    eligibility.lastParticipationYear,
  );
  return res.status(403).json({
    success: false,
    code: "APPLICANT_PARTICIPATION_RESTRICTED",
    message,
    hint: "يمكنكم متابعة طلبكم السابق من صفحة «طلباتي»، والتواصل مع إدارة الجوائز عند الحاجة إلى استيضاح.",
    nextEligibleYear: eligibility.nextEligibleYear,
    lastParticipationYear: eligibility.lastParticipationYear,
    blockedUntil: eligibility.blockedUntil,
    errors: [
      {
        code: "APPLICANT_PARTICIPATION_RESTRICTED",
        field: "",
        message,
        hint: "يُرجى المحاولة في العام المسموح به.",
      },
    ],
  });
};

/** هل هذه العملية إرسال نهائي؟ (إنشاء بحالة نهائية أو مسودة → نهائي) */
const submissionIntent = (req) => {
  const target = req.body?.status;
  if (req.method === "POST") {
    return { canCreate: true, submitting: target === SUBMISSION_STATUS };
  }
  if (req.method === "PUT" || req.method === "PATCH") {
    const existing = req._existingApplication;
    if (!existing) return { canCreate: false, submitting: false };
    return {
      canCreate: false,
      submitting: existing.status === DRAFT_STATUS && target === SUBMISSION_STATUS,
    };
  }
  return { canCreate: false, submitting: false };
};

const makeEligibilityGate = (deps = {}) => {
  const checkEligibility = deps.checkEligibility || checkApplicantEligibility;
  const bookSlot = deps.bookSlot || bookEligibilitySlot;
  const releaseSlot = deps.releaseSlot || releaseEligibilitySlot;

  return async (req, res, next) => {
    try {
      const actorId = String(req.user?._id || req.user?.id || "");
      if (!actorId) return next();

      const intent = submissionIntent(req);
      if (!intent.canCreate && !intent.submitting) return next();

      // صاحب الطلب هو من يُفحص، وليس المنفّذ
      const ownerId = req._existingApplication?.applicantId
        ? String(req._existingApplication.applicantId)
        : actorId;

      // الإدارة/المحكّم على طلبها هي لا تخضع لقيد المتقدمين
      if (!APPLICANT_ROLES.includes(req.user?.role) && ownerId === actorId) return next();

      const eligibility = await checkEligibility(ownerId);
      if (!eligibility.eligible) {
        req.log?.warn?.("eligibility.restricted", {
          ownerId,
          actorId,
          lastParticipationYear: eligibility.lastParticipationYear,
          nextEligibleYear: eligibility.nextEligibleYear,
        });
        return sendBlocked(res, eligibility);
      }

      // المسودة لا تستهلك سنة، فلا حجز. الإرسال النهائي فقط يحجز.
      if (!intent.submitting) return next();

      let booking = await bookSlot(ownerId);
      if (!booking.booked) {
        // فحص ثانٍ: ربما كان حجزًا عالقًا انتهت صلاحيته فحُرِّر الآن
        const fresh = await checkEligibility(ownerId);
        if (!fresh.eligible) return sendBlocked(res, fresh);
        booking = await bookSlot(ownerId);
        if (!booking.booked) {
          req.log?.warn?.("eligibility.booking-lost", { ownerId, actorId });
          return sendBlocked(res, await checkEligibility(ownerId));
        }
      }

      // لو فشل الطلب بعد الحجز نرجّع سجل الأهلية لحالته السابقة
      let released = false;
      const release = async () => {
        if (released || res.statusCode < 400) return;
        released = true;
        try {
          await releaseSlot(ownerId);
        } catch (err) {
          req.log?.error?.("eligibility.release", { ownerId, message: err?.message });
        }
      };
      res.on("finish", release);
      res.on("close", release);

      next();
    } catch (err) {
      next(err);
    }
  };
};

module.exports = {
  makeEligibilityGate,
  submissionIntent,
  PRIVILEGED_ROLES,
  APPLICANT_ROLES,
};
