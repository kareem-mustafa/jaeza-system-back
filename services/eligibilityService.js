/**
 * خدمة أهلية التقديم — المصدر الوحيد لقيد الخمس سنوات.
 *
 * - checkApplicantEligibility: قراءة أحدث مشاركة وحساب سنة السماح، مع تحرير
 *   أي حجز عالق انتهت صلاحيته ولم تُسجَّل له مشاركة.
 * - bookEligibilitySlot: حجز ذرّي عند الإرسال النهائي (findOneAndUpdate شرطي
 *   على سجل واحد لكل مستخدم) — يمنع تجاوز القيد بالطلبات المتزامنة، ولا
 *   يمنع طلبًا ثانيًا في السنة المسموحة نفسها.
 * - releaseEligibilitySlot: تراجع عن الحجز إذا فشل الإرسال بعد الحجز.
 * - recordParticipation: تسجيل المشاركة (Idempotent) من الطلب المُرسل نهائيًا.
 *
 * مصدر الحقيقة للمشاركة هو ApplicationParticipation، وسجل ApplicantEligibility
 * حارسُ تزامن فقط.
 */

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

/**
 * حساب الأهلية من سنة آخر مشاركة (دالة نقية قابلة للاختبار).
 * تقديم 2025 ⇒ المنع في 2026–2029 ⇒ السماح من 2030.
 * الطلب الثاني في السنة المسموحة نفسها مسموح (2030 بعد تقديم 2030).
 */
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

/**
 * هل السجل حجزٌ عالق؟ (انتهت صلاحيته ولم تُسجَّل مشاركة بتلك السنة)
 * لو سُجِّلت مشاركة فعلية بنفس سنة الحجز فالسجل ليس عالقًا حتى لو انتهى وقته.
 */
const isStaleBooking = (lock, participation, at = new Date()) => {
  if (!lock?.bookingExpiresAt) return false;
  const expiresAt = new Date(lock.bookingExpiresAt).getTime();
  if (!Number.isFinite(expiresAt) || expiresAt > new Date(at).getTime()) return false;
  const lockedYear = lock.lastParticipationYear ?? 0;
  const recordedYear = participation?.submissionYear ?? 0;
  return lockedYear > recordedYear;
};

/** إعادة سجل الحجز إلى حالته المشتقة من المشاركات المسجّلة فعلًا */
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

/**
 * فحص أهلية المتقدّم.
 * @returns {Promise<{eligible:boolean,lastParticipationYear:number|null,
 *   nextEligibleYear:number|null,blockedUntil:Date|null,
 *   lastParticipation:object|null}>}
 */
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

  // حجز عالق من محاولة توقفت قبل الحفظ: يُحرَّر هنا فلا يبقى المتقدم محجوبًا
  // بلا مشاركة مسجّلة. (مصدر الحقيقة هو سجل المشاركة.)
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

/**
 * حجز ذرّي لسنة التقديم الحالية.
 *
 * مصدر الحقيقة هو سجل المشاركة: لا يكفي وجود سجل حجز (أو غيابه) للحكم، لأن
 * الحجز لا يُنشأ إلا عند الإرسال. لذلك يُقرأ سجل المشاركة أولًا، ثم يُنفَّذ
 * الحجز الشرطي (upsert) الذي يضمن سجلًا واحدًا ويُسلسِل الطلبات المتزامنة.
 *
 * يقبل الحجز إذا: لا يوجد منع سابق، أو انقضت سنوات المنع، أو أن آخر مشاركة
 * كانت في السنة الحالية نفسها (تعدد الطلبات في السنة المسموحة).
 * المحجوب لا يُكتب له شيء أبدًا.
 */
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
      // سجل أُنشئ للتوّ من طلب متزامن: نعيد المحاولة على الوثيقة الموجودة،
      // وشرط «نفس السنة» يسمح بها إن كانت السنة مسموحة.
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

/**
 * التراجع عن الحجز (عند فشل الإرسال بعد الحجز): يُعاد احتساب سنة الأهلية
 * من المشاركات المسجّلة فعليًا، فلا يبقى حجز بلا مشاركة.
 */
const releaseEligibilitySlot = async (userId) => {
  const last = await ApplicationParticipation.findOne({ userId })
    .sort({ submissionYear: -1, submittedAt: -1 })
    .lean();
  return resetLockFromParticipations(userId, last);
};

/**
 * تسجيل مشاركة لطلب أُرسل نهائيًا. آمن للتكرار: Unique Index على applicationId
 * مع $setOnInsert، فأي استدعاء لاحق لا يغيّر السنة أو تاريخ الإرسال.
 */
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
  if (awardId) {
    const award = await Award.findById(awardId).select("category").lean();
    sectorId = award?.category ?? null;
  }

  try {
    return await ApplicationParticipation.findOneAndUpdate(
      { applicationId },
      {
        $setOnInsert: {
          applicationId,
          userId,
          awardId: awardId ?? null,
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

/** تحديث/إنشاء سجل الأهلية من المشاركات المسجّلة (يُستخدم في الـ backfill) */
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
  syncEligibilityFromParticipations,
};
