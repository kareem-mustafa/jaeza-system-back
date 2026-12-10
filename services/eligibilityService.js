// خدمات مشترك: RESTRICTION_YEARS، ELIGIBILITY_TIME_ZONE، BOOKING_TTL_SECONDS، COUNTED_APPLICATION_STATUSES، computeEligibility، isStaleBooking، checkApplicantEligibility، bookEligibilitySlot.
const ApplicationParticipation = require("../models/global/ApplicationParticipation");
const ApplicantEligibility = require("../models/global/ApplicantEligibility");
const Award = require("../models/global/Award");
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
  return {
    eligible: sameYearRepeat || currentYear >= nextEligibleYear,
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

 
const resetLockFromParticipations = async (userId, participation) => {
  const lastYear = participation?.submissionYear ?? null;
  await ApplicantEligibility.updateOne(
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

 
const checkApplicantEligibility = async (
  userId,
  {
    at = new Date(),
    ParticipationModel = ApplicationParticipation,
    LockModel = ApplicantEligibility,
  } = {},
) => {
  const [lastParticipation, lock] = await Promise.all([
    ParticipationModel.findOne({ userId })
      .sort({ submissionYear: -1, submittedAt: -1 })
      .lean(),
    LockModel.findOne({ userId }).lean(),
  ]);

  
  
  let activeLock = lock;
  if (lock && isStaleBooking(lock, lastParticipation, at)) {
    await resetLockFromParticipations(userId, lastParticipation);
    activeLock = null;
  }

  const currentYear = yearInTimeZone(new Date(at), ELIGIBILITY_TIME_ZONE);
  const lockBlocks = activeLock?.nextEligibleYear && activeLock.nextEligibleYear > currentYear;
  const lockYear =
    lockBlocks && activeLock.lastParticipationYear != null
      ? activeLock.lastParticipationYear
      : null;
  const lastYear =
    Math.max(lastParticipation?.submissionYear ?? 0, lockYear ?? 0) || null;

  const result = computeEligibility({ lastParticipationYear: lastYear, at });

  return { ...result, lastParticipation: lastParticipation || null };
};

 
const bookEligibilitySlot = async (userId, { at = new Date() } = {}) => {
  const now = new Date(at);
  const currentYear = yearInTimeZone(now, ELIGIBILITY_TIME_ZONE);

  const last = await ApplicationParticipation.findOne({ userId })
    .sort({ submissionYear: -1, submittedAt: -1 })
    .lean();
  const eligibility = computeEligibility({
    lastParticipationYear: last?.submissionYear ?? null,
    at: now,
  });
  if (!eligibility.eligible) {
    return {
      booked: false,
      currentYear,
      lastParticipationYear: eligibility.lastParticipationYear,
      nextEligibleYear: eligibility.nextEligibleYear,
      blockedUntil: eligibility.blockedUntil,
    };
  }

  const bookingExpiresAt = new Date(now.getTime() + BOOKING_TTL_SECONDS * 1000);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const doc = await ApplicantEligibility.findOneAndUpdate(
        {
          userId,
          $or: [
            { nextEligibleYear: null },
            { nextEligibleYear: { $lte: currentYear } },
            { lastParticipationYear: currentYear },
          ],
        },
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
      return { booked: true, currentYear, record: doc, expiresAt: bookingExpiresAt };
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
  };
};

 
const releaseEligibilitySlot = async (userId) => {
  const last = await ApplicationParticipation.findOne({ userId })
    .sort({ submissionYear: -1, submittedAt: -1 })
    .lean();
  return resetLockFromParticipations(userId, last);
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

 
const findSubAwardApplication = async (
  userId,
  { awardId, excludeApplicationId = null, ParticipationModel = ApplicationParticipation } = {},
) => {
  if (!userId || !awardId) return null;
  const award = await Award.findById(awardId).select("type category").lean();
  if (!award) return null;

  const filter = {
    userId,
    prizeId: award.type ?? null,
    sectorId: award.category ?? null,
  };
  if (excludeApplicationId) filter.applicationId = { $ne: excludeApplicationId };
  return ParticipationModel.findOne(filter).lean();
};

 
const syncEligibilityFromParticipations = async (userId) => {
  const last = await ApplicationParticipation.findOne({ userId })
    .sort({ submissionYear: -1, submittedAt: -1 })
    .lean();
  return resetLockFromParticipations(userId, last);
};

module.exports = {
  RESTRICTION_YEARS,
  ELIGIBILITY_TIME_ZONE,
  BOOKING_TTL_SECONDS,
  COUNTED_APPLICATION_STATUSES,
  computeEligibility,
  isStaleBooking,
  checkApplicantEligibility,
  bookEligibilitySlot,
  releaseEligibilitySlot,
  recordParticipation,
  findSubAwardApplication,
  syncEligibilityFromParticipations,
};
