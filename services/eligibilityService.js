const mongoose = require("mongoose");
const ApplicationParticipation = require("../models/global/ApplicationParticipation");
const ApplicantEligibility = require("../models/global/ApplicantEligibility");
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

const SCIENTIFIC_PUBLISHING_TITLE = "جائزة مساهمة تكليف النشر العلمى";

// ── أدوات وصول مرنة للنماذج (Mongoose حقيقي أو وهمية في الاختبارات) ──
const runQuery = async (query, sortSpec = null) => {
  if (!query) return null;
  let current = query;
  if (sortSpec && typeof current.sort === "function") {
    try {
      current = current.sort(sortSpec);
    } catch {
      current = query;
    }
  }
  if (current && typeof current.lean === "function") return current.lean();
  return current;
};

const eligibilityModelOf = (opts = {}) =>
  opts.EligibilityModel ||
  opts.ApplicantEligibilityModel ||
  opts.LockModel ||
  opts.ExceptionLockModel ||
  opts.eligibilityModel ||
  ApplicantEligibility;

const findEligibilityOne = async (Model, filter, sortSpec = { releaseYear: -1, updatedAt: -1 }) => {
  if (!Model || typeof Model.findOne !== "function") return null;
  return (await runQuery(Model.findOne(filter), sortSpec)) || null;
};

const findEligibilityById = async (Model, id) => {
  if (!Model || !id) return null;
  if (typeof Model.findById === "function") {
    return (await runQuery(Model.findById(id))) || null;
  }
  return findEligibilityOne(Model, { _id: id }, null);
};

const updateEligibilityById = async (Model, id, set) => {
  if (!Model || !id) return null;
  if (typeof Model.findOneAndUpdate === "function") {
    try {
      const updated = await Model.findOneAndUpdate(
        { _id: id },
        { $set: set },
        { new: true },
      );
      if (updated) return updated;
    } catch {
      // نكمل بالمسار الاحتياطي أدناه
    }
  }
  if (typeof Model.updateOne === "function") {
    await Model.updateOne({ _id: id }, { $set: set });
  }
  return findEligibilityById(Model, id);
};

// حجز بلا مشاركة فعلية بعد: مستند submission له bookedAt وبلا lastParticipationId.
// لا يغلق الخمس سنوات وحده (توافق سلوك الحجز القديم) — المنع يبدأ عند ربط المشاركة.
const isBookingOnlyDoc = (doc) =>
  Boolean(doc && !doc.lastParticipationId && doc.origin === "submission" && doc.bookedAt);

const isStaleBooking = (lock, participation = null, at = new Date()) => {
  if (!lock?.bookingExpiresAt) return false;
  const expiresAt = new Date(lock.bookingExpiresAt).getTime();
  if (!Number.isFinite(expiresAt) || expiresAt > new Date(at).getTime()) return false;
  if (participation) {
    const lockedYear = lock.lastParticipationYear ?? lock.startYear ?? 0;
    const recordedYear = participation?.submissionYear ?? 0;
    return lockedYear > recordedYear;
  }
  return !lock.lastParticipationId;
};

const cancelStaleBooking = async (Model, doc) => {
  if (!doc?._id || !Model || typeof Model.updateOne !== "function") return false;
  try {
    await Model.updateOne(
      { _id: doc._id },
      { $set: { bookedAt: null, bookingExpiresAt: null, active: false } },
    );
    return true;
  } catch {
    return false;
  }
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

const isScientificScope = (scope) =>
  Boolean(scope?.prizeTitle && String(scope.prizeTitle).trim() === SCIENTIFIC_PUBLISHING_TITLE);

// القرار من مستند أهلية واحد فقط: فتح مبكر مسموح، قبل سنة الإفراج ممنوع، وبعدها مسموح.
const decisionFromEligibilityDoc = (doc, at = new Date(), scope = {}) => {
  const now = new Date(at);
  const currentYear = yearInTimeZone(now, ELIGIBILITY_TIME_ZONE);
  const scopeFields = {
    awardId: scope.awardId ?? null,
    prizeId: scope.prizeId ?? doc?.prizeId ?? null,
    sectorId: scope.sectorId ?? doc?.sectorId ?? null,
    prizeTitle: scope.prizeTitle ?? null,
    sectorTitle: scope.sectorTitle ?? null,
  };
  if (!doc) {
    return {
      eligible: true,
      currentYear,
      lastParticipationYear: null,
      nextEligibleYear: null,
      blockedUntil: null,
      sameYearRepeat: false,
      reason: "NO_LOCK",
      lockReason: "NO_LOCK",
      eligibilityId: null,
      exceptionLockId: null,
      lastParticipation: null,
      origin: null,
      startYear: null,
      releaseYear: null,
      openedEarlyFrom: null,
      bookedAt: null,
      bookingExpiresAt: null,
      ...scopeFields,
    };
  }

  const startYear = doc.startYear ?? doc.lastParticipationYear ?? null;
  const releaseYear =
    doc.releaseYear ?? doc.nextEligibleYear ?? (startYear != null ? Number(startYear) + RESTRICTION_YEARS : null);
  const lastParticipationYear = doc.lastParticipationYear ?? startYear;
  const fields = {
    currentYear,
    lastParticipationYear: lastParticipationYear ?? null,
    nextEligibleYear: releaseYear ?? null,
    sameYearRepeat: currentYear === lastParticipationYear,
    eligibilityId: doc._id ?? null,
    exceptionLockId: doc.origin === "exception" ? doc._id ?? null : null,
    lastParticipation: doc.lastParticipationId
      ? { _id: doc.lastParticipationId, submissionYear: lastParticipationYear ?? null }
      : null,
    origin: doc.origin ?? null,
    startYear: startYear ?? null,
    releaseYear: releaseYear ?? null,
    openedEarlyFrom: doc.openedEarlyFrom ?? null,
    bookedAt: doc.bookedAt ?? null,
    bookingExpiresAt: doc.bookingExpiresAt ?? null,
    active: doc.active !== false,
    ...scopeFields,
  };

  if (isBookingOnlyDoc(doc)) {
    return {
      ...fields,
      eligible: true,
      lastParticipationYear: null,
      nextEligibleYear: null,
      blockedUntil: null,
      sameYearRepeat: false,
      reason: isStaleBooking(doc, null, now) ? "BOOKING_EXPIRED" : "BOOKING_ACTIVE",
      lockReason: isStaleBooking(doc, null, now) ? "BOOKING_EXPIRED" : "BOOKING_ACTIVE",
    };
  }

  if (doc.openedEarlyFrom && now.getTime() >= new Date(doc.openedEarlyFrom).getTime()) {
    return {
      ...fields,
      eligible: true,
      blockedUntil: null,
      reason: "LOCK_OPENED_EARLY",
      lockReason: "LOCK_OPENED_EARLY",
    };
  }
  if (releaseYear != null && currentYear < Number(releaseYear)) {
    return {
      ...fields,
      eligible: false,
      blockedUntil: startOfYearInTimeZone(Number(releaseYear), ELIGIBILITY_TIME_ZONE),
      reason: "LOCK_ACTIVE",
      lockReason: "LOCK_ACTIVE",
    };
  }
  return {
    ...fields,
    eligible: true,
    blockedUntil: null,
    reason: "LOCK_RELEASED",
    lockReason: "LOCK_RELEASED",
  };
};

const findActiveEligibility = async (
  { userId, prizeId, sectorId, awardId = null, AwardModel = Award, EligibilityModel, LockModel, ExceptionLockModel, ApplicantEligibilityModel } = {},
  ModelOverride = null,
) => {
  const Model = ModelOverride || eligibilityModelOf({ EligibilityModel, LockModel, ExceptionLockModel, ApplicantEligibilityModel });
  if (!userId) return null;
  const scope = await resolveSubAwardScope({ awardId, prizeId, sectorId, AwardModel });
  if (!scope.scoped) return null;
  return findEligibilityOne(Model, {
    userId,
    prizeId: scope.prizeId,
    sectorId: scope.sectorId,
    active: true,
  });
};

// عند تعارض فهرس فريد (مستند غير نشط بنفس الثلاثية وسنة الإفراج): أعد تفعيله بنفس الـ_id.
const reactivateSameReleaseYear = async (Model, trio, releaseYear, set, { protectException = false } = {}) => {
  const existing = await findEligibilityOne(
    Model,
    { userId: trio.userId, prizeId: trio.prizeId, sectorId: trio.sectorId, releaseYear },
    null,
  );
  if (!existing) return null;
  if (protectException && existing.origin === "exception") return existing;
  return updateEligibilityById(Model, existing._id, { ...set, active: true });
};

const upsertActiveEligibility = async (Model, { userId, prizeId, sectorId, releaseYear, set, setOnInsert }) => {
  const filter = { userId, prizeId, sectorId, active: true };
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      if (typeof Model.findOneAndUpdate === "function") {
        const doc = await Model.findOneAndUpdate(
          filter,
          { $set: set, $setOnInsert: setOnInsert },
          { upsert: true, new: true, setDefaultsOnInsert: true },
        );
        if (doc) return doc;
      }
      break;
    } catch (err) {
      if (err?.code !== 11000) throw err;
      const reactivated = await reactivateSameReleaseYear(
        Model,
        { userId, prizeId, sectorId },
        releaseYear,
        set,
        { protectException: true },
      );
      if (reactivated) return reactivated;
    }
  }
  return null;
};

// قرار الأهلية من applicanteligibilities فقط (لكل متقدم + جائزة + قطاع).
// ParticipationModel / ExceptionLockModel مقبولة للتوافق مع المستدعين القدامى ولا تدخل في القرار.
const checkApplicantEligibility = async (
  userId,
  {
    at = new Date(),
    awardId = null,
    prizeId = null,
    sectorId = null,
    prizeTitle = null,
    sectorTitle = null,
    AwardModel = Award,
    EligibilityModel,
    LockModel,
    ExceptionLockModel,
    ApplicantEligibilityModel,
  } = {},
) => {
  const Model = eligibilityModelOf({ EligibilityModel, LockModel, ExceptionLockModel, ApplicantEligibilityModel });
  const scope = await resolveSubAwardScope({ awardId, prizeId, sectorId, prizeTitle, sectorTitle, AwardModel });

  if (!scope.scoped) {
    return decisionFromEligibilityDoc(null, at, scope);
  }
  if (isScientificScope(scope)) {
    return {
      ...decisionFromEligibilityDoc(null, at, scope),
      reason: "SCIENTIFIC_PUBLISHING_EXEMPT",
      lockReason: "SCIENTIFIC_PUBLISHING_EXEMPT",
    };
  }

  const doc = await findEligibilityOne(Model, {
    userId,
    prizeId: scope.prizeId,
    sectorId: scope.sectorId,
    active: true,
  });
  if (doc && isBookingOnlyDoc(doc) && isStaleBooking(doc, null, at)) {
    await cancelStaleBooking(Model, doc);
  }
  return decisionFromEligibilityDoc(doc, at, scope);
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
    AwardModel = Award,
    EligibilityModel,
    LockModel,
    ExceptionLockModel,
    ApplicantEligibilityModel,
  } = {},
) => {
  const Model = eligibilityModelOf({ EligibilityModel, LockModel, ExceptionLockModel, ApplicantEligibilityModel });
  const now = new Date(at);
  const currentYear = yearInTimeZone(now, ELIGIBILITY_TIME_ZONE);
  const scope = await resolveSubAwardScope({ awardId, prizeId, sectorId, prizeTitle, sectorTitle, AwardModel });
  const scopeFields = {
    awardId: scope.awardId,
    prizeId: scope.prizeId,
    sectorId: scope.sectorId,
    prizeTitle: scope.prizeTitle,
    sectorTitle: scope.sectorTitle,
  };

  // بلا نطاق فرعي (أو نشر علمي مستثنى) لا مستند حجز ولا منع — الحجز بلا أثر.
  if (!scope.scoped || isScientificScope(scope)) {
    return { booked: true, currentYear, record: null, expiresAt: null, ...scopeFields };
  }

  const trio = { userId, prizeId: scope.prizeId, sectorId: scope.sectorId };
  let existing = await findEligibilityOne(Model, { ...trio, active: true });
  if (existing && isBookingOnlyDoc(existing) && isStaleBooking(existing, null, now)) {
    await cancelStaleBooking(Model, existing);
    existing = null;
  }

  const bookingExpiresAt = new Date(now.getTime() + BOOKING_TTL_SECONDS * 1000);
  const freshBooking = (doc) =>
    Boolean(
      doc?.bookedAt &&
        doc?.bookingExpiresAt &&
        new Date(doc.bookingExpiresAt).getTime() > now.getTime(),
    );

  if (existing) {
    const decision = decisionFromEligibilityDoc(existing, now, scope);
    if (isBookingOnlyDoc(existing)) {
      // حجز سابق ما زال داخل الـTTL: لا حجز ثانٍ متزامن على الثلاثية نفسها.
      return {
        booked: false,
        currentYear,
        lastParticipationYear: null,
        nextEligibleYear: existing.releaseYear ?? decision.nextEligibleYear,
        blockedUntil: decision.blockedUntil,
        reason: "BOOKING_ACTIVE",
        lockReason: "BOOKING_ACTIVE",
        eligibilityId: existing._id ?? null,
        ...scopeFields,
      };
    }
    if (!decision.eligible) {
      return {
        booked: false,
        currentYear,
        lastParticipationYear: decision.lastParticipationYear,
        nextEligibleYear: decision.nextEligibleYear,
        blockedUntil: decision.blockedUntil,
        reason: decision.reason,
        lockReason: decision.reason,
        eligibilityId: existing._id ?? null,
        exceptionLockId: decision.exceptionLockId,
        ...scopeFields,
      };
    }
    if (freshBooking(existing)) {
      return {
        booked: false,
        currentYear,
        lastParticipationYear: decision.lastParticipationYear,
        nextEligibleYear: decision.nextEligibleYear,
        blockedUntil: decision.blockedUntil,
        reason: "BOOKING_ACTIVE",
        lockReason: "BOOKING_ACTIVE",
        eligibilityId: existing._id ?? null,
        ...scopeFields,
      };
    }
    if (existing.origin === "exception") {
      // الاستثناء لا يُلمس في سنواته — الحجز يكتب bookedAt/bookingExpiresAt فقط.
      const record =
        (await updateEligibilityById(Model, existing._id, {
          bookedAt: now,
          bookingExpiresAt,
          updatedBy: userId,
        })) || { ...existing, bookedAt: now, bookingExpiresAt };
      return {
        booked: true,
        currentYear,
        record,
        expiresAt: bookingExpiresAt,
        nextEligibleYear: decision.nextEligibleYear,
        lastParticipationYear: decision.lastParticipationYear,
        ...scopeFields,
      };
    }
    const set = {
      userId,
      prizeId: scope.prizeId,
      sectorId: scope.sectorId,
      startYear: currentYear,
      releaseYear: currentYear + RESTRICTION_YEARS,
      lastParticipationYear: currentYear,
      nextEligibleYear: currentYear + RESTRICTION_YEARS,
      bookedAt: now,
      bookingExpiresAt,
      openedEarlyFrom: null,
      origin: "submission",
      active: true,
      updatedBy: userId,
    };
    const record = (await updateEligibilityById(Model, existing._id, set)) || { ...existing, ...set };
    return {
      booked: true,
      currentYear,
      record,
      expiresAt: bookingExpiresAt,
      nextEligibleYear: set.nextEligibleYear,
      lastParticipationYear: currentYear,
      ...scopeFields,
    };
  }

  const set = {
    userId,
    prizeId: scope.prizeId,
    sectorId: scope.sectorId,
    startYear: currentYear,
    releaseYear: currentYear + RESTRICTION_YEARS,
    lastParticipationYear: currentYear,
    nextEligibleYear: currentYear + RESTRICTION_YEARS,
    bookedAt: now,
    bookingExpiresAt,
    openedEarlyFrom: null,
    origin: "submission",
    active: true,
    updatedBy: userId,
  };
  const record = await upsertActiveEligibility(Model, {
    ...trio,
    releaseYear: set.releaseYear,
    set,
    setOnInsert: { ...trio, origin: "submission", active: true, createdBy: userId },
  });
  if (!record) {
    return {
      booked: false,
      currentYear,
      lastParticipationYear: null,
      nextEligibleYear: set.nextEligibleYear,
      blockedUntil: startOfYearInTimeZone(set.releaseYear, ELIGIBILITY_TIME_ZONE),
      reason: "BOOKING_CONFLICT",
      lockReason: "BOOKING_CONFLICT",
      ...scopeFields,
    };
  }
  // سباق مع مستند استثناء ظهر للتو: لا نلمس سنواته، والحجز على bookedAt فقط وسجّلنا أعلاه بالفعل عبر التفعيل المحمي.
  return {
    booked: true,
    currentYear,
    record,
    expiresAt: bookingExpiresAt,
    nextEligibleYear: set.nextEligibleYear,
    lastParticipationYear: currentYear,
    ...scopeFields,
  };
};

// فك الحجز بعد فشل لاحق: مستند المشاركة الفعلية يبقى (يُمسح الحجز فقط)،
// وحجز بلا مشاركة يُلغى (active:false) حتى لا يترك منعًا بلا تقديم.
const releaseEligibilitySlot = async (
  userId,
  {
    awardId = null,
    prizeId = null,
    sectorId = null,
    AwardModel = Award,
    EligibilityModel,
    LockModel,
    ExceptionLockModel,
    ApplicantEligibilityModel,
  } = {},
) => {
  const Model = eligibilityModelOf({ EligibilityModel, LockModel, ExceptionLockModel, ApplicantEligibilityModel });
  const scope = await resolveSubAwardScope({ awardId, prizeId, sectorId, AwardModel });
  if (!scope.scoped || isScientificScope(scope)) {
    return { lastParticipationYear: null, nextEligibleYear: null };
  }
  const doc = await findEligibilityOne(Model, {
    userId,
    prizeId: scope.prizeId,
    sectorId: scope.sectorId,
    active: true,
  });
  if (!doc) return { lastParticipationYear: null, nextEligibleYear: null };

  const keepLock =
    Boolean(doc.lastParticipationId) || doc.origin === "exception" || doc.origin === "migration";
  await updateEligibilityById(
    Model,
    doc._id,
    keepLock
      ? { bookedAt: null, bookingExpiresAt: null }
      : { bookedAt: null, bookingExpiresAt: null, active: false },
  );
  if (!keepLock) return { lastParticipationYear: null, nextEligibleYear: null };
  return {
    lastParticipationYear: doc.lastParticipationYear ?? doc.startYear ?? null,
    nextEligibleYear: doc.releaseYear ?? doc.nextEligibleYear ?? null,
  };
};

// يُستدعى بعد recordParticipation عند التقديم: يكتب/يحدّث مستند الثلاثية نفسها.
// مستند origin:'exception' النشط لا يُلمس؛ وتكرار نفس المشاركة لا يمدد السنوات.
const upsertEligibilityFromSubmission = async ({
  userId,
  awardId = null,
  prizeId = null,
  sectorId = null,
  prizeTitle = null,
  sectorTitle = null,
  submittedAt = null,
  lastParticipationId = null,
  participationId = null,
  participation = null,
  AwardModel = Award,
  EligibilityModel,
  LockModel,
  ExceptionLockModel,
  ApplicantEligibilityModel,
} = {}) => {
  if (!userId) return null;
  const Model = eligibilityModelOf({ EligibilityModel, LockModel, ExceptionLockModel, ApplicantEligibilityModel });
  const participationDoc = participation || null;
  const resolvedParticipationId =
    lastParticipationId ?? participationId ?? participationDoc?._id ?? null;
  const submitted = participationDoc?.submittedAt
    ? new Date(participationDoc.submittedAt)
    : submittedAt
      ? new Date(submittedAt)
      : new Date();
  const startYear =
    participationDoc?.submissionYear ?? yearInTimeZone(submitted, ELIGIBILITY_TIME_ZONE);
  const releaseYear = startYear + RESTRICTION_YEARS;

  const scope = await resolveSubAwardScope({
    awardId,
    prizeId: prizeId ?? participationDoc?.prizeId ?? null,
    sectorId: sectorId ?? participationDoc?.sectorId ?? null,
    prizeTitle,
    sectorTitle,
    AwardModel,
  });
  if (!scope.scoped || isScientificScope(scope)) return null;

  const trio = { userId, prizeId: scope.prizeId, sectorId: scope.sectorId };
  const set = {
    userId,
    prizeId: scope.prizeId,
    sectorId: scope.sectorId,
    startYear,
    releaseYear,
    lastParticipationYear: startYear,
    nextEligibleYear: releaseYear,
    lastParticipationId: resolvedParticipationId,
    bookedAt: null,
    bookingExpiresAt: null,
    openedEarlyFrom: null,
    origin: "submission",
    active: true,
    updatedBy: userId,
  };

  const existing = await findEligibilityOne(Model, { ...trio, active: true });
  if (existing) {
    if (existing.origin === "exception") return existing;
    if (
      resolvedParticipationId &&
      existing.lastParticipationId &&
      String(existing.lastParticipationId) === String(resolvedParticipationId)
    ) {
      return existing;
    }
    return (
      (await updateEligibilityById(Model, existing._id, set)) || { ...existing, ...set }
    );
  }

  return upsertActiveEligibility(Model, {
    ...trio,
    releaseYear,
    set,
    setOnInsert: { ...trio, origin: "submission", active: true, createdBy: userId },
  });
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
// نسخة لاحقة من الجائزة الفرعية نفسها لا تُمنع بهذا الفحص (يحكمها قيد الخمس سنوات من applicanteligibilities).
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

module.exports = {
  RESTRICTION_YEARS,
  ELIGIBILITY_TIME_ZONE,
  BOOKING_TTL_SECONDS,
  COUNTED_APPLICATION_STATUSES,
  SCIENTIFIC_PUBLISHING_TITLE,
  isStaleBooking,
  isBookingOnlyDoc,
  decisionFromEligibilityDoc,
  eligibilityDecisionFromDoc: decisionFromEligibilityDoc,
  findActiveEligibility,
  checkApplicantEligibility,
  bookEligibilitySlot,
  releaseEligibilitySlot,
  upsertEligibilityFromSubmission,
  recordParticipation,
  findSubAwardApplication,
  resolveSubAwardScope,
};
