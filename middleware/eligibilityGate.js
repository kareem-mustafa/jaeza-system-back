const mongoose = require("mongoose");
const { SUBMISSION_STATUS, DRAFT_STATUS } = require("../config/eligibility");
const {
  checkApplicantEligibility,
  bookEligibilitySlot,
  releaseEligibilitySlot,
  findSubAwardApplication,
} = require("../services/eligibilityService");

const PRIVILEGED_ROLES = ["admin", "supervisor"];
const APPLICANT_ROLES = ["applicant", "judge"];

const blockedMessage = (nextEligibleYear, lastParticipationYear, subAward = {}) => {
  const prizeTitle = subAward?.prizeTitle || subAward?.prize || null;
  const sectorTitle = subAward?.sectorTitle || subAward?.sector || null;
  const scopeText =
    prizeTitle && sectorTitle ? ` (${prizeTitle} - ${sectorTitle})` : "";
  return `نعتذر منكم، لا يمكن تقديم طلب جديد على هذه الجائزة الفرعية${scopeText} قبل عام ${nextEligibleYear}؛ إذ سبق تقديم طلب على الجائزة الفرعية نفسها في عام ${lastParticipationYear}، وتُطبَّق فترة انتظار مدتها خمس سنوات على هذه الجائزة الفرعية فقط دون غيرها من الجوائز الفرعية.`;
};

const BLOCKED_HINT =
  "يمكنكم متابعة طلبكم السابق من صفحة «طلباتي»، والتواصل مع إدارة الجوائز عند الحاجة إلى استيضاح.";
const DUPLICATE_MESSAGE =
  "نعتذر منكم، سبق تقديم طلب على هذه النسخة من الجائزة الفرعية، ولا يُسمح بأكثر من طلب واحد على النسخة نفسها.";
const DUPLICATE_HINT =
  "يمكنكم متابعة الطلب السابق من صفحة «طلباتي»، أو التقديم على جائزة فرعية أخرى، أو على هذه الجائزة الفرعية في نسخة لاحقة بعد انقضاء خمس سنوات من آخر مشاركة فيها.";

// نفس نص الـ403 الذي يرجع وقت الإرسال — يُعاد استعماله حرفيًا في
// الـendpoint القرائي حتى يرى المستخدم قبل التقديم الرسالة نفسها.
const blockedPayload = (eligibility) => ({
  code: "APPLICANT_PARTICIPATION_RESTRICTED",
  message: blockedMessage(
    eligibility.nextEligibleYear,
    eligibility.lastParticipationYear,
    eligibility,
  ),
  hint: BLOCKED_HINT,
  reason: eligibility.reason ?? eligibility.lockReason ?? "LOCK_ACTIVE",
  eligibilityId: eligibility.eligibilityId ?? eligibility.exceptionLockId ?? null,
  origin: eligibility.origin ?? null,
  nextEligibleYear: eligibility.nextEligibleYear ?? null,
  lastParticipationYear: eligibility.lastParticipationYear ?? null,
  lastParticipationId: eligibility.lastParticipationId ?? null,
  lastParticipation: eligibility.lastParticipation ?? null,
  participations: eligibility.participations ?? [],
  blockedUntil: eligibility.blockedUntil ?? null,
  prizeId: eligibility.prizeId ?? null,
  sectorId: eligibility.sectorId ?? null,
  prizeTitle: eligibility.prizeTitle ?? eligibility.prize ?? null,
  sectorTitle: eligibility.sectorTitle ?? eligibility.sector ?? null,
});

const duplicatePayload = (eligibility = null) => ({
  code: "SUB_AWARD_ALREADY_APPLIED",
  message: DUPLICATE_MESSAGE,
  hint: DUPLICATE_HINT,
  ...(eligibility
    ? {
        nextEligibleYear: eligibility.nextEligibleYear ?? null,
        lastParticipationYear: eligibility.lastParticipationYear ?? null,
        lastParticipationId: eligibility.lastParticipationId ?? null,
        lastParticipation: eligibility.lastParticipation ?? null,
        participations: eligibility.participations ?? [],
        blockedUntil: eligibility.blockedUntil ?? null,
        prizeId: eligibility.prizeId ?? null,
        sectorId: eligibility.sectorId ?? null,
        prizeTitle: eligibility.prizeTitle ?? eligibility.prize ?? null,
        sectorTitle: eligibility.sectorTitle ?? eligibility.sector ?? null,
      }
    : {}),
});

const sendBlocked = (res, eligibility) => {
  const payload = blockedPayload(eligibility);
  return res.status(403).json({
    success: false,
    ...payload,
    errors: [
      {
        code: "APPLICANT_PARTICIPATION_RESTRICTED",
        field: "",
        message: payload.message,
        hint: "يُرجى المحاولة في العام المسموح به.",
      },
    ],
  });
};

const sendDuplicateSubAward = (res, eligibility = null) =>
  res.status(403).json({
    success: false,
    ...duplicatePayload(eligibility),
    errors: [
      {
        code: "SUB_AWARD_ALREADY_APPLIED",
        field: "awardId",
        message: "سبق التقديم على هذه النسخة من الجائزة الفرعية.",
        hint: "لا يُسمح بأكثر من طلب واحد على النسخة نفسها.",
      },
    ],
  });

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
  const findSubAward = deps.findSubAward || findSubAwardApplication;

  return async (req, res, next) => {
    try {
      const actorId = String(req.user?._id || req.user?.id || "");
      if (!actorId) return next();

      const intent = submissionIntent(req);
      if (!intent.canCreate && !intent.submitting) return next();

      const ownerId = req._existingApplication?.applicantId
        ? String(req._existingApplication.applicantId)
        : actorId;

      if (!APPLICANT_ROLES.includes(req.user?.role) && ownerId === actorId) return next();

      const awardId = req._existingApplication?.awardId || req.body?.awardId;
      // الأهلية لكل جائزة فرعية (prize + sector) من awardId؛ التكرار للنسخة نفسها أولًا.
      // الفحصان مستقلان (نفس المدخلات) — بالتوازي؛ أولوية الرد (تكرار قبل منع) محفوظة تحتًا
      const [eligibility, duplicate] = await Promise.all([
        checkEligibility(ownerId, { awardId }),
        findSubAward(ownerId, {
          awardId,
          excludeApplicationId: req._existingApplication?._id || null,
        }),
      ]);
      if (duplicate) return sendDuplicateSubAward(res, eligibility);

      if (!eligibility.eligible) {
        req.log?.warn?.("eligibility.restricted", {
          ownerId,
          actorId,
          awardId,
          prizeId: eligibility.prizeId ?? null,
          sectorId: eligibility.sectorId ?? null,
          lastParticipationYear: eligibility.lastParticipationYear,
          nextEligibleYear: eligibility.nextEligibleYear,
        });
        return sendBlocked(res, eligibility);
      }

      if (!intent.submitting) return next();

      let booking = await bookSlot(ownerId, { awardId });
      if (!booking.booked) {

        const fresh = await checkEligibility(ownerId, { awardId });
        if (!fresh.eligible) return sendBlocked(res, fresh);
        booking = await bookSlot(ownerId, { awardId });
        if (!booking.booked) {
          req.log?.warn?.("eligibility.booking-lost", { ownerId, actorId, awardId });
          return sendBlocked(res, await checkEligibility(ownerId, { awardId }));
        }
      }

      let released = false;
      const release = async () => {
        if (released || res.statusCode < 400) return;
        released = true;
        try {
          await releaseSlot(ownerId, { awardId });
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

// قراءة الأهلية قبل التقديم: نفس الفحوص ونفس النصوص التي يستخدمها الـgate
// وقت الإرسال (تكرار النسخة نفسها أولًا، ثم قيد الخمس سنوات للجائزة الفرعية نفسها)،
// لكن بـ200 دائمًا حتى تعرض الواجهة السبب على الكارت دون طلب فاشل.
// `awardId` اختياري: بدونه لا نطاق فرعي ولا قيد.
const makeEligibilityHandler = (deps = {}) => {
  const checkEligibility = deps.checkEligibility || checkApplicantEligibility;
  const findSubAward = deps.findSubAward || findSubAwardApplication;

  return async (req, res, next) => {
    try {
      const userId = String(req.user?._id || req.user?.id || "");
      const awardId = req.query?.awardId ? String(req.query.awardId) : null;
      const validAwardId =
        awardId && mongoose.isValidObjectId(awardId) ? awardId : null;

      // الفحصان مستقلان — يُبدآن معًا ويُنتظران معًا تحت (نفس أولوية الرد)
      const eligibilityPromise = checkEligibility(userId, { awardId: validAwardId });
      const duplicatePromise = validAwardId
        ? findSubAward(userId, { awardId: validAwardId })
        : Promise.resolve(null);
      const eligibility = await eligibilityPromise;
      const years = {
        reason: eligibility.reason ?? eligibility.lockReason ?? "NO_LOCK",
        eligibilityId: eligibility.eligibilityId ?? eligibility.exceptionLockId ?? null,
        origin: eligibility.origin ?? null,
        nextEligibleYear: eligibility.nextEligibleYear ?? null,
        lastParticipationYear: eligibility.lastParticipationYear ?? null,
        lastParticipationId: eligibility.lastParticipationId ?? null,
        lastParticipation: eligibility.lastParticipation ?? null,
        participations: eligibility.participations ?? [],
        blockedUntil: eligibility.blockedUntil ?? null,
        prizeId: eligibility.prizeId ?? null,
        sectorId: eligibility.sectorId ?? null,
        prizeTitle: eligibility.prizeTitle ?? eligibility.prize ?? null,
        sectorTitle: eligibility.sectorTitle ?? eligibility.sector ?? null,
      };

      const duplicate = await duplicatePromise;
      if (duplicate) {
        return res.status(200).json({
          success: true,
          canApply: false,
          ...duplicatePayload(eligibility),
          ...years,
        });
      }

      if (!eligibility.eligible) {
        return res.status(200).json({
          success: true,
          canApply: false,
          ...blockedPayload(eligibility),
        });
      }

      return res.status(200).json({
        success: true,
        canApply: true,
        code: "OK",
        message: "يمكنكم التقديم على هذه الجائزة الفرعية.",
        hint: "",
        ...years,
      });
    } catch (err) {
      return next(err);
    }
  };
};

module.exports = {
  makeEligibilityGate,
  makeEligibilityHandler,
  blockedMessage,
  blockedPayload,
  duplicatePayload,
  submissionIntent,
  PRIVILEGED_ROLES,
  APPLICANT_ROLES,
};
