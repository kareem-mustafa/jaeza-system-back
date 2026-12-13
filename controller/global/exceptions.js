// كل التعديلات (admin/supervisor) تكتب AuditLog لكل حقل متغير مع السبب الاختياري والفاعل ودوره.
const mongoose = require("mongoose");

const ApplicantEligibilityModel = require("../../models/global/ApplicantEligibility");
const AuditLogModel = require("../../models/global/AuditLog");
const ApplicationNoteModel = require("../../models/global/ApplicationNote");
const UserModel = require("../../models/global/User");
const PrizeModel = require("../../models/global/Prize");
const CategoryModel = require("../../models/global/Category");
const AwardModel = require("../../models/global/Award");
const ScientificApplicationModel = require("../../models/scientificPublishing/Application");
const ApplicationParticipationModel = require("../../models/global/ApplicationParticipation");
const { isCountedStatus } = require("../../config/eligibility");
const { yearInTimeZone } = require("../../utils/timeZone");
const {
  getRegistry,
  buildGroups,
  buildMaxMap,
  validateAndRecompute,
  labelFor,
} = require("../../services/exceptionEvaluationService");
const {
  SCIENTIFIC_PUBLISHING_TITLE,
  ELIGIBILITY_TIME_ZONE,
  RESTRICTION_YEARS,
} = require("../../services/eligibilityService");
const { createAuditWriter, sanitizeReason, actorOf } = require("../../utils/auditWriter");

// حقول مستند الأهلية القابلة للتعديل والاسترجاع (أسماء التخزين الجديدة).
const ELIGIBILITY_FIELDS = [
  "userId", "prizeId", "sectorId", "startYear", "releaseYear", "reason", "openedEarlyFrom", "active",
];
// أسماء الحقول في سجلات التدقيق التاريخية (entityType:"lock") قبل التوحيد على applicanteligibilities.
const LEGACY_LOCK_FIELD_ALIASES = { applicant: "userId", prize: "prizeId", sector: "sectorId" };
const LOCK_FIELDS = ELIGIBILITY_FIELDS;
const docUserId = (doc) => doc?.userId ?? doc?.applicant ?? null;
const docPrizeId = (doc) => doc?.prizeId ?? doc?.prize ?? null;
const docSectorId = (doc) => doc?.sectorId ?? doc?.sector ?? null;
const JUDGING_STATUSES = ["not_started", "started", "finished"];
const JUDGMENT_STATUSES = ["قيد المراجعة", "مقبول", "مرفوض", "مستبدل"];
const VISIBILITIES = ["applicant", "judge", "internal"];
// أسماء بديلة لجمهور الملاحظة تُطبع على قيم التخزين الأساسية.
const VISIBILITY_ALIASES = { applicant_and_admin: "applicant", admin_only: "internal" };
const normalizeVisibility = (value) => {
  const text = String(value ?? "").trim();
  return VISIBILITY_ALIASES[text] || text;
};
const ALL_VISIBILITIES = [...VISIBILITIES, ...Object.keys(VISIBILITY_ALIASES)];
// قيم متعددة مفصولة بفاصلة من الدروب داون متعدد الاختيار في الفرونت.
const splitComma = (value) =>
  String(value ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
const inFilter = (values) => (values.length > 1 ? { $in: values } : values[0]);
// فلتر الفرز من الواجهة: ?sort=oldest|asc يقلب الترتيب الافتراضي (الأحدث أولًا).
const sortDirectionOf = (query = {}) => {
  const sort = String(query.sort || "").trim().toLowerCase();
  return sort === "oldest" || sort === "asc" ? 1 : -1;
};
// فلتر «المتقدم» من القائمة المنسدلة: ?applicant=<id,id,...>
const applicantFilterIds = (query = {}) =>
  new Set(splitComma(query.applicant || query.applicantId || query.applicantIds));
const EXCLUDED_JUDGMENT_STATUSES = ["مرفوض", "مستبدل"];
const ENTITY_TYPES = ["lock", "eligibility", "evaluation", "note", "application"];

const isId = (value) =>
  typeof value === "string" && value.trim() !== "" && mongoose.isValidObjectId(value.trim());
const idOf = (value) => {
  if (!value) return null;
  if (typeof value === "string") return value;
  if (typeof value === "object") return String(value._id || value.id || value) === "[object Object]" ? null : String(value._id || value.id || value);
  return String(value);
};
const sameId = (a, b) => String(a ?? "") === String(b ?? "");
const escapeRegExp = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

const leanOf = async (query) => {
  if (!query) return null;
  if (typeof query.lean === "function") return query.lean();
  return query;
};
const findLean = async (Model, filter = {}) => {
  const rows = await leanOf(Model.find(filter));
  return Array.isArray(rows) ? rows : [];
};
const findOneLean = async (Model, filter = {}) => leanOf(Model.findOne(filter));
const findByIdLean = async (Model, id) => (id ? leanOf(Model.findById(id)) : null);

const fail = (res, statusCode, code, message, field = "", hint = "") =>
  res.status(statusCode).json({
    success: false,
    code,
    message,
    field,
    hint,
    errors: [{ code, field, message, hint }],
  });

// مدى زمني اختياري من ?from=&to= (ISO) — يُطبَّق في الذاكرة على تاريخ الشاشة
// ويُحسب الإجمالي بعده، بنفس أسلوب باقي فلاتر هذه القوائم. الحدّان شاملان،
// وتاريخٌ بصيغة YYYY-MM-DD فقط في `to` يمتد لنهاية اليوم.
const parseDateRange = (res, query = {}) => {
  const parseBound = (raw, isTo) => {
    if (raw === undefined || raw === null || String(raw).trim() === "") return null;
    const text = String(raw).trim();
    const date = new Date(text);
    if (Number.isNaN(date.getTime())) return undefined;
    if (isTo && /^\d{4}-\d{2}-\d{2}$/.test(text)) date.setUTCHours(23, 59, 59, 999);
    return date;
  };
  const from = parseBound(query.from, false);
  if (from === undefined) {
    fail(res, 400, "INVALID_DATE", "تاريخ البداية غير صالح", "from");
    return null;
  }
  const to = parseBound(query.to, true);
  if (to === undefined) {
    fail(res, 400, "INVALID_DATE", "تاريخ النهاية غير صالح", "to");
    return null;
  }
  if (from && to && from.getTime() > to.getTime()) {
    fail(res, 400, "INVALID_DATE_RANGE", "تاريخ البداية يجب ألا يكون بعد تاريخ النهاية", "from");
    return null;
  }
  return { from, to };
};

const inDateRange = (value, range) => {
  if (!range || (!range.from && !range.to)) return true;
  if (value === undefined || value === null || value === "") return false;
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return false;
  if (range.from && time < range.from.getTime()) return false;
  if (range.to && time > range.to.getTime()) return false;
  return true;
};

const yearOfDate = (value) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return yearInTimeZone(date, ELIGIBILITY_TIME_ZONE);
  } catch {
    return date.getUTCFullYear();
  }
};

const createExceptionsController = (deps = {}) => {
  // اسم ExceptionLock في الحقن مقبول للتوافق ويُعامل كمخزن applicanteligibilities نفسه.
  const Eligibility =
    deps.ApplicantEligibility || deps.Eligibility || deps.ExceptionLock || ApplicantEligibilityModel;
  const AuditLog = deps.AuditLog || AuditLogModel;
  const ApplicationNote = deps.ApplicationNote || ApplicationNoteModel;
  const User = deps.User || UserModel;
  const Prize = deps.Prize || PrizeModel;
  const Category = deps.Category || CategoryModel;
  const Award = deps.Award || AwardModel;
  const registry = deps.registry || getRegistry();
  const scientificApplicationModels = deps.scientificApplicationModels || [
    ScientificApplicationModel,
  ];
  const ApplicationParticipation =
    deps.ApplicationParticipation || ApplicationParticipationModel;
  const participationInjected = Boolean(deps.ApplicationParticipation);
  const nowFn = deps.now || (() => new Date());

  const sendNotification =
    deps.sendNotification ||
    (async (payload) => {
      const { sendNotificationToUser } = require("./notifications");
      return sendNotificationToUser(payload);
    });
  const sendNoteEmail =
    deps.sendNoteEmail ||
    (async (payload) => {
      const { sendNoteEmail: sendMail } = require("../../utils/nodemailer");
      return sendMail(payload);
    });

  const writeAudit = createAuditWriter({ now: nowFn, AuditLog });

  const fetchUsersByIds = async (ids) => {
    const map = new Map();
    const unique = [...new Set((ids || []).filter(Boolean).map(String))];
    if (unique.length === 0) return map;
    let rows = [];
    try {
      rows = await findLean(User, { _id: { $in: unique } });
    } catch {
      rows = [];
    }
    for (const row of rows || []) map.set(String(row._id), row);
    // احتياطي عند نماذج واختبار لا تدعم $in
    for (const id of unique) {
      if (!map.has(id)) {
        try {
          const row = await findByIdLean(User, id);
          if (row) map.set(String(row._id), row);
        } catch {
          /* تجاهل */
        }
      }
    }
    return map;
  };

  const pickUser = (map, id) => {
    const user = id ? map.get(String(idOf(id))) : null;
    if (!user) return id ? { _id: String(idOf(id)) } : null;
    return { _id: String(user._id), fullName: user.fullName || null, email: user.email || null, role: user.role || null };
  };

  const fetchTitles = async (Model, ids) => {
    const map = new Map();
    const unique = [...new Set((ids || []).filter(Boolean).map(String))];
    if (unique.length === 0) return map;
    let rows = [];
    try {
      rows = await findLean(Model, { _id: { $in: unique } });
    } catch {
      rows = [];
    }
    for (const row of rows || []) map.set(String(row._id), row);
    for (const id of unique) {
      if (!map.has(id)) {
        try {
          const row = await findByIdLean(Model, id);
          if (row) map.set(String(row._id), row);
        } catch {
          /* تجاهل */
        }
      }
    }
    return map;
  };

  const fetchAwardsByIds = async (awardIds) => {
    const map = new Map();
    const unique = [...new Set((awardIds || []).filter(Boolean).map(String))];
    if (unique.length === 0) return map;
    let rows = [];
    try {
      rows = await findLean(Award, { _id: { $in: unique } });
    } catch {
      rows = [];
    }
    for (const row of rows || []) map.set(String(row._id), row);
    for (const id of unique) {
      if (!map.has(id)) {
        try {
          const row = await findByIdLean(Award, id);
          if (row) map.set(String(row._id), row);
        } catch {
          /* تجاهل */
        }
      }
    }
    return map;
  };

  const resolveAwardScope = async (award, prizeMap, sectorMap) => {
    if (!award) return { prize: null, sector: null, prizeId: null, sectorId: null };
    const prizeId = award.type ?? null;
    const sectorId = award.category ?? null;
    const prizeRow = prizeId ? prizeMap.get(String(prizeId)) : null;
    const sectorRow = sectorId ? sectorMap.get(String(sectorId)) : null;
    return {
      prizeId: prizeId ? String(prizeId) : null,
      sectorId: sectorId ? String(sectorId) : null,
      prize: prizeId ? { _id: String(prizeId), title: prizeRow ? prizeRow.title : null } : null,
      sector: sectorId ? { _id: String(sectorId), title: sectorRow ? sectorRow.title : null } : null,
    };
  };

  // ── أهلية التقديم (applicanteligibilities) — الوحدة الوحيدة لقفل الخمس سنين
  const serializeLock = (lock, maps, lastChange = null) => {
    if (!lock) return null;
    const userId = idOf(docUserId(lock));
    const prizeId = idOf(docPrizeId(lock));
    const sectorId = idOf(docSectorId(lock));
    const applicant = pickUser(maps.users, docUserId(lock));
    return {
      _id: String(lock._id),
      // الأسماء الجديدة (الأساسية) + أسماء التوافق القديمة بنفس القيم
      userId: userId ? String(userId) : null,
      user: applicant,
      applicant,
      prizeId: prizeId ? String(prizeId) : null,
      prize: maps.prizes.get(String(prizeId || "")) || { _id: String(prizeId || ""), title: null },
      sectorId: sectorId ? String(sectorId) : null,
      sector: maps.sectors.get(String(sectorId || "")) || { _id: String(sectorId || ""), title: null },
      startYear: lock.startYear,
      releaseYear: lock.releaseYear,
      nextEligibleYear: lock.nextEligibleYear ?? lock.releaseYear ?? null,
      lastParticipationYear: lock.lastParticipationYear ?? lock.startYear ?? null,
      lastParticipationId: lock.lastParticipationId ? String(idOf(lock.lastParticipationId)) : null,
      origin: lock.origin || "submission",
      reason: lock.reason ?? null,
      openedEarlyFrom: lock.openedEarlyFrom ?? null,
      bookedAt: lock.bookedAt ?? null,
      bookingExpiresAt: lock.bookingExpiresAt ?? null,
      active: lock.active !== false,
      createdBy: lock.createdBy ? pickUser(maps.users, lock.createdBy) : null,
      updatedBy: lock.updatedBy ? pickUser(maps.users, lock.updatedBy) : null,
      createdAt: lock.createdAt || null,
      updatedAt: lock.updatedAt || null,
      lastChangeReason: lastChange ? lastChange.reason || null : null,
      lastChangedAt: lastChange ? lastChange.at || null : null,
    };
  };

  const lockMapsFor = async (locks) => {
    const users = await fetchUsersByIds([
      ...(locks || []).map((l) => docUserId(l)),
      ...(locks || []).map((l) => l.createdBy),
      ...(locks || []).map((l) => l.updatedBy),
    ]);
    const prizes = await fetchTitles(Prize, (locks || []).map((l) => idOf(docPrizeId(l))));
    const sectors = await fetchTitles(Category, (locks || []).map((l) => idOf(docSectorId(l))));
    const prizeTitleMap = new Map([...prizes].map(([k, v]) => [k, { _id: k, title: v.title }]));
    const sectorTitleMap = new Map([...sectors].map(([k, v]) => [k, { _id: k, title: v.title }]));
    return { users, prizes: prizeTitleMap, sectors: sectorTitleMap };
  };
  const eligibilityMapsFor = lockMapsFor;
  const serializeEligibility = serializeLock;

  // سبب آخر تغيير على القفل من أحدث حركة تدقيق عليه (reason + at) لعمود «السبب».
  const fetchLastChangeByLock = async (locks) => {
    const map = new Map();
    const ids = [...new Set((locks || []).map((l) => (l ? String(l._id) : null)).filter(Boolean))];
    if (ids.length === 0) return map;
    let rows = [];
    try {
      rows = await findLean(AuditLog, { entityType: { $in: ["eligibility", "lock"] }, entityId: { $in: ids } });
    } catch {
      rows = [];
    }
    const sorted = [...(rows || [])]
      .map((row, index) => ({ row, index }))
      .sort(
        (a, b) =>
          new Date(b.row.at || 0) - new Date(a.row.at || 0) || b.index - a.index,
      )
      .map((item) => item.row);
    for (const row of sorted) {
      const key = String(idOf(row.entityId));
      if (key && !map.has(key)) {
        map.set(key, { reason: row.reason || null, at: row.at || null });
      }
    }
    return map;
  };

  const serializeLockWithLastChange = async (lock, maps) => {
    if (!lock) return null;
    const lastChanges = await fetchLastChangeByLock([lock]);
    return serializeLock(lock, maps, lastChanges.get(String(lock._id)) || null);
  };

  const validateLockTrio = async (res, trio = {}) => {
    const applicant = trio.userId ?? trio.applicant;
    const prize = trio.prizeId ?? trio.prize;
    const sector = trio.sectorId ?? trio.sector;
    if (!isId(applicant) || !isId(prize) || !isId(sector)) {
      fail(res, 400, "INVALID_ID", "يجب اختيار المتقدم والجائزة والقطاع بمعرّفات صحيحة", "applicant");
      return false;
    }
    const [applicantDoc, prizeDoc, sectorDoc] = await Promise.all([
      findByIdLean(User, applicant),
      findByIdLean(Prize, prize),
      findByIdLean(Category, sector),
    ]);
    if (!applicantDoc) {
      fail(res, 400, "APPLICANT_NOT_FOUND", "المتقدم غير موجود", "applicant");
      return false;
    }
    if (!prizeDoc) {
      fail(res, 400, "PRIZE_NOT_FOUND", "الجائزة غير موجودة", "prize");
      return false;
    }
    if (String(prizeDoc.title || "").trim() === SCIENTIFIC_PUBLISHING_TITLE) {
      fail(
        res,
        400,
        "SCIENTIFIC_PUBLISHING_NOT_LOCKABLE",
        "قفل الخمس سنين الاستثنائي لا ينطبق على جائزة النشر العلمي",
        "prize",
      );
      return false;
    }
    if (!sectorDoc) {
      fail(res, 400, "SECTOR_NOT_FOUND", "القطاع غير موجود", "sector");
      return false;
    }
    if (sectorDoc.type && !sameId(sectorDoc.type, prize)) {
      fail(res, 400, "SECTOR_NOT_IN_PRIZE", "القطاع المختار لا يتبع الجائزة المختارة", "sector");
      return false;
    }
    return true;
  };

  const validateLockYears = (res, startYear, releaseYear) => {
    const start = Number(startYear);
    const release = Number(releaseYear);
    if (!Number.isInteger(start) || !Number.isInteger(release)) {
      fail(res, 400, "INVALID_YEAR", "سنوات القفل يجب أن تكون أعدادًا صحيحة", "startYear");
      return null;
    }
    if (release < start) {
      fail(res, 400, "INVALID_RELEASE_YEAR", "سنة إفراج القفل يجب ألا تسبق سنة بدايته", "releaseYear");
      return null;
    }
    return { startYear: start, releaseYear: release };
  };

  const parseOpenedEarlyFrom = (res, value) => {
    if (value === undefined) return { ok: true, value: undefined };
    if (value === null || String(value).trim() === "") return { ok: true, value: null };
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      fail(res, 400, "INVALID_OPENED_EARLY_FROM", "تاريخ الفتح المبكر غير صالح", "openedEarlyFrom");
      return { ok: false, value: null };
    }
    return { ok: true, value: date };
  };

  // التكرار على الثلاثية نفسها: قفل نشط واحد فقط لكل (متقدم، جائزة، قطاع) مهما اختلفت الفترة.
  const findDuplicateActiveLock = async (trio = {}, excludeId = null) => {
    const filter = {
      userId: trio.userId ?? trio.applicant,
      prizeId: trio.prizeId ?? trio.prize,
      sectorId: trio.sectorId ?? trio.sector,
      active: true,
    };
    const exclude = trio.excludeId ?? excludeId;
    let existing = await findOneLean(Eligibility, filter);
    if (!existing) return null;
    if (exclude && sameId(existing._id, exclude)) {
      // قد يوجد مستند نشط آخر بنفس الثلاثية (بيانات مزروعة) — ابحث عن غير المستبعد.
      const rows = await findLean(Eligibility, filter);
      existing = (rows || []).find((row) => !sameId(row._id, exclude)) || null;
    }
    return existing;
  };
  const findDuplicateActiveEligibility = findDuplicateActiveLock;

  const lockSnapshot = (lock) => ({
    userId: String(idOf(docUserId(lock))),
    prizeId: String(idOf(docPrizeId(lock))),
    sectorId: String(idOf(docSectorId(lock))),
    startYear: lock.startYear,
    releaseYear: lock.releaseYear,
    origin: lock.origin || "exception",
    reason: lock.reason ?? null,
    openedEarlyFrom: lock.openedEarlyFrom ? new Date(lock.openedEarlyFrom).toISOString() : null,
    active: lock.active !== false,
  });
  const eligibilitySnapshot = lockSnapshot;

  const listEligibility = async (req, res, next) => {
    try {
      const range = parseDateRange(res, req.query);
      if (!range) return undefined;
      const search = String(req.query.search || req.query.q || "").trim();
      const prizeFilter = req.query.prize || req.query.prizeId || "";
      const sectorFilter = req.query.sector || req.query.sectorId || "";
      const activeParam = String(req.query.active || "true");
      const releaseYearFilter =
        req.query.releaseYear !== undefined && req.query.releaseYear !== ""
          ? Number(req.query.releaseYear)
          : null;
      const startYearFilter =
        req.query.startYear !== undefined && req.query.startYear !== ""
          ? Number(req.query.startYear)
          : null;

      let applicantIds = null;
      if (search) {
        const pattern = new RegExp(escapeRegExp(search), "i");
        const matched = await findLean(User, {
          $or: [{ fullName: pattern }, { email: pattern }],
        });
        applicantIds = new Set((matched || []).map((u) => String(u._id)));
      }

      const filter = {};
      if (activeParam !== "all") filter.active = activeParam === "false" ? false : true;
      const prizeValues = splitComma(prizeFilter);
      if (prizeValues.length) filter.prizeId = inFilter(prizeValues);
      const sectorValues = splitComma(sectorFilter);
      if (sectorValues.length) filter.sectorId = inFilter(sectorValues);
      const originFilter = String(req.query.origin || "").trim();
      if (originFilter) filter.origin = originFilter;

      let locks = await findLean(Eligibility, filter);
      if (search) {
        locks = locks.filter(
          (l) => applicantIds.has(String(idOf(docUserId(l)))) || String(l._id) === search,
        );
      }
      const applicantParamIds = new Set([
        ...applicantFilterIds(req.query),
        ...splitComma(req.query.userId || req.query.user || ""),
      ]);
      if (applicantParamIds.size) {
        locks = locks.filter((l) => applicantParamIds.has(String(idOf(docUserId(l)))));
      }
      // from/to يفلتران على createdAt فقط.
      locks = locks.filter((l) => inDateRange(l.createdAt, range));
      const releaseYears = splitComma(req.query.releaseYear).map(Number).filter(Number.isFinite);
      if (releaseYears.length) {
        locks = locks.filter((l) => releaseYears.includes(Number(l.releaseYear)));
      } else if (releaseYearFilter !== null) {
        locks = locks.filter((l) => Number(l.releaseYear) === releaseYearFilter);
      }
      const startYears = splitComma(req.query.startYear).map(Number).filter(Number.isFinite);
      if (startYears.length) {
        locks = locks.filter((l) => startYears.includes(Number(l.startYear)));
      } else if (startYearFilter !== null) {
        locks = locks.filter((l) => Number(l.startYear) === startYearFilter);
      }
      const lockSortDir = sortDirectionOf(req.query);
      locks = [...locks].sort(
        (a, b) => lockSortDir * (new Date(a.createdAt || 0) - new Date(b.createdAt || 0)),
      );

      const total = locks.length;
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
      const paged = locks.slice((page - 1) * limit, page * limit);
      const maps = await lockMapsFor(paged);
      const lastChanges = await fetchLastChangeByLock(paged);
      return res.status(200).json({
        success: true,
        data: paged.map((lock) =>
          serializeLock(lock, maps, lastChanges.get(String(lock._id)) || null),
        ),
        total,
        page,
        pages: Math.max(1, Math.ceil(total / limit)),
      });
    } catch (err) {
      return next(err);
    }
  };
  const listLocks = listEligibility;

  // مرشحو القفل: صف لكل (متقدم، جائزة، قطاع) له مشاركة سابقة، بآخر مشاركة
  // وسنة بدايتها، مع استبعاد الثلاثيات المقفولة نشطًا والجائزة العلمية.
  // المصدر: سجل المشاركات عند توفره، وطلبات الريجستري (المحسوبة فقط) احتياطيًا.
  const listLockCandidates = async (req, res, next) => {
    try {
      const q = String(req.query.q ?? req.query.search ?? "").trim();
      const prizeFilter = String(req.query.prizeId || req.query.prize || "").trim();
      const sectorFilter = String(req.query.sectorId || req.query.sector || "").trim();

      let matchedApplicantIds = null;
      if (q) {
        const pattern = new RegExp(escapeRegExp(q), "i");
        const matched = await findLean(User, {
          $or: [{ fullName: pattern }, { email: pattern }],
        });
        matchedApplicantIds = new Set((matched || []).map((u) => String(u._id)));
        if (matchedApplicantIds.size === 0) {
          return res.status(200).json({ success: true, data: [], total: 0, page: 1, pages: 1 });
        }
      }

      const byTrio = new Map();
      const addRecord = (record) => {
        const applicantId = record.applicantId ? String(idOf(record.applicantId)) : "";
        const prizeId = record.prizeId ? String(idOf(record.prizeId)) : "";
        const sectorId = record.sectorId ? String(idOf(record.sectorId)) : "";
        if (!applicantId || !prizeId || !sectorId) return;
        const year = Number.isInteger(Number(record.year)) && record.year !== undefined && record.year !== null
          ? Number(record.year)
          : yearOfDate(record.date);
        const dateTime =
          record.date && !Number.isNaN(new Date(record.date).getTime())
            ? new Date(record.date).getTime()
            : year
              ? Date.UTC(year, 0, 1)
              : Number.NEGATIVE_INFINITY;
        const key = `${applicantId}|${prizeId}|${sectorId}`;
        const current = byTrio.get(key);
        if (!current) {
          byTrio.set(key, {
            applicantId,
            prizeId,
            sectorId,
            awardId: record.awardId ? String(idOf(record.awardId)) : null,
            applicationId: record.applicationId ? String(idOf(record.applicationId)) : null,
            referenceCode: record.referenceCode || null,
            date: record.date || null,
            time: dateTime,
            lastYear: year,
            firstYear: year,
          });
          return;
        }
        if (year && (!current.firstYear || year < current.firstYear)) current.firstYear = year;
        const isLater =
          dateTime > current.time ||
          (dateTime === current.time && year && (!current.lastYear || year > current.lastYear));
        if (isLater) {
          current.time = dateTime;
          if (record.date) current.date = record.date;
          current.lastYear = year;
          if (record.applicationId) current.applicationId = String(idOf(record.applicationId));
          if (record.referenceCode) current.referenceCode = record.referenceCode;
          if (record.awardId) current.awardId = String(idOf(record.awardId));
        } else if (year && !current.lastYear) {
          current.lastYear = year;
        }
      };

      const collectedApplications = [];
      for (const entry of registry) {
        const rows = await findLean(entry.Application, {});
        for (const application of rows || []) collectedApplications.push(application);
      }
      for (const Model of scientificApplicationModels) {
        const rows = await findLean(Model, {});
        for (const application of rows || []) collectedApplications.push(application);
      }
      const awardMap = await fetchAwardsByIds(collectedApplications.map((a) => a.awardId));
      const prizeTitleMap = await fetchTitles(
        Prize,
        [...awardMap.values()].map((a) => a.type),
      );
      const sectorTitleMap = await fetchTitles(
        Category,
        [...awardMap.values()].map((a) => a.category),
      );
      for (const application of collectedApplications) {
        if (application.status && !isCountedStatus(application.status)) continue;
        const award = application.awardId ? awardMap.get(String(application.awardId)) : null;
        const scope = await resolveAwardScope(award, prizeTitleMap, sectorTitleMap);
        addRecord({
          applicantId: application.applicantId,
          prizeId: scope.prizeId,
          sectorId: scope.sectorId,
          awardId: application.awardId,
          applicationId: application._id,
          referenceCode: application.referenceCode,
          date: application.createdAt || application.updatedAt || null,
        });
      }

      const canUseParticipation =
        participationInjected || mongoose.connection.readyState === 1;
      if (canUseParticipation) {
        try {
          const rows = await findLean(ApplicationParticipation, {});
          for (const row of rows || []) {
            addRecord({
              applicantId: row.userId,
              prizeId: row.prizeId,
              sectorId: row.sectorId,
              awardId: row.awardId,
              applicationId: row.applicationId,
              referenceCode: row.referenceCode || null,
              date: row.submittedAt || null,
              year: row.submissionYear,
            });
          }
        } catch {
          // سجل المشاركات احتياطي؛ غيابه لا يمنع المرشحين من الطلبات.
        }
      }

      let activeLocks = [];
      try {
        activeLocks = await findLean(Eligibility, { active: true });
      } catch {
        activeLocks = [];
      }
      // مستند أهلية نشط واحد لكل ثلاثية يغلقها مهما اختلفت سنة الإفراج.
      const lockedKeys = new Set(
        (activeLocks || []).map(
          (l) => `${idOf(docUserId(l))}|${idOf(docPrizeId(l))}|${idOf(docSectorId(l))}`,
        ),
      );

      const candidates = [...byTrio.values()];
      const users = await fetchUsersByIds(candidates.map((c) => c.applicantId));
      const prizes = await fetchTitles(Prize, candidates.map((c) => c.prizeId));
      const sectors = await fetchTitles(Category, candidates.map((c) => c.sectorId));

      const rows = [];
      for (const candidate of candidates) {
        const candidateReleaseYear = candidate.lastYear
          ? candidate.lastYear + RESTRICTION_YEARS
          : null;
        if (
          lockedKeys.has(`${candidate.applicantId}|${candidate.prizeId}|${candidate.sectorId}`)
        ) {
          continue;
        }
        if (prizeFilter && candidate.prizeId !== prizeFilter) continue;
        if (sectorFilter && candidate.sectorId !== sectorFilter) continue;
        if (matchedApplicantIds && !matchedApplicantIds.has(candidate.applicantId)) continue;
        const applicantDoc = users.get(candidate.applicantId) || null;
        if (applicantDoc && applicantDoc.role && applicantDoc.role !== "applicant") continue;
        const prizeDoc = prizes.get(candidate.prizeId) || null;
        const prizeTitle = prizeDoc ? prizeDoc.title || null : null;
        if (String(prizeTitle || "").trim() === SCIENTIFIC_PUBLISHING_TITLE) continue;
        const sectorDoc = sectors.get(candidate.sectorId) || null;
        rows.push({
          _id: String(candidate.applicantId),
          applicantId: String(candidate.applicantId),
          applicant: pickUser(users, candidate.applicantId),
          fullName: applicantDoc ? applicantDoc.fullName || null : null,
          name: applicantDoc ? applicantDoc.fullName || null : null,
          email: applicantDoc ? applicantDoc.email || null : null,
          prize: { _id: String(candidate.prizeId), title: prizeTitle },
          prizeId: String(candidate.prizeId),
          sector: {
            _id: String(candidate.sectorId),
            title: sectorDoc ? sectorDoc.title || null : null,
          },
          sectorId: String(candidate.sectorId),
          awardId: candidate.awardId ? String(candidate.awardId) : null,
          applicationId: candidate.applicationId ? String(candidate.applicationId) : null,
          referenceCode: candidate.referenceCode || null,
          startYear: candidate.lastYear,
          releaseYear: candidateReleaseYear,
          lastParticipationYear: candidate.lastYear,
          firstParticipationYear: candidate.firstYear,
          lastParticipationAt: candidate.date || null,
          lastParticipation:
            candidate.applicationId || candidate.date || candidate.lastYear
              ? {
                  applicationId: candidate.applicationId
                    ? String(candidate.applicationId)
                    : null,
                  referenceCode: candidate.referenceCode || null,
                  year: candidate.lastYear,
                  submittedAt: candidate.date || null,
                  createdAt: candidate.date || null,
                }
              : null,
          _time: candidate.time,
        });
      }
      rows.sort((a, b) => {
        if (b._time !== a._time) return b._time - a._time;
        const aName = String(a.fullName || a.email || "");
        const bName = String(b.fullName || b.email || "");
        return aName < bName ? -1 : aName > bName ? 1 : 0;
      });
      for (const row of rows) delete row._time;

      const total = rows.length;
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
      return res.status(200).json({
        success: true,
        data: rows.slice((page - 1) * limit, page * limit),
        total,
        page,
        pages: Math.max(1, Math.ceil(total / limit)),
      });
    } catch (err) {
      return next(err);
    }
  };

  const getEligibility = async (req, res, next) => {
    try {
      if (!isId(req.params.id)) return fail(res, 400, "INVALID_ID", "معرّف الأهلية غير صالح", "id");
      const lock = await findByIdLean(Eligibility, req.params.id);
      if (!lock) return fail(res, 404, "ELIGIBILITY_NOT_FOUND", "مستند الأهلية غير موجود", "id");
      const maps = await lockMapsFor([lock]);
      return res.status(200).json({ success: true, data: await serializeLockWithLastChange(lock, maps) });
    } catch (err) {
      return next(err);
    }
  };
  const getLock = getEligibility;

  const createEligibility = async (req, res, next) => {
    try {
      const body = req.body || {};
      const trio = {
        userId: body.userId ?? body.applicant,
        prizeId: body.prizeId ?? body.prize,
        sectorId: body.sectorId ?? body.sector,
      };
      if (!(await validateLockTrio(res, trio))) return undefined;
      const years = validateLockYears(res, body.startYear, body.releaseYear);
      if (!years) return undefined;
      const opened = parseOpenedEarlyFrom(res, body.openedEarlyFrom);
      if (!opened.ok) return undefined;

      const duplicate = await findDuplicateActiveLock(trio);
      if (duplicate) {
        return fail(
          res,
          409,
          "ELIGIBILITY_ALREADY_EXISTS",
          "يوجد مستند أهلية نشط بالفعل على هذا المتقدم في هذه الجائزة والقطاع",
          "applicant",
          "حرّر المستند القائم أو احذفه أولًا قبل إضافة مستند جديد.",
        );
      }

      const { actor } = actorOf(req);
      const reason = sanitizeReason(body.reason);
      const lock = await Eligibility.create({
        userId: trio.userId,
        prizeId: trio.prizeId,
        sectorId: trio.sectorId,
        startYear: years.startYear,
        releaseYear: years.releaseYear,
        lastParticipationYear: years.startYear,
        nextEligibleYear: years.releaseYear,
        origin: "exception",
        reason,
        openedEarlyFrom: opened.value ?? null,
        active: true,
        createdBy: actor,
        updatedBy: actor,
      });
      await writeAudit(req, [
        {
          entityType: "eligibility",
          entityId: lock._id,
          field: "created",
          before: null,
          after: lockSnapshot(lock),
          reason,
        },
      ]);
      const maps = await lockMapsFor([lock]);
      return res.status(201).json({ success: true, data: await serializeLockWithLastChange(lock, maps) });
    } catch (err) {
      return next(err);
    }
  };
  const createLock = createEligibility;

  const updateEligibility = async (req, res, next) => {
    try {
      if (!isId(req.params.id)) return fail(res, 400, "INVALID_ID", "معرّف الأهلية غير صالح", "id");
      const lock = await findByIdLean(Eligibility, req.params.id);
      if (!lock) return fail(res, 404, "ELIGIBILITY_NOT_FOUND", "مستند الأهلية غير موجود", "id");
      const body = req.body || {};
      const currentUserId = String(idOf(docUserId(lock)));
      const currentPrizeId = String(idOf(docPrizeId(lock)));
      const currentSectorId = String(idOf(docSectorId(lock)));
      const nextTrio = {
        userId:
          body.userId !== undefined ? body.userId
          : body.applicant !== undefined ? body.applicant
          : currentUserId,
        prizeId:
          body.prizeId !== undefined ? body.prizeId
          : body.prize !== undefined ? body.prize
          : currentPrizeId,
        sectorId:
          body.sectorId !== undefined ? body.sectorId
          : body.sector !== undefined ? body.sector
          : currentSectorId,
      };
      const trioChanged =
        !sameId(nextTrio.userId, currentUserId) ||
        !sameId(nextTrio.prizeId, currentPrizeId) ||
        !sameId(nextTrio.sectorId, currentSectorId);
      if (trioChanged && !(await validateLockTrio(res, nextTrio))) return undefined;

      const startYear = body.startYear !== undefined ? body.startYear : lock.startYear;
      const releaseYear = body.releaseYear !== undefined ? body.releaseYear : lock.releaseYear;
      const years = validateLockYears(res, startYear, releaseYear);
      if (!years) return undefined;

      const opened = parseOpenedEarlyFrom(
        res,
        body.openedEarlyFrom !== undefined ? body.openedEarlyFrom : lock.openedEarlyFrom ?? null,
      );
      if (!opened.ok) return undefined;

      const nextActive =
        body.active !== undefined ? body.active === true : lock.active !== false;
      const activating = nextActive && lock.active === false;
      if (nextActive && (trioChanged || activating)) {
        const duplicate = await findDuplicateActiveLock({ ...nextTrio, excludeId: lock._id });
        if (duplicate) {
          return fail(
            res,
            409,
            "ELIGIBILITY_ALREADY_EXISTS",
            "يوجد مستند أهلية نشط بالفعل على هذا المتقدم في هذه الجائزة والقطاع",
            "applicant",
          );
        }
      }

      const reasonValue =
        body.reason !== undefined ? sanitizeReason(body.reason) : lock.reason ?? null;
      const proposed = {
        userId: nextTrio.userId,
        prizeId: nextTrio.prizeId,
        sectorId: nextTrio.sectorId,
        startYear: years.startYear,
        releaseYear: years.releaseYear,
        reason: reasonValue,
        openedEarlyFrom: opened.value ?? null,
        active: nextActive,
      };
      const ID_FIELDS = new Set(["userId", "prizeId", "sectorId"]);
      const changes = [];
      for (const field of ELIGIBILITY_FIELDS) {
        const before = field === "userId" ? currentUserId
          : field === "prizeId" ? currentPrizeId
          : field === "sectorId" ? currentSectorId
          : field === "active" ? lock.active !== false
          : field === "openedEarlyFrom"
            ? lock.openedEarlyFrom ? new Date(lock.openedEarlyFrom).toISOString() : null
            : lock[field] ?? null;
        const afterRaw = proposed[field] ?? null;
        const after = field === "openedEarlyFrom" && afterRaw
          ? new Date(afterRaw).toISOString()
          : afterRaw;
        const equal = ID_FIELDS.has(field)
          ? sameId(before, after)
          : field === "startYear" || field === "releaseYear"
            ? Number(before) === Number(after)
            : field === "active"
              ? before === after
              : String(before ?? "") === String(after ?? "");
        if (!equal) changes.push({ field, before: before ?? null, after });
      }

      const { actor } = actorOf(req);
      const set = { updatedBy: actor };
      for (const change of changes) set[change.field] = change.after;
      // nextEligibleYear/lastParticipationYear تتبعان السنوات دائمًا على نفس المستند.
      if (changes.some((c) => c.field === "releaseYear")) set.nextEligibleYear = years.releaseYear;
      if (changes.some((c) => c.field === "startYear")) set.lastParticipationYear = years.startYear;
      if (changes.length > 0) {
        await Eligibility.updateOne({ _id: lock._id }, { $set: set });
      }
      const reason = sanitizeReason(body.reason);
      await writeAudit(
        req,
        changes.map((change) => ({
          entityType: "eligibility",
          entityId: lock._id,
          field: change.field,
          before: change.before,
          after: change.after,
          reason,
        })),
      );
      const updated = (await findByIdLean(Eligibility, lock._id)) || { ...lock, ...set };
      const maps = await lockMapsFor([updated]);
      return res.status(200).json({ success: true, data: await serializeLockWithLastChange(updated, maps), changes: changes.length });
    } catch (err) {
      return next(err);
    }
  };
  const updateLock = updateEligibility;

  const deleteEligibility = async (req, res, next) => {
    try {
      if (!isId(req.params.id)) return fail(res, 400, "INVALID_ID", "معرّف الأهلية غير صالح", "id");
      const lock = await findByIdLean(Eligibility, req.params.id);
      if (!lock) return fail(res, 404, "ELIGIBILITY_NOT_FOUND", "مستند الأهلية غير موجود", "id");
      if (lock.active !== false) {
        const { actor } = actorOf(req);
        await Eligibility.updateOne(
          { _id: lock._id },
          { $set: { active: false, bookedAt: null, bookingExpiresAt: null, updatedBy: actor } },
        );
        const reason = sanitizeReason((req.body && req.body.reason) || req.query.reason);
        await writeAudit(req, [
          {
            entityType: "eligibility",
            entityId: lock._id,
            field: "active",
            before: true,
            after: false,
            reason,
          },
        ]);
      }
      const updated = (await findByIdLean(Eligibility, lock._id)) || { ...lock, active: false };
      const maps = await lockMapsFor([updated]);
      return res.status(200).json({ success: true, data: await serializeLockWithLastChange(updated, maps) });
    } catch (err) {
      return next(err);
    }
  };
  const deleteLock = deleteEligibility;

  // ── التحكيمات
  const resolveEvaluation = async (evaluationId) => {
    for (const entry of registry) {
      const doc = await findByIdLean(entry.Evaluation, evaluationId);
      if (doc) return { entry, evaluation: doc };
    }
    return null;
  };

  const resolveApplication = async (applicationId) => {
    for (const entry of registry) {
      const doc = await findByIdLean(entry.Application, applicationId);
      if (doc) return { entry, application: doc };
    }
    for (const Model of scientificApplicationModels) {
      const doc = await findByIdLean(Model, applicationId);
      if (doc) return { entry: null, application: doc };
    }
    return null;
  };

  const judgingStatusOf = (application, judgeId) => {
    const progress = (application && application.judgeProgress) || [];
    const found = progress.find((item) => sameId(item.judgeId, judgeId));
    return found && found.status ? found.status : "not_started";
  };

  const refreshApplicationScores = async (entry, applicationId) => {
    if (!entry || !applicationId) return;
    const evaluations = await findLean(entry.Evaluation, { application: applicationId });
    const counted = evaluations.filter(
      (ev) => !EXCLUDED_JUDGMENT_STATUSES.includes(ev.statusOfJudgment),
    );
    const total = counted.reduce((sum, ev) => sum + (Number(ev.evaluation && ev.evaluation.finalScore) || 0), 0);
    const average = counted.length ? round2(total / counted.length) : null;
    const judgmentsBy = [...new Set(counted.map((ev) => String(idOf(ev.judgeId))))];
    await entry.Application.updateOne(
      { _id: applicationId },
      { $set: { judgmentsBy, finalAvgScore: average } },
    );
    for (const ev of evaluations) {
      await entry.Evaluation.updateOne(
        { _id: ev._id },
        { $set: { myFinalScore: (ev.evaluation && ev.evaluation.finalScore) ?? null } },
      );
    }
  };

  const serializeAuditRows = async (rows, fieldLabelOf = null) => {
    const users = await fetchUsersByIds((rows || []).map((row) => row.actor));
    return (rows || []).map((row) => {
      const actorDoc = row.actor ? users.get(String(idOf(row.actor))) : null;
      const before = row.before ?? null;
      const after = row.after ?? null;
      const at = row.at || null;
      return {
        _id: String(row._id),
        entityType: row.entityType,
        entityId: String(row.entityId),
        field: row.field,
        fieldLabel: fieldLabelOf ? fieldLabelOf(row) : null,
        before,
        after,
        // أسماء بديلة لنفس القيم (from/to/createdAt) كما في عقد السجل بالحقل.
        from: before,
        to: after,
        reason: row.reason || null,
        actor: actorDoc || (row.actor ? pickUser(users, row.actor) : null),
        actorRole: row.actorRole || (actorDoc && actorDoc.role) || null,
        at,
        createdAt: at,
      };
    });
  };

  // تجميع الصفوف بالحركة: فاعل + دور + وقت + سبب واحد، وتحته تغييرات الحقول.
  const groupAuditRows = (rows) => {
    const movements = [];
    const byKey = new Map();
    for (const row of rows || []) {
      const actorId = row.actor && row.actor._id ? String(row.actor._id) : "";
      const at = row.at || row.createdAt || null;
      const key = [actorId, row.actorRole || "", at ? new Date(at).toISOString() : "", row.reason || ""].join("|");
      let movement = byKey.get(key);
      if (!movement) {
        movement = {
          actor: row.actor || null,
          actorRole: row.actorRole || null,
          role: row.actorRole || null,
          createdAt: at,
          at,
          reason: row.reason || null,
          changes: [],
        };
        byKey.set(key, movement);
        movements.push(movement);
      }
      movement.changes.push({
        _id: row._id,
        field: row.field,
        fieldLabel: row.fieldLabel || null,
        from: row.from ?? row.before ?? null,
        to: row.to ?? row.after ?? null,
        before: row.before ?? null,
        after: row.after ?? null,
      });
    }
    return movements;
  };

  const historyFor = async (entityType, entityId) => {
    // lock/eligibility سجل واحد عبر الزمن: صفوف ما قبل التوحيد entityType:"lock".
    const filter =
      entityType === "lock" || entityType === "eligibility"
        ? { entityType: { $in: ["eligibility", "lock"] }, entityId }
        : { entityType, entityId };
    let rows = await findLean(AuditLog, filter);
    rows = [...rows]
      .map((row, index) => ({ row, index }))
      .sort((a, b) => new Date(b.row.at || 0) - new Date(a.row.at || 0) || b.index - a.index)
      .map((item) => item.row);
    let fieldLabelOf = null;
    if (entityType === "evaluation") {
      const resolved = await resolveEvaluation(entityId).catch(() => null);
      if (resolved) {
        fieldLabelOf = (row) =>
          String(row.field || "").startsWith("evaluation.")
            ? labelFor(resolved.entry.scoring, String(row.field).slice("evaluation.".length))
            : null;
      }
    }
    return serializeAuditRows(rows, fieldLabelOf);
  };

  const buildEvaluationDetail = async (resolved) => {
    const { entry, evaluation } = resolved;
    const application = entry ? await findByIdLean(entry.Application, evaluation.application) : null;
    const award = application ? await findByIdLean(Award, application.awardId) : null;
    const prizeMap = await fetchTitles(Prize, award ? [award.type] : []);
    const sectorMap = await fetchTitles(Category, award ? [award.category] : []);
    const scope = await resolveAwardScope(award, prizeMap, sectorMap);
    const users = await fetchUsersByIds([
      evaluation.applicantId,
      evaluation.judgeId,
      application && application.applicantId,
    ]);
    const applicantId = evaluation.applicantId || (application && application.applicantId);
    const evaluationNotes = await findLean(ApplicationNote, {
      targetType: "evaluation",
      targetId: evaluation._id,
    });
    return {
      _id: String(evaluation._id),
      evaluationId: String(evaluation._id),
      applicationId: application ? String(application._id) : String(evaluation.application || ""),
      referenceCode: (application && application.referenceCode) || null,
      applicant: applicantId ? pickUser(users, applicantId) : null,
      judge: evaluation.judgeId ? pickUser(users, evaluation.judgeId) : null,
      prize: scope.prize,
      sector: scope.sector,
      awardId: award ? String(award._id) : application ? String(application.awardId || "") : null,
      statusOfJudgment: evaluation.statusOfJudgment || null,
      judgingStatus: application ? judgingStatusOf(application, evaluation.judgeId) : "not_started",
      lockedByJudgeAt: evaluation.lockedByJudgeAt || null,
      finalScore:
        evaluation.evaluation && evaluation.evaluation.finalScore !== undefined
          ? evaluation.evaluation.finalScore
          : null,
      evaluation: evaluation.evaluation || {},
      groups: buildGroups(evaluation.evaluation || {}, entry),
      notesCount: (evaluationNotes || []).length,
      createdAt: evaluation.createdAt || null,
      updatedAt: evaluation.updatedAt || null,
    };
  };

  // قائمة طلبات مختصرة لاختيار هدف ملاحظة من نوع «طلب» في واجهة الإنشاء.
  const listApplications = async (req, res, next) => {
    try {
      const range = parseDateRange(res, req.query);
      if (!range) return undefined;
      const search = String(req.query.search || req.query.q || "").trim();
      const prizeFilter = String(req.query.prizeId || req.query.prize || "").trim();
      const sectorFilter = String(req.query.sectorId || req.query.sector || "").trim();
      const statusFilter = String(req.query.status || "").trim();
      let applicantIds = null;
      if (search) {
        const pattern = new RegExp(escapeRegExp(search), "i");
        const matched = await findLean(User, {
          $or: [{ fullName: pattern }, { email: pattern }],
        });
        applicantIds = new Set((matched || []).map((u) => String(u._id)));
      }
      const collected = [];
      for (const entry of registry) {
        const rows = await findLean(entry.Application, {});
        for (const application of rows || []) collected.push(application);
      }
      for (const Model of scientificApplicationModels) {
        const rows = await findLean(Model, {});
        for (const application of rows || []) collected.push(application);
      }
      const awardMap = await fetchAwardsByIds(collected.map((a) => a.awardId));
      const prizeMap = await fetchTitles(Prize, [...awardMap.values()].map((a) => a.type));
      const sectorMap = await fetchTitles(Category, [...awardMap.values()].map((a) => a.category));
      const users = await fetchUsersByIds(collected.map((a) => a.applicantId));

      const applicantParamIds = applicantFilterIds(req.query);
      const items = [];
      for (const application of collected) {
        const applicantId = application.applicantId;
        if (applicantParamIds.size && !applicantParamIds.has(String(idOf(applicantId)))) continue;
        const matchesApplicant = !applicantIds || applicantIds.has(String(applicantId));
        const matchesCode =
          application.referenceCode &&
          String(application.referenceCode).toLowerCase().includes(search.toLowerCase());
        if (search && !matchesApplicant && !matchesCode) continue;
        // from/to يفلتران على createdAt فقط.
        if (!inDateRange(application.createdAt, range)) continue;
        const statusValues = splitComma(statusFilter);
        if (statusValues.length && !statusValues.includes(String(application.status || ""))) continue;
        const award = application.awardId ? awardMap.get(String(application.awardId)) : null;
        const scope = await resolveAwardScope(award, prizeMap, sectorMap);
        const prizeValues = splitComma(prizeFilter);
        if (prizeValues.length && !prizeValues.includes(scope.prizeId)) continue;
        const sectorValues = splitComma(sectorFilter);
        if (sectorValues.length && !sectorValues.includes(scope.sectorId)) continue;
        items.push({
          _id: String(application._id),
          applicationId: String(application._id),
          referenceCode: application.referenceCode || null,
          applicant: applicantId ? pickUser(users, applicantId) : null,
          prize: scope.prize,
          sector: scope.sector,
          awardId: application.awardId ? String(application.awardId) : null,
          status: application.status || null,
          createdAt: application.createdAt || null,
        });
      }
      const appSortDir = sortDirectionOf(req.query);
      items.sort((a, b) => appSortDir * (new Date(a.createdAt || 0) - new Date(b.createdAt || 0)));
      const total = items.length;
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 100));
      return res.status(200).json({
        success: true,
        data: items.slice((page - 1) * limit, page * limit),
        total,
        page,
        pages: Math.max(1, Math.ceil(total / limit)),
      });
    } catch (err) {
      return next(err);
    }
  };

  const listEvaluations = async (req, res, next) => {
    try {
      const range = parseDateRange(res, req.query);
      if (!range) return undefined;
      const search = String(req.query.search || req.query.q || "").trim();
      const prizeFilter = String(req.query.prizeId || req.query.prize || "").trim();
      const sectorFilter = String(req.query.sectorId || req.query.sector || "").trim();
      const judgingFilter = String(req.query.judgingStatus || "").trim();
      const judgmentFilter = String(
        req.query.statusOfJudgment || req.query.verdict || "",
      ).trim();
      const judgeValues = splitComma(req.query.judge || req.query.judgeId || req.query.judgeIds);

      let matchedUserIds = null;
      if (search) {
        const pattern = new RegExp(escapeRegExp(search), "i");
        const matched = await findLean(User, {
          $or: [{ fullName: pattern }, { email: pattern }],
        });
        matchedUserIds = new Set((matched || []).map((u) => String(u._id)));
      }

      const collected = [];
      for (const entry of registry) {
        const rows = await findLean(entry.Evaluation, {});
        for (const evaluation of rows || []) collected.push({ entry, evaluation });
      }
      const awardMap = await fetchAwardsByIds(
        collected.map((item) => item.evaluation.awardId),
      );
      // المجموعات عبر application.awardId عند غياب awardId على التحكيم
      const applicationIds = [
        ...new Set(collected.map((item) => String(item.evaluation.application || ""))),
      ].filter((id) => id && id !== "null" && id !== "undefined");
      const applicationsMap = new Map();
      for (const entry of registry) {
        if (applicationIds.length === 0) break;
        const rows = await findLean(entry.Application, { _id: { $in: applicationIds } }).catch(() => []);
        for (const row of rows || []) applicationsMap.set(String(row._id), row);
      }
      for (const appId of applicationIds) {
        if (!applicationsMap.has(appId)) {
          const resolved = await resolveApplication(appId);
          if (resolved) applicationsMap.set(appId, resolved.application);
        }
      }

      const awardIdsMissing = collected
        .map((item) => {
          const app = applicationsMap.get(String(item.evaluation.application || ""));
          return item.evaluation.awardId || (app && app.awardId);
        })
        .filter(Boolean);
      const extraAwards = await fetchAwardsByIds(awardIdsMissing);
      for (const [k, v] of extraAwards) if (!awardMap.has(k)) awardMap.set(k, v);

      const prizeMap = await fetchTitles(
        Prize,
        [...awardMap.values()].map((a) => a.type),
      );
      const sectorMap = await fetchTitles(
        Category,
        [...awardMap.values()].map((a) => a.category),
      );

      const evaluationApplicantParamIds = applicantFilterIds(req.query);
      const items = [];
      for (const { entry, evaluation } of collected) {
        if (
          evaluationApplicantParamIds.size &&
          !evaluationApplicantParamIds.has(String(idOf(evaluation.applicantId)))
        ) {
          continue;
        }
        const application = applicationsMap.get(String(evaluation.application || "")) || null;
        if (search) {
          const applicantMatch =
            matchedUserIds && matchedUserIds.has(String(idOf(evaluation.applicantId)));
          const judgeMatch =
            matchedUserIds && matchedUserIds.has(String(idOf(evaluation.judgeId)));
          const codeMatch =
            application &&
            application.referenceCode &&
            String(application.referenceCode).toLowerCase().includes(search.toLowerCase());
          if (!applicantMatch && !judgeMatch && !codeMatch) continue;
        }
        const awardId = evaluation.awardId || (application && application.awardId);
        const award = awardId ? awardMap.get(String(awardId)) : null;
        const scope = await resolveAwardScope(award, prizeMap, sectorMap);
        const prizeValues = splitComma(prizeFilter);
        if (prizeValues.length && !prizeValues.includes(scope.prizeId)) continue;
        const sectorValues = splitComma(sectorFilter);
        if (sectorValues.length && !sectorValues.includes(scope.sectorId)) continue;
        if (judgeValues.length && !judgeValues.includes(String(idOf(evaluation.judgeId)))) continue;
        const judgingStatus = judgingStatusOf(application, evaluation.judgeId);
        const judgingValues = splitComma(judgingFilter);
        if (judgingValues.length && !judgingValues.includes(judgingStatus)) continue;
        if (
          judgmentFilter &&
          !splitComma(judgmentFilter).includes(String(evaluation.statusOfJudgment || ""))
        ) {
          continue;
        }
        // from/to يفلتران على createdAt فقط.
        if (!inDateRange(evaluation.createdAt, range)) continue;
        items.push({
          entry,
          evaluation,
          application,
          award,
          scope,
          judgingStatus,
        });
      }

      const evaluationSortDir = sortDirectionOf(req.query);
      items.sort(
        (a, b) =>
          evaluationSortDir * (new Date(a.evaluation.createdAt || 0) - new Date(b.evaluation.createdAt || 0)),
      );
      const total = items.length;
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
      const paged = items.slice((page - 1) * limit, page * limit);

      const users = await fetchUsersByIds([
        ...paged.map((item) => item.evaluation.applicantId),
        ...paged.map((item) => item.evaluation.judgeId),
      ]);

      const notesCountByEvaluation = new Map();
      if (paged.length > 0) {
        const evaluationNotes = await findLean(ApplicationNote, { targetType: "evaluation" });
        for (const note of evaluationNotes || []) {
          const key = String(idOf(note.targetId));
          notesCountByEvaluation.set(key, (notesCountByEvaluation.get(key) || 0) + 1);
        }
      }

      return res.status(200).json({
        success: true,
        data: paged.map(({ evaluation, application, scope, judgingStatus }) => ({
          _id: String(evaluation._id),
          evaluationId: String(evaluation._id),
          applicationId: application ? String(application._id) : String(evaluation.application || ""),
          referenceCode: (application && application.referenceCode) || null,
          applicant: evaluation.applicantId ? pickUser(users, evaluation.applicantId) : null,
          judge: evaluation.judgeId ? pickUser(users, evaluation.judgeId) : null,
          prize: scope.prize,
          sector: scope.sector,
          awardId: scope.prizeId || evaluation.awardId ? String(evaluation.awardId || (application && application.awardId) || "") : null,
          statusOfJudgment: evaluation.statusOfJudgment || null,
          judgingStatus,
          finalScore:
            evaluation.evaluation && evaluation.evaluation.finalScore !== undefined
              ? evaluation.evaluation.finalScore
              : null,
          notesCount: notesCountByEvaluation.get(String(evaluation._id)) || 0,
          createdAt: evaluation.createdAt || null,
        })),
        total,
        page,
        pages: Math.max(1, Math.ceil(total / limit)),
      });
    } catch (err) {
      return next(err);
    }
  };

  const getEvaluation = async (req, res, next) => {
    try {
      if (!isId(req.params.id)) return fail(res, 400, "INVALID_ID", "معرّف التحكيم غير صالح", "id");
      const resolved = await resolveEvaluation(req.params.id);
      if (!resolved) return fail(res, 404, "EVALUATION_NOT_FOUND", "التحكيم غير موجود", "id");
      const detail = await buildEvaluationDetail(resolved);
      detail.history = await historyFor("evaluation", resolved.evaluation._id);
      return res.status(200).json({ success: true, data: detail });
    } catch (err) {
      return next(err);
    }
  };

  const applyJudgingStatus = async ({ entry, evaluation, application, judgingStatus, reason, req }) => {
    const changes = [];
    const updates = {};
    const appUpdates = {};
    const before = judgingStatusOf(application, evaluation.judgeId);
    if (judgingStatus && judgingStatus !== before) {
      const progress = Array.isArray(application.judgeProgress)
        ? application.judgeProgress.map((item) => ({ ...item, judgeId: idOf(item.judgeId) }))
        : [];
      const idx = progress.findIndex((item) => sameId(item.judgeId, evaluation.judgeId));
      if (idx >= 0) progress[idx] = { ...progress[idx], status: judgingStatus };
      else progress.push({ judgeId: evaluation.judgeId, status: judgingStatus });
      appUpdates.judgeProgress = progress;
      changes.push({ field: "judgingStatus", before, after: judgingStatus });
      // فتح التحكيم من جديد عند الإرجاع إلى «بدأ»
      if (judgingStatus === "started" && evaluation.lockedByJudgeAt) {
        updates.lockedByJudgeAt = null;
        changes.push({
          field: "lockedByJudgeAt",
          before: new Date(evaluation.lockedByJudgeAt).toISOString(),
          after: null,
        });
      }
      if (judgingStatus === "finished" && !evaluation.lockedByJudgeAt) {
        const at = nowFn();
        updates.lockedByJudgeAt = at;
        changes.push({
          field: "lockedByJudgeAt",
          before: null,
          after: new Date(at).toISOString(),
        });
      }
    }
    if (Object.keys(updates).length > 0) {
      await entry.Evaluation.updateOne({ _id: evaluation._id }, { $set: updates });
    }
    if (Object.keys(appUpdates).length > 0 && entry.Application) {
      await entry.Application.updateOne({ _id: application._id }, { $set: appUpdates });
    }
    return changes;
  };

  const updateEvaluation = async (req, res, next) => {
    try {
      if (!isId(req.params.id)) return fail(res, 400, "INVALID_ID", "معرّف التحكيم غير صالح", "id");
      const resolved = await resolveEvaluation(req.params.id);
      if (!resolved) return fail(res, 404, "EVALUATION_NOT_FOUND", "التحكيم غير موجود", "id");
      const { entry, evaluation } = resolved;
      const body = req.body || {};
      let payloadEvaluation = body.evaluation;
      // حالة الحكم: تُرسل من شاشة التفاصيل باسم verdict (أو statusOfJudgment مطابقةً للموديل).
      const verdictField =
        body.verdict !== undefined
          ? "verdict"
          : body.statusOfJudgment !== undefined
            ? "statusOfJudgment"
            : null;
      const verdictRaw = verdictField ? body[verdictField] : undefined;
      const verdictValue = typeof verdictRaw === "string" ? verdictRaw.trim() : verdictRaw;
      const hasVerdict =
        verdictField !== null &&
        verdictValue !== undefined &&
        verdictValue !== null &&
        verdictValue !== "";
      if (
        (!payloadEvaluation || typeof payloadEvaluation !== "object") &&
        !hasVerdict &&
        !body.judgingStatus
      ) {
        return fail(res, 400, "EVALUATION_REQUIRED", "يجب إرسال مجموعة الدرجات الكاملة في حقل evaluation", "evaluation");
      }
      if (!payloadEvaluation || typeof payloadEvaluation !== "object") payloadEvaluation = {};
      if (hasVerdict && !JUDGMENT_STATUSES.includes(verdictValue)) {
        return fail(res, 400, "INVALID_VERDICT", "حالة الحكم غير صالحة", verdictField);
      }
      if (
        body.judgingStatus !== undefined &&
        body.judgingStatus !== null &&
        body.judgingStatus !== "" &&
        !JUDGING_STATUSES.includes(body.judgingStatus)
      ) {
        return fail(res, 400, "INVALID_JUDGING_STATUS", "حالة التحكيم غير صالحة", "judgingStatus");
      }

      let computed;
      try {
        computed = validateAndRecompute(evaluation.evaluation || {}, payloadEvaluation, entry);
      } catch (err) {
        if (err && err.status === 400) {
          return fail(res, 400, err.code || "SCORE_INVALID", err.message, err.field || "evaluation", "يُرجى مراجعة درجة المعيار المذكور قبل الحفظ.");
        }
        throw err;
      }

      const reason = sanitizeReason(body.reason);
      const application =
        (entry.Application && (await findByIdLean(entry.Application, evaluation.application))) || null;

      let judgingChanges = [];
      if (body.judgingStatus && application) {
        judgingChanges = await applyJudgingStatus({
          entry,
          evaluation,
          application,
          judgingStatus: body.judgingStatus,
          reason,
          req,
        });
      }

      const verdictChanges = [];
      if (hasVerdict && verdictValue !== (evaluation.statusOfJudgment || null)) {
        verdictChanges.push({
          field: "statusOfJudgment",
          before: evaluation.statusOfJudgment || null,
          after: verdictValue,
        });
      }

      if (computed.changes.length > 0 || verdictChanges.length > 0) {
        const set = {};
        if (computed.changes.length > 0) set.evaluation = computed.next;
        if (verdictChanges.length > 0) set.statusOfJudgment = verdictValue;
        await entry.Evaluation.updateOne({ _id: evaluation._id }, { $set: set });
      }

      // الدرجة النهائية تُعاد حسابها من البنود؛ تغيّرها يُسجَّل كحقل مستقل.
      const finalBefore = evaluation.evaluation?.finalScore ?? null;
      const finalAfter = computed.next?.finalScore ?? null;
      if (finalBefore !== null && finalAfter !== null && Number(finalBefore) !== Number(finalAfter)) {
        computed.changes.push({ field: "evaluation.finalScore", before: finalBefore, after: finalAfter });
      }

      const allChanges = [...computed.changes, ...judgingChanges, ...verdictChanges];
      await writeAudit(
        req,
        allChanges.map((change) => ({
          entityType: "evaluation",
          entityId: evaluation._id,
          field: change.field,
          before: change.before,
          after: change.after,
          reason,
        })),
      );

      if (application) await refreshApplicationScores(entry, application._id);

      const fresh = await resolveEvaluation(evaluation._id);
      const detail = await buildEvaluationDetail(fresh || resolved);
      detail.history = await historyFor("evaluation", evaluation._id);
      return res.status(200).json({
        success: true,
        data: detail,
        changes: allChanges.length,
      });
    } catch (err) {
      return next(err);
    }
  };

  // ── الملاحظات
  // المصدر الوحيد للجمهور هو visibility؛ للسجلات القديمة بلا حقل يُشتق من
  // visibleToApplicant والمنشئ (نفس اشتقاق هجرة البيانات): ظاهر ← applicant،
  // مخفي ← judge، ومخفي من مدير نظام ← internal.
  const visibilityOf = (note, creatorMap) => {
    if (note && ALL_VISIBILITIES.includes(note.visibility)) return normalizeVisibility(note.visibility);
    if (note && note.visibleToApplicant === false) {
      const creatorId = note.createdBy ? String(idOf(note.createdBy)) : null;
      const creator = creatorId && creatorMap ? creatorMap.get(creatorId) : null;
      if (creator && creator.role === "admin") return "internal";
      return "judge";
    }
    return "applicant";
  };

  const serializeNote = (note, creatorMap, targetLabel = null) => {
    if (!note) return null;
    const visibility = visibilityOf(note, creatorMap);
    return {
      _id: String(note._id),
      targetType: note.targetType,
      targetId: String(note.targetId),
      targetLabel,
      application: note.application ? String(idOf(note.application)) : null,
      applicant: note.applicant ? String(idOf(note.applicant)) : null,
      body: note.body,
      visibility,
      status: note.status === "archived" ? "archived" : "active",
      visibleToApplicant: visibility === "applicant",
      notifyApplicant: note.notifyApplicant === true,
      notifyJudge: note.notifyJudge === true,
      createdBy: note.createdBy ? pickUser(creatorMap, note.createdBy) : null,
      createdAt: note.createdAt || null,
      updatedAt: note.updatedAt || null,
    };
  };

  const noteTargetLabel = async (note) => {
    try {
      if (note.targetType === "judge") {
        const judge = await findByIdLean(User, note.targetId);
        return judge ? judge.fullName || judge.email || String(note.targetId) : String(note.targetId);
      }
      if (note.targetType === "evaluation") {
        const resolved = await resolveEvaluation(note.targetId);
        if (!resolved) return String(note.targetId);
        const applicantId = resolved.evaluation.applicantId;
        const applicant = applicantId ? await findByIdLean(User, applicantId) : null;
        const application =
          resolved.entry.Application &&
          (await findByIdLean(resolved.entry.Application, resolved.evaluation.application));
        const parts = [
          applicant && (applicant.fullName || applicant.email),
          application && application.referenceCode,
        ].filter(Boolean);
        return parts.length > 0 ? parts.join(" — ") : String(note.targetId);
      }
      const resolvedApp = await resolveApplication(note.targetId);
      if (!resolvedApp) return String(note.targetId);
      const applicantId = resolvedApp.application.applicantId;
      const applicant = applicantId ? await findByIdLean(User, applicantId) : null;
      const parts = [
        applicant && (applicant.fullName || applicant.email),
        resolvedApp.application.referenceCode,
      ].filter(Boolean);
      return parts.length > 0 ? parts.join(" — ") : String(note.targetId);
    } catch {
      return String(note.targetId);
    }
  };

  const createNote = async (req, res, next) => {
    try {
      const body = req.body || {};
      const targetType = String(body.targetType || "").trim();
      const targetId = String(body.targetId || "").trim();
      const noteBody = typeof body.body === "string" ? body.body.trim() : "";
      if (!["judge", "evaluation", "application"].includes(targetType)) {
        return fail(res, 400, "INVALID_TARGET_TYPE", "نوع الهدف يجب أن يكون محكمًا أو تحكيمًا أو طلبًا", "targetType");
      }
      if (!isId(targetId)) return fail(res, 400, "INVALID_ID", "معرّف الهدف غير صالح", "targetId");
      if (!noteBody) return fail(res, 400, "NOTE_BODY_REQUIRED", "نص الملاحظة مطلوب", "body");
      if (noteBody.length > 2000) {
        return fail(res, 400, "NOTE_TOO_LONG", "الملاحظة يجب ألا تتجاوز 2000 حرف", "body");
      }

      let applicationId = null;
      let applicantId = null;
      let applicationDoc = null;
      let judgeId = null;
      let evaluationAwardId = null;

      if (targetType === "judge") {
        judgeId = targetId;
        const judge = await findByIdLean(User, targetId);
        if (!judge || judge.role !== "judge") {
          return fail(res, 400, "JUDGE_NOT_FOUND", "المحكّم غير موجود", "targetId");
        }
        if (body.applicationId) {
          if (!isId(String(body.applicationId))) {
            return fail(res, 400, "INVALID_ID", "معرّف الطلب غير صالح", "applicationId");
          }
          const resolvedApp = await resolveApplication(String(body.applicationId));
          if (!resolvedApp) return fail(res, 400, "APPLICATION_NOT_FOUND", "الطلب غير موجود", "applicationId");
          applicationDoc = resolvedApp.application;
          applicationId = applicationDoc._id;
          applicantId = applicationDoc.applicantId || null;
        }
      } else if (targetType === "evaluation") {
        const resolved = await resolveEvaluation(targetId);
        if (!resolved) return fail(res, 400, "EVALUATION_NOT_FOUND", "التحكيم غير موجود", "targetId");
        applicationId = resolved.evaluation.application || null;
        applicantId = resolved.evaluation.applicantId || null;
        judgeId = resolved.evaluation.judgeId ? String(idOf(resolved.evaluation.judgeId)) : null;
        evaluationAwardId = resolved.evaluation.awardId ? String(idOf(resolved.evaluation.awardId)) : null;
        if (applicationId) {
          applicationDoc =
            (resolved.entry.Application &&
              (await findByIdLean(resolved.entry.Application, applicationId))) || null;
          if (!applicantId && applicationDoc) applicantId = applicationDoc.applicantId || null;
        }
      } else {
        const resolvedApp = await resolveApplication(targetId);
        if (!resolvedApp) return fail(res, 400, "APPLICATION_NOT_FOUND", "الطلب غير موجود", "targetId");
        applicationDoc = resolvedApp.application;
        applicationId = applicationDoc._id;
        applicantId = applicationDoc.applicantId || null;
      }

      const { actor, actorRole } = actorOf(req);
      // visibility هو المصدر الوحيد للجمهور؛ عند غيابه يُشتق من visibleToApplicant
      // القديم بنفس قاعدة الهجرة (مخفي + منشئ مدير نظام ← internal، وإلا judge).
      let visibility;
      if (body.visibility !== undefined && body.visibility !== null && body.visibility !== "") {
        const rawVisibility = String(body.visibility).trim();
        if (!ALL_VISIBILITIES.includes(rawVisibility)) {
          return fail(res, 400, "INVALID_VISIBILITY", "جمهور الملاحظة يجب أن يكون متقدمًا أو محكمًا أو داخليًا فقط", "visibility");
        }
        visibility = normalizeVisibility(rawVisibility);
      } else if (body.visibleToApplicant !== undefined && body.visibleToApplicant !== null) {
        visibility =
          body.visibleToApplicant === true
            ? "applicant"
            : actorRole === "admin"
              ? "internal"
              : "judge";
      } else {
        visibility = "applicant";
      }
      const visibleToApplicant = visibility === "applicant";
      const notifyApplicant = body.notifyApplicant === true;
      // إشعار المحكم افتراضيًا لملاحظات جمهور المحكم، وقابل للإلغاء/التفعيل الصريح بـ notifyJudge.
      const notifyJudge =
        body.notifyJudge === undefined || body.notifyJudge === null
          ? visibility === "judge"
          : body.notifyJudge === true;

      const note = await ApplicationNote.create({
        targetType,
        targetId,
        application: applicationId,
        applicant: applicantId,
        body: noteBody,
        visibility,
        visibleToApplicant,
        notifyApplicant,
        notifyJudge,
        createdBy: actor,
      });

      await writeAudit(req, [
        {
          entityType: "note",
          entityId: note._id,
          field: "created",
          before: null,
          after: { targetType, targetId, visibility, visibleToApplicant, notifyApplicant, notifyJudge },
          reason: null,
        },
      ]);

      // الملاحظة المضافة تظهر كحركة في سجل صاحبها (نوع السجل الهدف، والسبب = نص الملاحظة).
      const targetAudit =
        targetType === "evaluation"
          ? { entityType: "evaluation", entityId: targetId }
          : targetType === "application"
            ? { entityType: "application", entityId: targetId }
            : applicationId
              ? { entityType: "application", entityId: applicationId }
              : null;
      if (targetAudit) {
        await writeAudit(req, [
          {
            ...targetAudit,
            field: "note",
            before: null,
            after: noteBody,
            reason: noteBody,
          },
        ]);
      }

      // إشعار+bريد واحد فقط، وعندما تكون الملاحظة ظاهرة للمتقدم أصلًا.
      let notified = false;
      if (notifyApplicant && visibleToApplicant && applicantId) {
        try {
          const award = applicationDoc && applicationDoc.awardId
            ? await findByIdLean(Award, applicationDoc.awardId)
            : null;
          const prizeId = award && award.type ? String(award.type) : null;
          const sectorId = award && award.category ? String(award.category) : null;
          const applicantDoc = await findByIdLean(User, applicantId);
          if (prizeId) {
            await sendNotification({
              userId: applicantId,
              title: "ملاحظة جديدة على طلبك",
              message: noteBody,
              notificationType: "application_note",
              category: sectorId,
              type: prizeId,
              awardId: award ? String(award._id) : null,
              link: "",
            });
            notified = true;
            if (applicantDoc && applicantDoc.email) {
              await sendNoteEmail({
                to: applicantDoc.email,
                subject: "ملاحظة جديدة على طلبك",
                title: "ملاحظة جديدة على طلبك",
                body: noteBody,
              });
            }
          }
        } catch (notifyErr) {
          // الملاحظة محفوظة؛ فشل الإشعار/البريد لا يلغي الإنشاء.
          console.error("exceptions note notify failed:", notifyErr && notifyErr.message);
        }
      }

      // إشعار المحكم عندما يكون الهدف محكمًا أو تحكيمًا له — مستقل عن
      // ظهور الملاحظة للمتقدم وإشعاره (علماه الخاصان بالمتقدم فقط).
      let judgeNotified = false;
      if (notifyJudge && judgeId && !sameId(judgeId, applicantId)) {
        try {
          const title =
            targetType === "evaluation"
              ? "ملاحظة جديدة على تحكيمك"
              : "ملاحظة جديدة موجّهة إليك كمحكّم";
          let award = null;
          const awardIdHint =
            (applicationDoc && applicationDoc.awardId) || evaluationAwardId || null;
          if (awardIdHint) award = await findByIdLean(Award, awardIdHint);
          if (!award && targetType === "judge") {
            // بلا طلب صريح: استخرج جائزة أي تحكيم سابق لهذا المحكم لملء نوع الإشعار.
            searchAward: for (const entry of registry) {
              let judgeEvaluations = [];
              try {
                judgeEvaluations = await findLean(entry.Evaluation, { judgeId });
              } catch {
                judgeEvaluations = [];
              }
              for (const ev of judgeEvaluations || []) {
                if (ev.awardId) {
                  award = await findByIdLean(Award, ev.awardId);
                  if (award) break searchAward;
                }
                if (ev.application && entry.Application) {
                  const app = await findByIdLean(entry.Application, ev.application);
                  if (app && app.awardId) {
                    award = await findByIdLean(Award, app.awardId);
                    if (award) break searchAward;
                  }
                }
              }
            }
          }
          const prizeId = award && award.type ? String(award.type) : null;
          const sectorId = award && award.category ? String(award.category) : null;
          if (prizeId) {
            await sendNotification({
              userId: String(idOf(judgeId)),
              title,
              message: noteBody,
              notificationType: "judge_note",
              category: sectorId,
              type: prizeId,
              awardId: award ? String(award._id) : null,
              link: "",
            });
            judgeNotified = true;
            const judgeDoc = await findByIdLean(User, judgeId);
            if (judgeDoc && judgeDoc.email) {
              await sendNoteEmail({
                to: judgeDoc.email,
                subject: title,
                title,
                body: noteBody,
              });
            }
          }
        } catch (judgeNotifyErr) {
          console.error(
            "exceptions note judge notify failed:",
            judgeNotifyErr && judgeNotifyErr.message,
          );
        }
      }

      const creatorMap = await fetchUsersByIds([note.createdBy]);
      const targetLabel = await noteTargetLabel(note);
      return res.status(201).json({
        success: true,
        data: serializeNote(note, creatorMap, targetLabel),
        notified,
        judgeNotified,
        notifiedJudge: judgeNotified,
      });
    } catch (err) {
      return next(err);
    }
  };

  // تعديل ملاحظة: diff على مستوى الحقل في AuditLog (نص، جمهور/ظهور، إشعار، حالة).
  const updateNote = async (req, res, next) => {
    try {
      if (!isId(req.params.id)) return fail(res, 400, "INVALID_ID", "معرّف الملاحظة غير صالح", "id");
      const note = await findByIdLean(ApplicationNote, req.params.id);
      if (!note) return fail(res, 404, "NOTE_NOT_FOUND", "الملاحظة غير موجودة", "id");
      const body = req.body || {};
      const creatorMap = await fetchUsersByIds([note.createdBy]);
      const currentVisibility = visibilityOf(note, creatorMap);
      const reason = sanitizeReason(body.reason);

      let nextVisibility = currentVisibility;
      if (body.visibility !== undefined && body.visibility !== null && body.visibility !== "") {
        const rawVisibility = String(body.visibility).trim();
        if (!ALL_VISIBILITIES.includes(rawVisibility)) {
          return fail(res, 400, "INVALID_VISIBILITY", "جمهور الملاحظة يجب أن يكون متقدمًا أو محكمًا أو داخليًا فقط", "visibility");
        }
        nextVisibility = normalizeVisibility(rawVisibility);
      } else if (body.visibleToApplicant !== undefined && body.visibleToApplicant !== null) {
        nextVisibility = body.visibleToApplicant === true ? "applicant" : "internal";
      }

      let nextBody = typeof note.body === "string" ? note.body : "";
      if (body.body !== undefined) {
        nextBody = typeof body.body === "string" ? body.body.trim() : "";
        if (!nextBody) return fail(res, 400, "NOTE_BODY_REQUIRED", "نص الملاحظة مطلوب", "body");
        if (nextBody.length > 2000) return fail(res, 400, "NOTE_TOO_LONG", "الملاحظة يجب ألا تتجاوز 2000 حرف", "body");
      }

      const nextStatus =
        body.status !== undefined && body.status !== null && body.status !== ""
          ? String(body.status).trim()
          : note.status === "archived"
            ? "archived"
            : "active";
      if (!["active", "archived"].includes(nextStatus)) {
        return fail(res, 400, "INVALID_STATUS", "حالة الملاحظة يجب أن تكون نشطة أو مؤرشفة فقط", "status");
      }

      const proposed = {
        body: nextBody,
        visibility: nextVisibility,
        visibleToApplicant: nextVisibility === "applicant",
        notifyApplicant: body.notifyApplicant !== undefined ? body.notifyApplicant === true : note.notifyApplicant === true,
        notifyJudge: body.notifyJudge !== undefined ? body.notifyJudge === true : note.notifyJudge === true,
        status: nextStatus,
      };
      const current = {
        body: note.body,
        visibility: currentVisibility,
        visibleToApplicant: currentVisibility === "applicant",
        notifyApplicant: note.notifyApplicant === true,
        notifyJudge: note.notifyJudge === true,
        status: note.status === "archived" ? "archived" : "active",
      };
      const changes = [];
      for (const field of ["body", "visibility", "notifyApplicant", "notifyJudge", "status"]) {
        if (current[field] !== proposed[field]) changes.push({ field, before: current[field], after: proposed[field] });
      }
      if (current.visibleToApplicant !== proposed.visibleToApplicant) {
        changes.push({ field: "visibleToApplicant", before: current.visibleToApplicant, after: proposed.visibleToApplicant });
      }

      if (changes.length > 0) {
        await ApplicationNote.updateOne({ _id: note._id }, { $set: proposed });
        await writeAudit(
          req,
          changes.map((change) => ({
            entityType: "note",
            entityId: note._id,
            field: change.field,
            before: change.before,
            after: change.after,
            reason,
          })),
        );
      }
      const updated = (await findByIdLean(ApplicationNote, note._id)) || { ...note, ...proposed };
      return res.status(200).json({
        success: true,
        data: serializeNote(updated, creatorMap, await noteTargetLabel(updated)),
        changes: changes.length,
      });
    } catch (err) {
      return next(err);
    }
  };

  // حذف ملاحظة = أرشفة (status=archived) مع صف تدقيق على مستوى الحقل.
  const deleteNote = async (req, res, next) => {
    try {
      if (!isId(req.params.id)) return fail(res, 400, "INVALID_ID", "معرّف الملاحظة غير صالح", "id");
      const note = await findByIdLean(ApplicationNote, req.params.id);
      if (!note) return fail(res, 404, "NOTE_NOT_FOUND", "الملاحظة غير موجودة", "id");
      const creatorMap = await fetchUsersByIds([note.createdBy]);
      if (note.status !== "archived") {
        await ApplicationNote.updateOne({ _id: note._id }, { $set: { status: "archived" } });
        await writeAudit(req, [
          {
            entityType: "note",
            entityId: note._id,
            field: "status",
            before: "active",
            after: "archived",
            reason: sanitizeReason((req.body && req.body.reason) || req.query.reason),
          },
        ]);
      }
      const updated = (await findByIdLean(ApplicationNote, note._id)) || { ...note, status: "archived" };
      return res.status(200).json({
        success: true,
        data: serializeNote(updated, creatorMap, await noteTargetLabel(updated)),
      });
    } catch (err) {
      return next(err);
    }
  };

  // بحث نصي في الملاحظات: نص الملاحظة أو اسم المحكم (هدف/صاحب تحكيم) أو كود الطلب.
  const filterNotesBySearch = async (notes, search) => {
    if (!search) return notes || [];
    const lower = search.toLowerCase();
    const pattern = new RegExp(escapeRegExp(search), "i");
    let matchedUserIds = new Set();
    try {
      const matched = await findLean(User, {
        $or: [{ fullName: pattern }, { email: pattern }],
      });
      matchedUserIds = new Set((matched || []).map((u) => String(u._id)));
    } catch {
      matchedUserIds = new Set();
    }
    const filtered = [];
    for (const note of notes || []) {
      let matches = String(note.body || "").toLowerCase().includes(lower);
      if (
        !matches &&
        note.targetType === "judge" &&
        matchedUserIds.has(String(idOf(note.targetId)))
      ) {
        matches = true;
      }
      if (!matches && note.targetType === "evaluation") {
        let resolved = null;
        try {
          resolved = await resolveEvaluation(note.targetId);
        } catch {
          resolved = null;
        }
        if (
          resolved &&
          (matchedUserIds.has(String(idOf(resolved.evaluation.judgeId))) ||
            matchedUserIds.has(String(idOf(resolved.evaluation.applicantId))))
        ) {
          matches = true;
        }
      }
      // اسم صاحب السجل (المتقدم) بحثًا أيضًا للملاحظات على الطلبات.
      if (!matches && note.applicant && matchedUserIds.has(String(idOf(note.applicant)))) {
        matches = true;
      }
      if (!matches && note.targetType === "application") {
        let resolvedAppByOwner = null;
        try {
          resolvedAppByOwner = await resolveApplication(note.targetId);
        } catch {
          resolvedAppByOwner = null;
        }
        if (
          resolvedAppByOwner &&
          matchedUserIds.has(String(idOf(resolvedAppByOwner.application.applicantId)))
        ) {
          matches = true;
        }
      }
      if (!matches) {
        const appId = note.application
          ? String(idOf(note.application))
          : note.targetType === "application"
            ? String(idOf(note.targetId))
            : null;
        if (appId) {
          let resolvedApp = null;
          try {
            resolvedApp = await resolveApplication(appId);
          } catch {
            resolvedApp = null;
          }
          if (
            resolvedApp &&
            resolvedApp.application.referenceCode &&
            String(resolvedApp.application.referenceCode).toLowerCase().includes(lower)
          ) {
            matches = true;
          }
        }
      }
      if (matches) filtered.push(note);
    }
    return filtered;
  };

  const parseBoolQuery = (raw) => {
    if (raw === undefined || raw === null) return null;
    const text = String(raw).trim().toLowerCase();
    if (text === "" || text === "all") return null;
    if (text === "true" || text === "1") return true;
    if (text === "false" || text === "0") return false;
    return null;
  };

  const listNotes = async (req, res, next) => {
    try {
      const range = parseDateRange(res, req.query);
      if (!range) return undefined;
      const filter = {};
      const targetTypes = splitComma(req.query.targetType);
      if (targetTypes.length) filter.targetType = inFilter(targetTypes);
      if (req.query.targetId) filter.targetId = String(req.query.targetId);
      if (req.query.application) filter.application = String(req.query.application);
      let notes = await findLean(ApplicationNote, filter);
      // المؤرشفة مستبعدة افتراضيًا؛ status=archived|active للتصريح بها صراحة.
      const statusFilter =
        req.query.status !== undefined && req.query.status !== "" ? String(req.query.status).trim() : null;
      if (statusFilter !== null && !["active", "archived"].includes(statusFilter)) {
        return fail(res, 400, "INVALID_STATUS", "حالة الملاحظة يجب أن تكون نشطة أو مؤرشفة فقط", "status");
      }
      notes = (notes || []).filter((n) => {
        const noteStatus = n.status === "archived" ? "archived" : "active";
        return noteStatus === (statusFilter || "active");
      });
      // from/to يفلتران على createdAt فقط.
      notes = notes.filter((n) => inDateRange(n.createdAt, range));
      const search = String(req.query.search || req.query.q || "").trim();
      if (search) notes = await filterNotesBySearch(notes, search);
      const visibilityValues =
        req.query.visibility !== undefined && req.query.visibility !== ""
          ? splitComma(req.query.visibility).map(normalizeVisibility)
          : [];
      if (visibilityValues.some((v) => !VISIBILITIES.includes(v))) {
        return fail(res, 400, "INVALID_VISIBILITY", "جمهور الملاحظة يجب أن يكون متقدمًا أو محكمًا أو داخليًا فقط", "visibility");
      }
      const visibleFilter = parseBoolQuery(req.query.visibleToApplicant);
      if (visibilityValues.length || visibleFilter !== null) {
        const creatorMapAll = await fetchUsersByIds(notes.map((n) => n.createdBy));
        if (visibilityValues.length) {
          notes = notes.filter((n) => visibilityValues.includes(visibilityOf(n, creatorMapAll)));
        }
        if (visibleFilter !== null) {
          notes = notes.filter(
            (n) => (visibilityOf(n, creatorMapAll) === "applicant") === visibleFilter,
          );
        }
      }
      const notifyFilter = parseBoolQuery(req.query.notifyApplicant);
      if (notifyFilter !== null) {
        notes = notes.filter((n) => (n.notifyApplicant === true) === notifyFilter);
      }
      const noteSortDir = sortDirectionOf(req.query);
      notes = [...notes].sort(
        (a, b) => noteSortDir * (new Date(a.createdAt || 0) - new Date(b.createdAt || 0)),
      );
      const total = notes.length;
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
      const paged = notes.slice((page - 1) * limit, page * limit);
      const creatorMap = await fetchUsersByIds(paged.map((n) => n.createdBy));
      const labels = new Map();
      for (const note of paged) labels.set(String(note._id), await noteTargetLabel(note));
      return res.status(200).json({
        success: true,
        data: paged.map((note) => serializeNote(note, creatorMap, labels.get(String(note._id)))),
        total,
        page,
        pages: Math.max(1, Math.ceil(total / limit)),
      });
    } catch (err) {
      return next(err);
    }
  };

  // ملاحظات المحكم: ما استهدف حسابه كمحكم وما استهدف تحكيماتِه هو.
  const listJudgeNotes = async (req, res, next) => {
    try {
      const userId = req.user && (req.user._id || req.user.id);
      if (!userId) return fail(res, 401, "UNAUTHENTICATED", "يجب تسجيل الدخول أولًا");
      const range = parseDateRange(res, req.query);
      if (!range) return undefined;
      const ownEvaluationIds = new Set();
      for (const entry of registry) {
        let rows = [];
        try {
          rows = await findLean(entry.Evaluation, { judgeId: userId });
        } catch {
          rows = [];
        }
        for (const row of rows || []) ownEvaluationIds.add(String(row._id));
      }
      const allNotes = await findLean(ApplicationNote, {});
      const targeted = (allNotes || []).filter(
        (n) =>
          (n.targetType === "judge" && sameId(n.targetId, userId)) ||
          (n.targetType === "evaluation" && ownEvaluationIds.has(String(idOf(n.targetId)))),
      );
      const creatorMap = await fetchUsersByIds(targeted.map((n) => n.createdBy));
      // جمهور المحكم فقط: لا ملاحظات المتقدم ولا الداخلية تصل له.
      let notes = targeted.filter((n) => visibilityOf(n, creatorMap) === "judge");
      notes = notes.filter((n) => inDateRange(n.createdAt, range));
      notes = [...notes].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      const data = [];
      for (const note of notes) {
        data.push(serializeNote(note, creatorMap, await noteTargetLabel(note)));
      }
      return res.status(200).json({
        success: true,
        data,
        total: data.length,
      });
    } catch (err) {
      return next(err);
    }
  };

  const listApplicantNotes = async (req, res, next) => {
    // نفس المسار يخدم المحكم بملاحظاته الخاصة عند دخوله بتوكن محكم.
    if (req.user && req.user.role === "judge") return listJudgeNotes(req, res, next);
    try {
      const userId = req.user && (req.user._id || req.user.id);
      if (!userId) return fail(res, 401, "UNAUTHENTICATED", "يجب تسجيل الدخول أولًا");
      let notes = await findLean(ApplicationNote, { applicant: userId });
      const creatorMap = await fetchUsersByIds((notes || []).map((n) => n.createdBy));
      // جمهور المتقدم فقط — visibility هو المصدر، وvisibleToApplicant مشتق منه.
      notes = (notes || []).filter((n) => visibilityOf(n, creatorMap) === "applicant");
      notes = [...notes].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      return res.status(200).json({
        success: true,
        data: notes.map((note) => serializeNote(note, creatorMap)),
        total: notes.length,
      });
    } catch (err) {
      return next(err);
    }
  };

  // ── التاريخ والاسترجاع
  const getHistory = async (req, res, next) => {
    try {
      const { entityType, entityId } = req.params;
      if (!ENTITY_TYPES.includes(entityType)) {
        return fail(res, 400, "INVALID_ENTITY_TYPE", "نوع السجل غير صالح", "entityType");
      }
      if (!isId(entityId)) return fail(res, 400, "INVALID_ID", "معرّف السجل غير صالح", "entityId");
      const data = await historyFor(entityType, entityId);
      return res.status(200).json({
        success: true,
        data,
        movements: groupAuditRows(data),
        total: data.length,
      });
    } catch (err) {
      return next(err);
    }
  };

  const getRecentHistory = async (req, res, next) => {
    try {
      const entityType = String(req.query.entityType || "").trim();
      if (entityType && !ENTITY_TYPES.includes(entityType)) {
        return fail(res, 400, "INVALID_ENTITY_TYPE", "نوع السجل غير صالح", "entityType");
      }
      const filter = !entityType
        ? {}
        : entityType === "lock" || entityType === "eligibility"
          ? { entityType: { $in: ["eligibility", "lock"] } }
          : { entityType };
      let rows = await findLean(AuditLog, filter);
      rows = [...rows].sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));
      const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));
      const data = await serializeAuditRows(rows.slice(0, limit));
      return res.status(200).json({ success: true, data, total: rows.length });
    } catch (err) {
      return next(err);
    }
  };

  const restoreUnsafe = (res, message) =>
    fail(res, 400, "RESTORE_NOT_SAFE", message, "field", "لا يمكن استرجاع هذا الحقل بأمان الآن.");

  const restoreLockField = async (req, res, audit) => {
    const storageField = LEGACY_LOCK_FIELD_ALIASES[audit.field] || audit.field;
    if (
      audit.field === "created" ||
      audit.field === "active" ||
      !ELIGIBILITY_FIELDS.includes(storageField)
    ) {
      return restoreUnsafe(res, "لا يمكن استرجاع هذا الحقل على مستند محذوف أو منشأ");
    }
    const lock = await findByIdLean(Eligibility, audit.entityId);
    if (!lock || lock.active === false) {
      return restoreUnsafe(res, "المستند محذوف ولا يمكن استرجاع أي حقل منه");
    }
    const beforeValue = audit.before;
    const currentByStorage = {
      userId: docUserId(lock),
      prizeId: docPrizeId(lock),
      sectorId: docSectorId(lock),
    };
    const currentValue = (currentByStorage[storageField] ?? lock[storageField]) ?? null;
    const isIdField = ["userId", "prizeId", "sectorId"].includes(storageField);
    const equal = isIdField
      ? sameId(currentValue, beforeValue)
      : storageField === "openedEarlyFrom"
        ? String(currentValue ? new Date(currentValue).toISOString() : "") ===
          String(beforeValue ? new Date(beforeValue).toISOString() : "")
        : storageField === "startYear" || storageField === "releaseYear"
          ? Number(currentValue) === Number(beforeValue)
          : String(currentValue ?? "") === String(beforeValue ?? "");
    if (equal) {
      return res.status(200).json({
        success: true,
        data: await serializeLockWithLastChange(lock, await lockMapsFor([lock])),
        restored: false,
      });
    }
    // المرور بنفس مسار التحديث الأصلي: فحص الثلاثي والتكرار قبل التطبيق
    const proposed = {
      userId: storageField === "userId" ? beforeValue : String(idOf(docUserId(lock))),
      prizeId: storageField === "prizeId" ? beforeValue : String(idOf(docPrizeId(lock))),
      sectorId: storageField === "sectorId" ? beforeValue : String(idOf(docSectorId(lock))),
    };
    const trioTouched = ["userId", "prizeId", "sectorId"].includes(storageField);
    if (trioTouched && !(await validateLockTrio(res, proposed))) return undefined;
    if (storageField === "startYear" || storageField === "releaseYear") {
      const years = validateLockYears(
        res,
        storageField === "startYear" ? beforeValue : lock.startYear,
        storageField === "releaseYear" ? beforeValue : lock.releaseYear,
      );
      if (!years) return undefined;
    }
    if (trioTouched) {
      const duplicate = await findDuplicateActiveLock({ ...proposed, excludeId: lock._id });
      if (duplicate) {
        return fail(res, 409, "ELIGIBILITY_ALREADY_EXISTS", "يوجد مستند أهلية نشط بالفعل على هذا المتقدم في هذه الجائزة والقطاع", "applicant");
      }
    }
    const { actor } = actorOf(req);
    const afterValue =
      storageField === "openedEarlyFrom" && beforeValue ? new Date(beforeValue) : beforeValue;
    const set = { [storageField]: afterValue, updatedBy: actor };
    if (storageField === "releaseYear") set.nextEligibleYear = Number(beforeValue);
    if (storageField === "startYear") set.lastParticipationYear = Number(beforeValue);
    await Eligibility.updateOne({ _id: lock._id }, { $set: set });
    const reason = sanitizeReason(req.body && req.body.reason);
    const [restoredAudit] = await writeAudit(req, [
      {
        entityType: "eligibility",
        entityId: lock._id,
        field: storageField,
        before: currentValue,
        after: afterValue,
        reason,
      },
    ]);
    const updated = (await findByIdLean(Eligibility, lock._id)) || lock;
    return res.status(200).json({
      success: true,
      data: await serializeLockWithLastChange(updated, await lockMapsFor([updated])),
      restoredAudit: restoredAudit || null,
      restored: true,
    });
  };
  const restoreEligibilityField = restoreLockField;

  const restoreEvaluationField = async (req, res, audit) => {
    if (audit.field === "created") {
      return restoreUnsafe(res, "لا يمكن استرجاع إنشاء سجل");
    }
    const resolved = await resolveEvaluation(audit.entityId);
    if (!resolved) return restoreUnsafe(res, "التحكيم غير موجود ولا يمكن الاسترجاع");
    const { entry, evaluation } = resolved;
    const reason = sanitizeReason(req.body && req.body.reason);

    if (audit.field === "verdict" || audit.field === "statusOfJudgment") {
      if (!JUDGMENT_STATUSES.includes(audit.before)) {
        return restoreUnsafe(res, "قيمة حالة الحكم السابقة غير صالحة للاسترجاع");
      }
      const currentValue = evaluation.statusOfJudgment || null;
      if (currentValue === audit.before) {
        const fresh = await resolveEvaluation(evaluation._id);
        return res.status(200).json({
          success: true,
          data: await buildEvaluationDetail(fresh || resolved),
          restoredAudit: null,
          restored: false,
        });
      }
      await entry.Evaluation.updateOne(
        { _id: evaluation._id },
        { $set: { statusOfJudgment: audit.before } },
      );
      const [restoredAudit] = await writeAudit(req, [
        {
          entityType: "evaluation",
          entityId: evaluation._id,
          field: "statusOfJudgment",
          before: currentValue,
          after: audit.before,
          reason,
        },
      ]);
      if (evaluation.application) {
        await refreshApplicationScores(entry, evaluation.application).catch(() => {});
      }
      const fresh = await resolveEvaluation(evaluation._id);
      return res.status(200).json({
        success: true,
        data: await buildEvaluationDetail(fresh || resolved),
        restoredAudit: restoredAudit || null,
        restored: true,
      });
    }

    if (audit.field === "judgingStatus" || audit.field === "lockedByJudgeAt") {
      const application =
        (entry.Application && (await findByIdLean(entry.Application, evaluation.application))) || null;
      if (!application) return restoreUnsafe(res, "طلب التحكيم غير موجود ولا يمكن الاسترجاع");
      let changes = [];
      if (audit.field === "judgingStatus") {
        if (!JUDGING_STATUSES.includes(audit.before)) {
          return restoreUnsafe(res, "قيمة حالة التحكيم السابقة غير صالحة للاسترجاع");
        }
        changes = await applyJudgingStatus({
          entry,
          evaluation,
          application,
          judgingStatus: audit.before,
          reason,
          req,
        });
      } else {
        const before = evaluation.lockedByJudgeAt
          ? new Date(evaluation.lockedByJudgeAt).toISOString()
          : null;
        const afterValue = audit.before ? new Date(audit.before) : null;
        await entry.Evaluation.updateOne(
          { _id: evaluation._id },
          { $set: { lockedByJudgeAt: afterValue } },
        );
        changes = [{ field: "lockedByJudgeAt", before, after: audit.before ?? null }];
      }
      const [restoredAudit] = await writeAudit(
        req,
        changes.map((change) => ({
          entityType: "evaluation",
          entityId: evaluation._id,
          field: change.field,
          before: change.before,
          after: change.after,
          reason,
        })),
      );
      await refreshApplicationScores(entry, application._id).catch(() => {});
      const fresh = await resolveEvaluation(evaluation._id);
      return res.status(200).json({
        success: true,
        data: await buildEvaluationDetail(fresh || resolved),
        restoredAudit: restoredAudit || null,
        restored: changes.length > 0,
      });
    }

    if (!String(audit.field).startsWith("evaluation.")) {
      return restoreUnsafe(res, "حقل غير قابل للاسترجاع");
    }
    const relative = String(audit.field).slice("evaluation.".length);
    const { leaves, rows } = buildMaxMap(entry.Evaluation);
    const current = evaluation.evaluation || {};
    let payload = {};
    const researchMatch = relative.match(/^(researchScores|councilApproved)\.([^.]+)\.(.+)$/);
    if (researchMatch) {
      const [, arrayKey, researchId, leaf] = researchMatch;
      const rowMaxes = rows[arrayKey] || {};
      if (!RESEARCH_ROW_LEAVES.includes(leaf) && leaf !== "note") {
        return restoreUnsafe(res, `المعيار «${leaf}» لم يعد موجودًا في هذا التحكيم`);
      }
      if (leaf !== "note" && rowMaxes[leaf] === undefined) {
        return restoreUnsafe(res, `المعيار «${leaf}» لم يعد موجودًا في هذا التحكيم`);
      }
      const exists = (current[arrayKey] || []).some((row) => sameId(row.researchId, researchId));
      if (!exists) return restoreUnsafe(res, "صف البحث لم يعد موجودًا في هذا التحكيم");
      payload = { [arrayKey]: [{ researchId, [leaf]: audit.before }] };
    } else {
      if (leaves[relative] === undefined) {
        return restoreUnsafe(res, `المعيار «${labelFor(entry.scoring, relative)}» لم يعد موجودًا في هذا التحكيم`);
      }
      const parts = relative.split(".");
      payload =
        parts.length === 1
          ? { [parts[0]]: audit.before }
          : { [parts[0]]: { [parts[1]]: audit.before } };
    }

    let computed;
    try {
      computed = validateAndRecompute(current, payload, entry);
    } catch (err) {
      if (err && err.status === 400) return restoreUnsafe(res, err.message);
      throw err;
    }
    if (computed.changes.length > 0) {
      await entry.Evaluation.updateOne(
        { _id: evaluation._id },
        { $set: { evaluation: computed.next } },
      );
    }
    const [restoredAudit] = await writeAudit(
      req,
      computed.changes.map((change) => ({
        entityType: "evaluation",
        entityId: evaluation._id,
        field: change.field,
        before: change.before,
        after: change.after,
        reason,
      })),
    );
    const applicationId = evaluation.application;
    if (applicationId) await refreshApplicationScores(entry, applicationId).catch(() => {});
    const fresh = await resolveEvaluation(evaluation._id);
    return res.status(200).json({
      success: true,
      data: await buildEvaluationDetail(fresh || resolved),
      restoredAudit: restoredAudit || null,
      restored: computed.changes.length > 0,
    });
  };

  // استرجاع أي حقل ملاحظة اتغيّر (نص، جمهور/ظهور، إشعار، حالة) من سجل التدقيق.
  const restoreNoteVisibility = async (req, res, audit) => {
    const RESTORABLE = ["body", "visibility", "visibleToApplicant", "notifyApplicant", "notifyJudge", "status"];
    if (!RESTORABLE.includes(audit.field)) {
      return restoreUnsafe(res, "لا يمكن استرجاع هذا الحقل على ملاحظة");
    }
    const note = await findByIdLean(ApplicationNote, audit.entityId);
    if (!note) return restoreUnsafe(res, "الملاحظة غير موجودة ولا يمكن الاسترجاع");
    const creatorMap = await fetchUsersByIds([note.createdBy]);
    const currentVisibility = visibilityOf(note, creatorMap);
    const currentValues = {
      body: note.body,
      visibility: currentVisibility,
      visibleToApplicant: currentVisibility === "applicant",
      notifyApplicant: note.notifyApplicant === true,
      notifyJudge: note.notifyJudge === true,
      status: note.status === "archived" ? "archived" : "active",
    };
    let targetValue = audit.before;
    if (audit.field === "visibility") {
      if (!ALL_VISIBILITIES.includes(targetValue)) {
        return restoreUnsafe(res, "قيمة جمهور الملاحظة السابقة غير صالحة للاسترجاع");
      }
      targetValue = normalizeVisibility(targetValue);
    }
    if (audit.field === "status" && !["active", "archived"].includes(targetValue)) {
      return restoreUnsafe(res, "قيمة حالة الملاحظة السابقة غير صالحة للاسترجاع");
    }
    const current = currentValues[audit.field] ?? null;
    if (current === targetValue) {
      return res.status(200).json({
        success: true,
        data: serializeNote(note, creatorMap, await noteTargetLabel(note)),
        restoredAudit: null,
        restored: false,
      });
    }
    const set = { [audit.field]: targetValue };
    if (audit.field === "visibility") set.visibleToApplicant = targetValue === "applicant";
    if (audit.field === "visibleToApplicant") set.visibility = targetValue === true ? "applicant" : "internal";
    await ApplicationNote.updateOne({ _id: note._id }, { $set: set });
    const reason = sanitizeReason(req.body && req.body.reason);
    const [restoredAudit] = await writeAudit(req, [
      {
        entityType: "note",
        entityId: note._id,
        field: audit.field,
        before: current,
        after: targetValue,
        reason,
      },
    ]);
    const updated = (await findByIdLean(ApplicationNote, note._id)) || { ...note, ...set };
    return res.status(200).json({
      success: true,
      data: serializeNote(updated, creatorMap, await noteTargetLabel(updated)),
      restoredAudit: restoredAudit || null,
      restored: true,
    });
  };

  const restoreHistory = async (req, res, next) => {
    try {
      if (!isId(req.params.id)) return fail(res, 400, "INVALID_ID", "معرّف سجل التاريخ غير صالح", "id");
      const audit = await findByIdLean(AuditLog, req.params.id);
      if (!audit) return fail(res, 404, "HISTORY_NOT_FOUND", "سجل التاريخ غير موجود", "id");
      if (audit.entityType === "lock" || audit.entityType === "eligibility") {
        return restoreLockField(req, res, audit);
      }
      if (audit.entityType === "evaluation") return restoreEvaluationField(req, res, audit);
      if (audit.entityType === "application") {
        return restoreUnsafe(res, "لا يمكن استرجاع حقل طلب من السجل مباشرة");
      }
      if (audit.entityType === "note") return restoreNoteVisibility(req, res, audit);
      return restoreUnsafe(res, "الملاحظات سجلات ثابتة ولا يمكن استرجاعها");
    } catch (err) {
      return next(err);
    }
  };

  // الأعداد من نفس مسارات القوائم وبنفس فلاترها (from/to وغيرها) حتى لا تخالف
  // أرقام الهيرو الجداول المفلترة؛ وعدد الطلبات من الريجستري الفعلي لا من سجل التدقيق.
  const getCounts = async (req, res, next) => {
    try {
      const query = req.query || {};
      const pick = (keys) => {
        const out = {};
        for (const key of keys) {
          if (query[key] !== undefined) out[key] = query[key];
        }
        return out;
      };
      const countViaList = async (handler, subset) => {
        const fakeRes = {
          statusCode: 200,
          body: null,
          status(code) {
            this.statusCode = code;
            return this;
          },
          json(payload) {
            this.body = payload;
            return this;
          },
        };
        let nextErr = null;
        await handler(
          {
            query: { ...subset, page: 1, limit: 1 },
            params: {},
            body: {},
            user: req.user,
          },
          fakeRes,
          (err) => {
            nextErr = err;
          },
        );
        if (nextErr) throw nextErr;
        if (!fakeRes.body || fakeRes.body.success === false) {
          const err = new Error("counts list failed");
          err.statusCode = fakeRes.statusCode;
          err.payload = fakeRes.body;
          throw err;
        }
        return fakeRes.body.total || 0;
      };

      const locksQuery = pick([
        "from", "to", "search", "q", "prize", "prizeId", "sector", "sectorId",
        "releaseYear", "startYear",
      ]);
      const evaluationsQuery = pick([
        "from", "to", "search", "q", "prize", "prizeId", "sector", "sectorId", "judge", "judgeId",
      ]);
      const notesQuery = pick([
        "from", "to", "search", "q", "targetType", "targetId", "application", "status",
      ]);
      const applicationsQuery = pick([
        "from", "to", "search", "q", "prize", "prizeId", "sector", "sectorId",
      ]);

      let locks;
      let evaluations;
      let notes;
      let applications;
      let byState;
      try {
        locks = await countViaList(listLocks, { ...locksQuery, active: pick(["active"]).active ?? "all" });
        evaluations = await countViaList(listEvaluations, {
          ...evaluationsQuery,
          judgingStatus: pick(["judgingStatus"]).judgingStatus,
          statusOfJudgment: pick(["statusOfJudgment", "verdict"]).statusOfJudgment ?? pick(["verdict"]).verdict,
        });
        notes = await countViaList(listNotes, {
          ...notesQuery,
          visibility: pick(["visibility"]).visibility,
          visibleToApplicant: pick(["visibleToApplicant"]).visibleToApplicant,
          notifyApplicant: pick(["notifyApplicant"]).notifyApplicant,
        });
        applications = await countViaList(listApplications, {
          ...applicationsQuery,
          status: pick(["status"]).status,
        });

        // أعداد لكل حالة لكل نوع في نفس الرد — تُستخدم في كروت الأرقام،
        // وبنفس فلاتر القوائم أعلاه حتى لا تخالف أرقام الكروت الجداول.
        const [locksActive, locksInactive] = await Promise.all([
          countViaList(listLocks, { ...locksQuery, active: "true" }),
          countViaList(listLocks, { ...locksQuery, active: "false" }),
        ]);
        const [evalNotStarted, evalStarted, evalFinished] = await Promise.all([
          countViaList(listEvaluations, { ...evaluationsQuery, judgingStatus: "not_started" }),
          countViaList(listEvaluations, { ...evaluationsQuery, judgingStatus: "started" }),
          countViaList(listEvaluations, { ...evaluationsQuery, judgingStatus: "finished" }),
        ]);
        const [notesVisible, notesHidden] = await Promise.all([
          countViaList(listNotes, { ...notesQuery, visibleToApplicant: "true" }),
          countViaList(listNotes, { ...notesQuery, visibleToApplicant: "false" }),
        ]);
        const applicationStatuses = [
          "draft", "pending", "under_review", "evaluated", "grievance", "grievance_editing", "finished",
        ];
        const applicationStateCounts = {};
        for (const status of applicationStatuses) {
          applicationStateCounts[status] = await countViaList(listApplications, {
            ...applicationsQuery,
            status,
          });
        }
        byState = {
          locks: { total: locks, active: locksActive, inactive: locksInactive },
          eligibility: { total: locks, active: locksActive, inactive: locksInactive },
          evaluations: {
            total: evaluations,
            not_started: evalNotStarted,
            started: evalStarted,
            finished: evalFinished,
            pending: evalStarted + evalNotStarted,
          },
          notes: { total: notes, visible: notesVisible, hidden: notesHidden },
          applications: { total: applications, ...applicationStateCounts },
        };
      } catch (countErr) {
        if (countErr && countErr.payload) {
          return res.status(countErr.statusCode || 400).json(countErr.payload);
        }
        throw countErr;
      }

      return res.status(200).json({
        success: true,
        data: { locks, eligibility: locks, evaluations, notes, applications, byState },
      });
    } catch (err) {
      return next(err);
    }
  };

  return {
    listEligibility,
    listLocks,
    listLockCandidates,
    getLockCandidates: listLockCandidates,
    listCandidates: listLockCandidates,
    candidates: listLockCandidates,
    getEligibility,
    getLock,
    createEligibility,
    createLock,
    updateEligibility,
    updateLock,
    deleteEligibility,
    deleteLock,
    listApplications,
    listEvaluations,
    getEvaluation,
    updateEvaluation,
    createNote,
    updateNote,
    deleteNote,
    listNotes,
    listJudgeNotes,
    listApplicantNotes,
    getHistory,
    getRecentHistory,
    restoreHistory,
    getCounts,
  };
};

module.exports = { createExceptionsController };
