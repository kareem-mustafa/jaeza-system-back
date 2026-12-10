// وسيط Express لـمشترك: makeEligibilityGate، submissionIntent، PRIVILEGED_ROLES، APPLICANT_ROLES.
const { SUBMISSION_STATUS, DRAFT_STATUS } = require("../config/eligibility");
const {
  checkApplicantEligibility,
  bookEligibilitySlot,
  releaseEligibilitySlot,
  findSubAwardApplication,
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

 
const sendDuplicateSubAward = (res) =>
  res.status(403).json({
    success: false,
    code: "SUB_AWARD_ALREADY_APPLIED",
    message:
      "نعتذر منكم، سبق تقديم طلب على هذه الجائزة الفرعية، ولا يُسمح بأكثر من طلب واحد على الجائزة الفرعية نفسها.",
    hint: "يمكنكم متابعة الطلب السابق من صفحة «طلباتي»، أو التقديم على جائزة فرعية أخرى بعد انقضاء خمس سنوات.",
    errors: [
      {
        code: "SUB_AWARD_ALREADY_APPLIED",
        field: "awardId",
        message: "سبق التقديم على هذه الجائزة الفرعية.",
        hint: "لا يُسمح بأكثر من طلب واحد على نفس الجائزة الفرعية.",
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
      const duplicate = await findSubAward(ownerId, {
        awardId,
        excludeApplicationId: req._existingApplication?._id || null,
      });
      if (duplicate) return sendDuplicateSubAward(res);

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

      
      if (!intent.submitting) return next();

      let booking = await bookSlot(ownerId);
      if (!booking.booked) {
        
        const fresh = await checkEligibility(ownerId);
        if (!fresh.eligible) return sendBlocked(res, fresh);
        booking = await bookSlot(ownerId);
        if (!booking.booked) {
          req.log?.warn?.("eligibility.booking-lost", { ownerId, actorId });
          return sendBlocked(res, await checkEligibility(ownerId));
        }
      }

      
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
