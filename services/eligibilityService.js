// خدمات مشترك: RESTRICTION_YEARS، ELIGIBILITY_TIME_ZONE، BOOKING_TTL_SECONDS، COUNTED_APPLICATION_STATUSES، computeEligibility، isStaleBooking، checkApplicantEligibility، bookEligibilitySlot، findSubAwardApplication، resolveSubAwardScope.
const mongoose = require("mongoose");
const ApplicationParticipation = require("../models/global/ApplicationParticipation");
const ApplicantEligibility = require("../models/global/ApplicantEligibility");
const ExceptionLock = require("../models/global/ExceptionLock");
const Award = require("../models/global/Award");
const Prize = require("../models/global/Prize");
const Category = require("../models/global/Category");
const {
  RESTRICTION_YEARS,
  ELIGIBILITY_TIME_ZONE,
  BOOKING_TTL_SECONDS,
  isCountedStatus,
  COUNTED_APPLICATION_STATUSES,
} = require("../config/eligibility");
const { yearInTimeZone, startOfYearInTimeZone } = require("../utils/timeZone");

 
const computeEligibility = ({ lastParticipationYear = null, at = new Date() } = {}) => {
  const currentYear = yearInTimeZone(new Date(at), ELIGIBILITY_TIME_ZONE);
  if (!lastParticipationYear) {
    return {
      eligible: true,
      currentYear,
      lastParticipationYear: null,
      nextEligibleYear: null,
      blockedUntil: null,
      sameYearRepeat: false,
    };
  }
  const nextEligibleYear = lastParticipationYear + RESTRICTION_YEARS;
  const sameYearRepeat = currentYear === lastParticipationYear;
  // على المستدعي أن يكون lastParticipationYear من الجائزة الفرعية نفسها (prize + sector):
  // التقديم في سنة Y يغلقها حتى Y+4 ويعيد فتحها في Y+5، حتى لو كانت السنة نفسها.
  return {
    eligible: currentYear >= nextEligibleYear,
    currentYear,
    lastParticipationYear,
    nextEligibleYear,
    blockedUntil: startOfYearInTimeZone(nextEligibleYear, ELIGIBILITY_TIME_ZONE),
    sameYearRepeat,
  };
};

 
const isStaleBooking = (lock, participation, at = new Date()) => {
  if (!lock?.bookingExpiresAt) return false;
  const expiresAt = new Date(lock.bookingExpiresAt).getTime();
  if (!Number.isFinite(expiresAt) || expiresAt > new Date(at).getTime()) return false;
  const lockedYear = lock.lastParticipationYear ?? 0;
  const recordedYear = participation?.submissionYear ?? 0;
  return lockedYear > recordedYear;
};

 
const resetLockFromParticipations = async (
  userId,
  participation,
  LockModel = ApplicantEligibility,
) => {
  const lastYear = participation?.submissionYear ?? null;
  await LockModel.updateOne(
    { userId },
    {
      $set: {
        lastParticipationYear: lastYear,
        nextEligibleYear: lastYear ? lastYear + RESTRICTION_YEARS : null,
        lastParticipationId: participation?._id ?? null,
        bookedAt: null,
        bookingExpiresAt: null,
      },
      $setOnInsert: { userId },
    },
    { upsert: true },
  );
  return { lastParticipationYear: lastYear, nextEligibleYear: lastYear ? lastYear + RESTRICTION_YEARS : null };
};

 
// الجائزة الفرعية = (prize + sector): تُستخرج من awardId (type/category) أو تُمرَّر مباشرة.
const resolveSubAwardScope = async ({
  awardId = null,
  prizeId = null,
  sectorId = null,
  prizeTitle = null,
  sectorTitle = null,
  AwardModel = Award,
} = {}) => {
  let resolvedPrizeId = prizeId ?? null;
  let resolvedSectorId = sectorId ?? null;
  let resolvedPrizeTitle = prizeTitle ?? null;
  let resolvedSectorTitle = sectorTitle ?? null;

  const needsAward =
    (!resolvedPrizeId || !resolvedSectorId) &&
    awardId &&
    mongoose.isValidObjectId(String(awardId));
  const canUseAwardModel =
    AwardModel !== Award || mongoose.connection.readyState === 1;
  if (needsAward && canUseAwardModel) {
    try {
      let query = AwardModel.findById(awardId);
      if (query && typeof query.select === "function") {
        query = query.select("type category");
      }
      const award =
        query && typeof query.lean === "function" ? await query.lean() : await query;
      resolvedPrizeId = resolvedPrizeId ?? award?.type ?? null;
      resolvedSectorId = resolvedSectorId ?? award?.category ?? null;
      resolvedPrizeTitle =
        resolvedPrizeTitle ?? award?.prizeTitle ?? award?.prize?.title ?? null;
      resolvedSectorTitle =
        resolvedSectorTitle ??
        award?.sectorTitle ??
        award?.categoryTitle ??
        award?.sector?.title ??
        null;
    } catch {
      // معرّف جائزة تالف لا يُسقط الطلب: بلا نطاق فرعي لا قيد.
    }
  }

  const connected = mongoose.connection.readyState === 1;
  if (
    connected &&
    resolvedPrizeId &&
    !resolvedPrizeTitle &&
    mongoose.isValidObjectId(String(resolvedPrizeId))
  ) {
    try {
      const prize = await Prize.findById(resolvedPrizeId).select("title").lean();
      resolvedPrizeTitle = prize?.title ?? null;
    } catch {
      resolvedPrizeTitle = null;
    }
  }
  if (
    connected &&
    resolvedSectorId &&
    !resolvedSectorTitle &&
    mongoose.isValidObjectId(String(resolvedSectorId))
  ) {
    try {
      const sector = await Category.findById(resolvedSectorId).select("title").lean();
      resolvedSectorTitle = sector?.title ?? null;
    } catch {
      resolvedSectorTitle = null;
    }
  }

  return {
    awardId: awardId ?? null,
    prizeId: resolvedPrizeId,
    sectorId: resolvedSectorId,
    prizeTitle: resolvedPrizeTitle,
    sectorTitle: resolvedSectorTitle,
    scoped: Boolean(resolvedPrizeId && resolvedSectorId),
  };
};

const SCIENTIFIC_PUBLISHING_TITLE = "جائزة مساهمة تكليف النشر العلمى";

// القفل الاستثنائي (admin/supervisor) يسبق الحساب من المشاركات ويغلبه على نطاقه فقط.
// لا ينطبق أبدًا على النشر العلمي، ولا على جائزة/قطاع مختلفين عن قفله.
const findActiveExceptionLock = async (
  { userId, prizeId, sectorId, prizeTitle = null } = {},
  ExceptionLockModel = ExceptionLock,
) => {
  if (!userId || !prizeId || !sectorId) return null;
  if (prizeTitle && String(prizeTitle).trim() === SCIENTIFIC_PUBLISHING_TITLE) return null;
  const canUseModel =
    ExceptionLockModel !== ExceptionLock || mongoose.connection.readyState === 1;
  if (!canUseModel) return null;
  try {
    const query = ExceptionLockModel.findOne({
      applicant: userId,
      prize: prizeId,
      sector: sectorId,
      active: true,
    });
    return query && typeof query.lean === "function" ? await query.lean() : await query;
  } catch {
    return null;
  }
};

// قرار القفل النشط وحده (يغلب الحساب): فتح مبكر مسموح، قبل سنة الإفراج ممنوع، وبعدها مسموح.
const exceptionLockDecision = (lock, at = new Date()) => {
  if (!lock) return null;
  const now = new Date(at);
  const currentYear = yearInTimeZone(now, ELIGIBILITY_TIME_ZONE);
  const releaseYear = Number(lock.releaseYear);
  if (lock.openedEarlyFrom && now.getTime() >= new Date(lock.openedEarlyFrom).getTime()) {
    return {
      eligible: true,
      currentYear,
      nextEligibleYear: releaseYear,
      blockedUntil: null,
      reason: "LOCK_OPENED_EARLY",
      exceptionLockId: lock._id ?? null,
    };
  }
  if (currentYear < releaseYear) {
    return {
      eligible: false,
      currentYear,
      nextEligibleYear: releaseYear,
      blockedUntil: startOfYearInTimeZone(releaseYear, ELIGIBILITY_TIME_ZONE),
      reason: "LOCK_ACTIVE",
      exceptionLockId: lock._id ?? null,
    };
  }
  return {
    eligible: true,
    currentYear,
    nextEligibleYear: releaseYear,
    blockedUntil: null,
    reason: "LOCK_RELEASED",
    exceptionLockId: lock._id ?? null,
  };
};

// القرار من سجلات مشاركة (userId, prizeId, sectorId) نفسها فقط؛ بلا نطاق فرعي لا قيد.
// خيار LockModel مقبول للتوافق مع المستدعين القدامى ولا يدخل في القرار.
const checkApplicantEligibility = async (
  userId,
  {
    at = new Date(),
    awardId = null,
    prizeId = null,
    sectorId = null,
    prizeTitle = null,
    sectorTitle = null,
    ParticipationModel = ApplicationParticipation,
    AwardModel = Award,
    ExceptionLockModel = ExceptionLock,
  } = {},
) => {
  const scope = await resolveSubAwardScope({
    awardId,
    prizeId,
    sectorId,
    prizeTitle,
    sectorTitle,
    AwardModel,
  });

  if (!scope.scoped) {
    const result = computeEligibility({ lastParticipationYear: null, at });
    return {
      ...result,
      lastParticipation: null,
      awardId: scope.awardId,
      prizeId: scope.prizeId,
      sectorId: scope.sectorId,
      prizeTitle: scope.prizeTitle,
      sectorTitle: scope.sectorTitle,
    };
  }

  const lastParticipation = await ParticipationModel.findOne({
    userId,
    prizeId: scope.prizeId,
    sectorId: scope.sectorId,
  })
    .sort({ submissionYear: -1, submittedAt: -1 })
    .lean();

  const exceptionLock = await findActiveExceptionLock(
    {
      userId,
      prizeId: scope.prizeId,
      sectorId: scope.sectorId,
      prizeTitle: scope.prizeTitle,
    },
    ExceptionLockModel,
  );
  const lockDecision = exceptionLockDecision(exceptionLock, at);
  if (lockDecision) {
    return {
      eligible: lockDecision.eligible,
      currentYear: lockDecision.currentYear,
      lastParticipationYear: lockDecision.eligible
        ? (lastParticipation?.submissionYear ?? null)
        : (exceptionLock.startYear ?? lastParticipation?.submissionYear ?? null),
      nextEligibleYear: lockDecision.nextEligibleYear,
      blockedUntil: lockDecision.blockedUntil,
      sameYearRepeat: false,
      reason: lockDecision.reason,
      lockReason: lockDecision.reason,
      exceptionLockId: lockDecision.exceptionLockId,
      lastParticipation: lastParticipation || null,
      awardId: scope.awardId,
      prizeId: scope.prizeId,
      sectorId: scope.sectorId,
      prizeTitle: scope.prizeTitle,
      sectorTitle: scope.sectorTitle,
    };
  }

  const result = computeEligibility({
    lastParticipationYear: lastParticipation?.submissionYear ?? null,
    at,
  });

  return {
    ...result,
    lastParticipation: lastParticipation || null,
    awardId: scope.awardId,
    prizeId: scope.prizeId,
    sectorId: scope.sectorId,
    prizeTitle: scope.prizeTitle,
    sectorTitle: scope.sectorTitle,
  };
};

 
const bookEligibilitySlot = async (
  userId,
  {
    at = new Date(),
    awardId = null,
    prizeId = null,
    sectorId = null,
    prizeTitle = null,
    sectorTitle = null,
    ParticipationModel = ApplicationParticipation,
    AwardModel = Award,
    ExceptionLockModel = ExceptionLock,
    LockModel = ApplicantEligibility,
  } = {},
) => {
  const now = new Date(at);
  const currentYear = yearInTimeZone(now, ELIGIBILITY_TIME_ZONE);
  const scope = await resolveSubAwardScope({
    awardId,
    prizeId,
    sectorId,
    prizeTitle,
    sectorTitle,
    AwardModel,
  });
  const scopeFields = {
    awardId: scope.awardId,
    prizeId: scope.prizeId,
    sectorId: scope.sectorId,
    prizeTitle: scope.prizeTitle,
    sectorTitle: scope.sectorTitle,
  };

  const last = scope.scoped
    ? await ParticipationModel.findOne({
        userId,
        prizeId: scope.prizeId,
        sectorId: scope.sectorId,
      })
        .sort({ submissionYear: -1, submittedAt: -1 })
        .lean()
    : null;
  // القفل الاستثنائي يغلب الحساب هنا أيضًا حتى لا يرفض الحجز ما سمح به الفحص.
  const exceptionLock = scope.scoped
    ? await findActiveExceptionLock(
        {
          userId,
          prizeId: scope.prizeId,
          sectorId: scope.sectorId,
          prizeTitle: scope.prizeTitle,
        },
        ExceptionLockModel,
      )
    : null;
  const lockDecision = exceptionLockDecision(exceptionLock, now);
  if (lockDecision && !lockDecision.eligible) {
    return {
      booked: false,
      currentYear,
      lastParticipationYear: exceptionLock.startYear ?? last?.submissionYear ?? null,
      nextEligibleYear: lockDecision.nextEligibleYear,
      blockedUntil: lockDecision.blockedUntil,
      reason: lockDecision.reason,
      lockReason: lockDecision.reason,
      exceptionLockId: lockDecision.exceptionLockId,
      ...scopeFields,
    };
  }

  const eligibility = computeEligibility({
    lastParticipationYear: last?.submissionYear ?? null,
    at: now,
  });
  if (!eligibility.eligible && !lockDecision) {
    return {
      booked: false,
      currentYear,
      lastParticipationYear: eligibility.lastParticipationYear,
      nextEligibleYear: eligibility.nextEligibleYear,
      blockedUntil: eligibility.blockedUntil,
      ...scopeFields,
    };
  }

  // صف القفل العام مرآة قديمة فقط ولا يمنع جائزة فرعية أخرى في السنة نفسها؛
  // المنع يُحسم أعلاه من مشاركات النطاق نفسه.
  const bookingExpiresAt = new Date(now.getTime() + BOOKING_TTL_SECONDS * 1000);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const doc = await LockModel.findOneAndUpdate(
        { userId },
        {
          $set: {
            lastParticipationYear: currentYear,
            nextEligibleYear: currentYear + RESTRICTION_YEARS,
            bookedAt: now,
            bookingExpiresAt,
          },
          $setOnInsert: { userId },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      );
      return {
        booked: true,
        currentYear,
        record: doc,
        expiresAt: bookingExpiresAt,
        ...scopeFields,
      };
    } catch (err) {
      if (err?.code !== 11000) throw err;
    }
  }
  return {
    booked: false,
    currentYear,
    lastParticipationYear: eligibility.lastParticipationYear,
    nextEligibleYear: eligibility.nextEligibleYear,
    blockedUntil: eligibility.blockedUntil,
    ...scopeFields,
  };
};


const releaseEligibilitySlot = async (
  userId,
  {
    awardId = null,
    prizeId = null,
    sectorId = null,
    AwardModel = Award,
    ParticipationModel = ApplicationParticipation,
    LockModel = ApplicantEligibility,
  } = {},
) => {
  const scope = await resolveSubAwardScope({ awardId, prizeId, sectorId, AwardModel });
  const filter = scope.scoped
    ? { userId, prizeId: scope.prizeId, sectorId: scope.sectorId }
    : { userId };
  const last = await ParticipationModel.findOne(filter)
    .sort({ submissionYear: -1, submittedAt: -1 })
    .lean();
  return resetLockFromParticipations(userId, last, LockModel);
};

 
const recordParticipation = async ({
  applicationId,
  userId,
  awardId,
  status,
  submittedAt,
  source = "submission",
  note = null,
} = {}) => {
  if (!applicationId || !userId) return null;
  if (!isCountedStatus(status)) return null;

  const submitted = submittedAt ? new Date(submittedAt) : new Date();
  const submissionYear = yearInTimeZone(submitted, ELIGIBILITY_TIME_ZONE);
  let sectorId = null;
  let prizeId = null;
  if (awardId) {
    const award = await Award.findById(awardId).select("type category").lean();
    sectorId = award?.category ?? null;
    prizeId = award?.type ?? null;
  }

  try {
    return await ApplicationParticipation.findOneAndUpdate(
      { applicationId },
      {
        $setOnInsert: {
          applicationId,
          userId,
          awardId: awardId ?? null,
          prizeId,
          sectorId,
          submissionYear,
          submittedAt: submitted,
          applicationStatus: status,
          source,
          note,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
  } catch (err) {
    if (err?.code === 11000) return null;
    throw err;
  }
};

 
// النسخة نفسها فقط مغلقة للأبد: نفس awardId الذي سبق التقديم عليه.
// نسخة لاحقة من الجائزة الفرعية نفسها لا تُمنع بهذا الفحص (يحكمها قيد الخمس سنوات).
const findSubAwardApplication = async (
  userId,
  { awardId, excludeApplicationId = null, ParticipationModel = ApplicationParticipation } = {},
) => {
  if (!userId || !awardId || !mongoose.isValidObjectId(String(awardId))) return null;

  const filter = {
    userId,
    awardId,
  };
  if (excludeApplicationId) filter.applicationId = { $ne: excludeApplicationId };
  return ParticipationModel.findOne(filter).lean();
};


const syncEligibilityFromParticipations = async (
  userId,
  {
    awardId = null,
    prizeId = null,
    sectorId = null,
    AwardModel = Award,
    ParticipationModel = ApplicationParticipation,
    LockModel = ApplicantEligibility,
  } = {},
) => {
  const scope = await resolveSubAwardScope({ awardId, prizeId, sectorId, AwardModel });
  const filter = scope.scoped
    ? { userId, prizeId: scope.prizeId, sectorId: scope.sectorId }
    : { userId };
  const last = await ParticipationModel.findOne(filter)
    .sort({ submissionYear: -1, submittedAt: -1 })
    .lean();
  return resetLockFromParticipations(userId, last, LockModel);
};

module.exports = {
  RESTRICTION_YEARS,
  ELIGIBILITY_TIME_ZONE,
  BOOKING_TTL_SECONDS,
  COUNTED_APPLICATION_STATUSES,
  SCIENTIFIC_PUBLISHING_TITLE,
  findActiveExceptionLock,
  exceptionLockDecision,
  computeEligibility,
  isStaleBooking,
  checkApplicantEligibility,
  bookEligibilitySlot,
  releaseEligibilitySlot,
  recordParticipation,
  findSubAwardApplication,
  resolveSubAwardScope,
  syncEligibilityFromParticipations,
};
