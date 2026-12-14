const mongoose = require("mongoose");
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

const findEligibilityOne = async (Model, filter, sortSpec = { nextEligibleYear: -1, updatedAt: -1 }) => {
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

// ── المشاركات بقت جوه مستند الأهلية (participations[]) بدل كولكشن منفصل ──
const participationsOf = (doc) =>
  Array.isArray(doc?.participations) ? doc.participations : [];

const participationIdOf = (value) => (value ? String(value?._id ?? value) : null);

// أحدث مشاركة مسجَّلة: تُشتق منها سنة آخر مشاركة ومرجعها.
const latestParticipationOf = (doc) => {
  const rows = participationsOf(doc);
  if (!rows.length) return null;
  return [...rows].sort((a, b) => {
    const yearDiff = Number(b.submissionYear ?? 0) - Number(a.submissionYear ?? 0);
    if (yearDiff) return yearDiff;
    return new Date(b.submittedAt ?? 0).getTime() - new Date(a.submittedAt ?? 0).getTime();
  })[0];
};

// شكل موحّد للرد: نفس أسماء حقول الـschema بالضبط (يقرأه الفرونت مباشرة).
const serializeParticipation = (p) => {
  if (!p) return null;
  return {
    _id: participationIdOf(p._id),
    applicationId: p.applicationId ? String(p.applicationId) : null,
    userId: p.userId ? String(p.userId) : null,
    awardId: p.awardId ? String(p.awardId) : null,
    prizeId: p.prizeId ? String(p.prizeId) : null,
    sectorId: p.sectorId ? String(p.sectorId) : null,
    submissionYear: p.submissionYear ?? null,
    submittedAt: p.submittedAt ? new Date(p.submittedAt).toISOString() : null,
    applicationStatus: p.applicationStatus ?? null,
    source: p.source ?? "submission",
    note: p.note ?? null,
    manuallyEditedAt: p.manuallyEditedAt ? new Date(p.manuallyEditedAt).toISOString() : null,
    manuallyEditedBy: p.manuallyEditedBy ? String(p.manuallyEditedBy) : null,
    createdAt: p.createdAt ? new Date(p.createdAt).toISOString() : null,
    updatedAt: p.updatedAt ? new Date(p.updatedAt).toISOString() : null,
  };
};

// حجز بلا مشاركة فعلية بعد: مستند submission له bookedAt وبلا مشاركات.
// لا يغلق الخمس سنوات وحده (توافق سلوك الحجز القديم) — المنع يبدأ عند ربط المشاركة.
const isBookingOnlyDoc = (doc) =>
  Boolean(
    doc &&
      !participationsOf(doc).length &&
      !doc.lastParticipationId &&
      doc.origin === "submission" &&
      doc.bookedAt,
  );

const isStaleBooking = (lock, participation = null, at = new Date()) => {
  if (!lock?.bookingExpiresAt) return false;
  const expiresAt = new Date(lock.bookingExpiresAt).getTime();
  if (!Number.isFinite(expiresAt) || expiresAt > new Date(at).getTime()) return false;
  if (participation) {
    const lockedYear = lock.lastParticipationYear ?? 0;
    const recordedYear = participation?.submissionYear ?? 0;
    return lockedYear > recordedYear;
  }
  return !participationsOf(lock).length && !lock.lastParticipationId;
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
  // عنوانا الجائزة والقطاع مستقلان — بالتوازي بدل بحثين متسلسلين
  const [prizeTitleLookup, sectorTitleLookup] = await Promise.all([
    (
      connected &&
      resolvedPrizeId &&
      !resolvedPrizeTitle &&
      mongoose.isValidObjectId(String(resolvedPrizeId))
    )
      ? Prize.findById(resolvedPrizeId)
          .select("title")
          .lean()
          .then((prize) => prize?.title ?? null)
          .catch(() => null)
      : null,
    (
      connected &&
      resolvedSectorId &&
      !resolvedSectorTitle &&
      mongoose.isValidObjectId(String(resolvedSectorId))
    )
      ? Category.findById(resolvedSectorId)
          .select("title")
          .lean()
          .then((sector) => sector?.title ?? null)
          .catch(() => null)
      : null,
  ]);
  if (prizeTitleLookup !== null) resolvedPrizeTitle = prizeTitleLookup;
  if (sectorTitleLookup !== null) resolvedSectorTitle = sectorTitleLookup;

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

// القرار من مستند أهلية واحد فقط (نشط): قبل سنة الإفراج ممنوع، ومن سنة الإفراج مسموح.
// مستند حجز بلا مشاركة بعد (booking-only) لا يمنع — المنع يبدأ عند ربط المشاركة الفعلية.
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
      participations: [],
      origin: null,
      bookedAt: null,
      bookingExpiresAt: null,
      ...scopeFields,
    };
  }

  const nextEligibleYear = doc.nextEligibleYear ?? null;
  const latest = latestParticipationOf(doc);
  const lastParticipationYear = doc.lastParticipationYear ?? latest?.submissionYear ?? null;
  const fields = {
    currentYear,
    lastParticipationYear,
    nextEligibleYear,
    sameYearRepeat: currentYear === lastParticipationYear,
    eligibilityId: doc._id ?? null,
    exceptionLockId: doc.origin === "exception" ? doc._id ?? null : null,
    lastParticipationId: participationIdOf(latest?._id ?? doc.lastParticipationId),
    lastParticipation: latest
      ? {
          _id: participationIdOf(latest._id),
          applicationId: latest.applicationId ? String(latest.applicationId) : null,
          submissionYear: latest.submissionYear ?? null,
          submittedAt: latest.submittedAt ? new Date(latest.submittedAt).toISOString() : null,
          applicationStatus: latest.applicationStatus ?? null,
        }
      : doc.lastParticipationId
        ? { _id: participationIdOf(doc.lastParticipationId), submissionYear: lastParticipationYear ?? null }
        : null,
    participations: participationsOf(doc).map(serializeParticipation),
    origin: doc.origin ?? null,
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

  if (nextEligibleYear != null && currentYear < Number(nextEligibleYear)) {
    return {
      ...fields,
      eligible: false,
      blockedUntil: startOfYearInTimeZone(Number(nextEligibleYear), ELIGIBILITY_TIME_ZONE),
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
const reactivateSameNextEligibleYear = async (Model, trio, nextEligibleYear, set, { protectException = false } = {}) => {
  const existing = await findEligibilityOne(
    Model,
    { userId: trio.userId, prizeId: trio.prizeId, sectorId: trio.sectorId, nextEligibleYear },
    null,
  );
  if (!existing) return null;
  if (protectException && existing.origin === "exception") return existing;
  return updateEligibilityById(Model, existing._id, { ...set, active: true });
};

const upsertActiveEligibility = async (Model, { userId, prizeId, sectorId, nextEligibleYear, set, setOnInsert }) => {
  const filter = { userId, prizeId, sectorId, active: true };
  // عند upsert يدمج Mongo شروط المساواة من الـfilter في المستند الجديد، فأي حقل
  // موجود في الـfilter ويظهر كمان في $set/$setOnInsert يسبب conflict.
  // كمان لا يجوز تكرار نفس الحقل بين $set و $setOnInsert — نفضّل $set عشان
  // التحديث يصل للمستند الموجود، و $setOnInsert للإدراج فقط.
  const filterKeys = new Set(Object.keys(filter));
  const setFields = Object.entries(set || {}).filter(([key]) => !filterKeys.has(key));
  const setKeys = new Set(setFields.map(([key]) => key));
  const cleanSet = Object.fromEntries(setFields);
  const cleanSetOnInsert = Object.fromEntries(
    Object.entries(setOnInsert || {}).filter(([key]) => !filterKeys.has(key) && !setKeys.has(key)),
  );
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      if (typeof Model.findOneAndUpdate === "function") {
        const doc = await Model.findOneAndUpdate(
          filter,
          { $set: cleanSet, $setOnInsert: cleanSetOnInsert },
          { upsert: true, new: true, setDefaultsOnInsert: true },
        );
        if (doc) return doc;
      }
      break;
    } catch (err) {
      if (err?.code !== 11000) throw err;
      const reactivated = await reactivateSameNextEligibleYear(
        Model,
        { userId, prizeId, sectorId },
        nextEligibleYear,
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
        nextEligibleYear: existing.nextEligibleYear ?? decision.nextEligibleYear,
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
      lastParticipationYear: currentYear,
      nextEligibleYear: currentYear + RESTRICTION_YEARS,
      bookedAt: now,
      bookingExpiresAt,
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
    lastParticipationYear: currentYear,
    nextEligibleYear: currentYear + RESTRICTION_YEARS,
    bookedAt: now,
    bookingExpiresAt,
    origin: "submission",
    active: true,
    updatedBy: userId,
  };
  const record = await upsertActiveEligibility(Model, {
    ...trio,
    nextEligibleYear: set.nextEligibleYear,
    set,
    setOnInsert: { ...trio, origin: "submission", active: true, createdBy: userId },
  });
  if (!record) {
    return {
      booked: false,
      currentYear,
      lastParticipationYear: null,
      nextEligibleYear: set.nextEligibleYear,
      blockedUntil: startOfYearInTimeZone(set.nextEligibleYear, ELIGIBILITY_TIME_ZONE),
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
    participationsOf(doc).length > 0 ||
    Boolean(doc.lastParticipationId) ||
    doc.origin === "exception";
  await updateEligibilityById(
    Model,
    doc._id,
    keepLock
      ? { bookedAt: null, bookingExpiresAt: null }
      : { bookedAt: null, bookingExpiresAt: null, active: false },
  );
  if (!keepLock) return { lastParticipationYear: null, nextEligibleYear: null };
  return {
    lastParticipationYear: doc.lastParticipationYear ?? null,
    nextEligibleYear: doc.nextEligibleYear ?? null,
  };
};

// كتابة/تحديث مشاركة داخل مستند الأهلية. مفتاح عدم التكرار = applicationId:
// تسجيل جديد يُضاف، وتغيير حالة لطلب موجود يُحدِّث نفس العنصر (بلا صف مكرر).
// مستند origin:'exception' النشط لا تُمسّ سنواته، لكن مشاركته تُسجَّل.
const recordParticipation = async ({
  applicationId,
  userId,
  awardId = null,
  prizeId = null,
  sectorId = null,
  status,
  submittedAt,
  source = "submission",
  note = null,
  participation = null,
  EligibilityModel,
  LockModel,
  ExceptionLockModel,
  ApplicantEligibilityModel,
} = {}) => {
  const resolvedApplicationId = applicationId ?? participation?.applicationId;
  const resolvedUserId = userId ?? participation?.userId;
  const resolvedStatus = status ?? participation?.applicationStatus;
  if (!resolvedApplicationId || !resolvedUserId) return null;
  if (!isCountedStatus(resolvedStatus)) return null;

  const Model = eligibilityModelOf({ EligibilityModel, LockModel, ExceptionLockModel, ApplicantEligibilityModel });
  const submitted = participation?.submittedAt
    ? new Date(participation.submittedAt)
    : submittedAt
      ? new Date(submittedAt)
      : new Date();
  const submissionYear =
    participation?.submissionYear ?? yearInTimeZone(submitted, ELIGIBILITY_TIME_ZONE);

  let resolvedPrizeId = prizeId ?? participation?.prizeId ?? null;
  let resolvedSectorId = sectorId ?? participation?.sectorId ?? null;
  let resolvedAwardId = awardId ?? participation?.awardId ?? null;
  if ((!resolvedPrizeId || !resolvedSectorId) && resolvedAwardId) {
    try {
      const award = await Award.findById(resolvedAwardId).select("type category").lean();
      resolvedPrizeId = resolvedPrizeId ?? award?.type ?? null;
      resolvedSectorId = resolvedSectorId ?? award?.category ?? null;
    } catch {
      // بدون نطاق فرعي لا يُسجَّل.
    }
  }
  if (!resolvedPrizeId || !resolvedSectorId) return null;

  const trio = {
    userId: resolvedUserId,
    prizeId: resolvedPrizeId,
    sectorId: resolvedSectorId,
  };
  const entry = {
    _id: participation?._id ?? new mongoose.Types.ObjectId(),
    applicationId: resolvedApplicationId,
    userId: resolvedUserId,
    awardId: resolvedAwardId,
    prizeId: resolvedPrizeId,
    sectorId: resolvedSectorId,
    submissionYear,
    submittedAt: submitted,
    applicationStatus: resolvedStatus,
    source: participation?.source ?? source,
    note: participation?.note ?? note ?? null,
  };

  const mergePreservingManual = (existing, incoming) => {
    const merged = { ...(existing || {}), ...(incoming || {}), _id: (existing && existing._id) || incoming._id };
    if (existing && existing.manuallyEditedAt) {
      // تعديل يدوي: لا تمسحه إعادة حفظ الطلب.
      for (const f of ["prizeId", "submissionYear", "submittedAt", "applicationStatus", "source", "note", "manuallyEditedAt", "manuallyEditedBy"]) {
        if (existing[f] !== undefined) merged[f] = existing[f];
      }
    }
    return merged;
  };

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      let doc = await findEligibilityOne(Model, trio, { active: -1, updatedAt: -1 });
      if (!doc) {
        const nextEligibleYear = submissionYear + RESTRICTION_YEARS;
        const created = await Model.create({
          ...trio,
          participations: [entry],
          lastParticipationYear: submissionYear,
          nextEligibleYear,
          origin: "submission",
          active: true,
          createdBy: resolvedUserId,
          updatedBy: resolvedUserId,
        });
        return serializeParticipation(created.participations[0]);
      }

      const rows = participationsOf(doc);
      const index = rows.findIndex(
        (row) => String(row.applicationId) === String(resolvedApplicationId),
      );

      // مستند أهلية موقوف (active:false): مشاركاته تاريخ فقط.
      // إعادة حفظ طلب قديم لا تعيد active:true ولا تغيّر السنوات/القفل.
      // أما طلب جديد فيُحسب طبيعيًا في مستند نشط مستقل.
      if (doc.active === false) {
        if (index >= 0) {
          rows[index] = mergePreservingManual(rows[index] || {}, entry);
          const set = { participations: rows, updatedBy: resolvedUserId };
          const updated = (await updateEligibilityById(Model, doc._id, set)) || { ...doc, ...set };
          const saved = participationsOf(updated).find(
            (row) => String(row.applicationId) === String(resolvedApplicationId),
          );
          return serializeParticipation(saved || rows[index]);
        }
        const nextEligibleYear = submissionYear + RESTRICTION_YEARS;
        const created = await Model.create({
          ...trio,
          participations: [entry],
          lastParticipationYear: submissionYear,
          nextEligibleYear,
          origin: "submission",
          active: true,
          createdBy: resolvedUserId,
          updatedBy: resolvedUserId,
        });
        return serializeParticipation(created.participations[0]);
      }

      if (index >= 0) rows[index] = mergePreservingManual(rows[index] || {}, entry);
      else rows.push(entry);

      const latest = latestParticipationOf({ participations: rows });
      const set = {
        participations: rows,
        updatedBy: resolvedUserId,
      };
      // الاستثناء الإداري سنواته محمية: لا نمدّد قفله تلقائيًا بالمشاركات.
      if (doc.origin !== "exception") {
        set.lastParticipationYear = latest?.submissionYear ?? submissionYear;
        set.nextEligibleYear = (latest?.submissionYear ?? submissionYear) + RESTRICTION_YEARS;
        set.bookedAt = null;
        set.bookingExpiresAt = null;
      }
      const updated = (await updateEligibilityById(Model, doc._id, set)) || { ...doc, ...set };
      const saved = participationsOf(updated).find(
        (row) => String(row.applicationId) === String(resolvedApplicationId),
      );
      return serializeParticipation(saved || entry);
    } catch (err) {
      if (err?.code !== 11000) throw err;
      // سباق على نفس الثلاثية: أعد المحاولة على المسند الذي أُنشئ للتو.
    }
  }
  return null;
};

// توافق مع المستدعين القدامى: يُسجّل مشاركة واحدة ويُحافظ على حساب الأهلية.
const upsertEligibilityFromSubmission = async ({
  userId,
  awardId = null,
  prizeId = null,
  sectorId = null,
  submittedAt = null,
  lastParticipationId = null,
  participationId = null,
  participation = null,
  EligibilityModel,
  LockModel,
  ExceptionLockModel,
  ApplicantEligibilityModel,
} = {}) => {
  const p = participation || null;
  if (!p && !userId) return null;
  return recordParticipation({
    applicationId: p?.applicationId ?? participationId ?? lastParticipationId,
    userId: userId ?? p?.userId,
    awardId: awardId ?? p?.awardId,
    prizeId: prizeId ?? p?.prizeId,
    sectorId: sectorId ?? p?.sectorId,
    status: p?.applicationStatus ?? "pending",
    submittedAt: submittedAt ?? p?.submittedAt,
    source: p?.source,
    note: p?.note,
    participation: p,
    EligibilityModel,
    LockModel,
    ExceptionLockModel,
    ApplicantEligibilityModel,
  });
};

// النسخة نفسها فقط مغلقة للأبد: نفس awardId الذي سبق التقديم عليه.
// نسخة لاحقة من الجائزة الفرعية نفسها لا تُمنع بهذا الفحص (يحكمها قيد الخمس سنوات).
const findSubAwardApplication = async (
  userId,
  { awardId, excludeApplicationId = null, EligibilityModel, LockModel, ExceptionLockModel, ApplicantEligibilityModel } = {},
) => {
  if (!userId || !awardId || !mongoose.isValidObjectId(String(awardId))) return null;
  const Model = eligibilityModelOf({ EligibilityModel, LockModel, ExceptionLockModel, ApplicantEligibilityModel });

  let rows = [];
  if (typeof Model.find === "function") {
    // مستند أهلية غير نشط = مشاركاته تاريخ فقط ولا تمنع تكرار نفس النسخة.
    let query = Model.find({ userId, "participations.awardId": awardId, active: true });
    // المشاركات فقط هي المستخدمة بعد الجلب — حقول المستند الباقية عبء بلا فائدة
    if (query && typeof query.select === "function") query = query.select("participations");
    if (typeof query.limit === "function") query = query.limit(20);
    rows = (await runQuery(query, null)) || [];
  }
  for (const doc of rows) {
    const match = participationsOf(doc).find(
      (p) =>
        String(p.awardId) === String(awardId) &&
        (!excludeApplicationId || String(p.applicationId) !== String(excludeApplicationId)),
    );
    if (match) return serializeParticipation(match);
  }
  return null;
};

module.exports = {
  RESTRICTION_YEARS,
  ELIGIBILITY_TIME_ZONE,
  BOOKING_TTL_SECONDS,
  COUNTED_APPLICATION_STATUSES,
  SCIENTIFIC_PUBLISHING_TITLE,
  isStaleBooking,
  isBookingOnlyDoc,
  participationsOf,
  latestParticipationOf,
  serializeParticipation,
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
