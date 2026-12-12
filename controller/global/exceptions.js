// متحكمات مشترك: createExceptionsController — قفل الخمس سنين الاستثنائي، تعديل درجات التحكيم وحالة التحكيم، الملاحظات، التاريخ والاسترجاع.
// كل التعديلات (admin/supervisor) تكتب AuditLog لكل حقل متغير مع السبب الاختياري والفاعل ودوره.
const mongoose = require("mongoose");

const ExceptionLockModel = require("../../models/global/ExceptionLock");
const AuditLogModel = require("../../models/global/AuditLog");
const ApplicationNoteModel = require("../../models/global/ApplicationNote");
const UserModel = require("../../models/global/User");
const PrizeModel = require("../../models/global/Prize");
const CategoryModel = require("../../models/global/Category");
const AwardModel = require("../../models/global/Award");
const ScientificApplicationModel = require("../../models/scientificPublishing/Application");
const {
  getRegistry,
  buildGroups,
  buildMaxMap,
  validateAndRecompute,
  labelFor,
} = require("../../services/exceptionEvaluationService");
const { SCIENTIFIC_PUBLISHING_TITLE } = require("../../services/eligibilityService");

const LOCK_FIELDS = ["applicant", "prize", "sector", "startYear", "releaseYear", "openedEarlyFrom"];
const JUDGING_STATUSES = ["not_started", "started", "finished"];
const EXCLUDED_JUDGMENT_STATUSES = ["مرفوض", "مستبدل"];
const ENTITY_TYPES = ["lock", "evaluation", "note"];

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

const sanitizeReason = (value) =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, 2000) : null;

const valueForAudit = (value) => {
  if (value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === "object" && value._id) return String(value._id);
  return value;
};

const fail = (res, statusCode, code, message, field = "", hint = "") =>
  res.status(statusCode).json({
    success: false,
    code,
    message,
    field,
    hint,
    errors: [{ code, field, message, hint }],
  });

const createExceptionsController = (deps = {}) => {
  const ExceptionLock = deps.ExceptionLock || ExceptionLockModel;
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

  const actorOf = (req) => ({
    actor: req.user && (req.user._id || req.user.id),
    actorRole: req.user && req.user.role,
  });

  const writeAudit = async (req, rows) => {
    if (!rows || rows.length === 0) return [];
    const { actor, actorRole } = actorOf(req);
    const at = nowFn();
    const docs = rows.map((row) => ({
      entityType: row.entityType,
      entityId: row.entityId,
      field: row.field,
      before: valueForAudit(row.before),
      after: valueForAudit(row.after),
      reason: sanitizeReason(row.reason),
      actor,
      actorRole,
      at,
    }));
    const created = await AuditLog.create(docs);
    return Array.isArray(created) ? created : [created];
  };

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

  // ── القفل الاستثنائي ──────────────────────────────────────────────
  const serializeLock = (lock, maps) => {
    if (!lock) return null;
    return {
      _id: String(lock._id),
      applicant: pickUser(maps.users, lock.applicant),
      prize: maps.prizes.get(String(idOf(lock.prize))) || { _id: String(idOf(lock.prize) || ""), title: null },
      sector: maps.sectors.get(String(idOf(lock.sector))) || { _id: String(idOf(lock.sector) || ""), title: null },
      startYear: lock.startYear,
      releaseYear: lock.releaseYear,
      openedEarlyFrom: lock.openedEarlyFrom || null,
      active: lock.active !== false,
      createdBy: lock.createdBy ? pickUser(maps.users, lock.createdBy) : null,
      updatedBy: lock.updatedBy ? pickUser(maps.users, lock.updatedBy) : null,
      createdAt: lock.createdAt || null,
      updatedAt: lock.updatedAt || null,
    };
  };

  const lockMapsFor = async (locks) => {
    const users = await fetchUsersByIds([
      ...(locks || []).map((l) => l.applicant),
      ...(locks || []).map((l) => l.createdBy),
      ...(locks || []).map((l) => l.updatedBy),
    ]);
    const prizes = await fetchTitles(Prize, (locks || []).map((l) => idOf(l.prize)));
    const sectors = await fetchTitles(Category, (locks || []).map((l) => idOf(l.sector)));
    const prizeTitleMap = new Map([...prizes].map(([k, v]) => [k, { _id: k, title: v.title }]));
    const sectorTitleMap = new Map([...sectors].map(([k, v]) => [k, { _id: k, title: v.title }]));
    return { users, prizes: prizeTitleMap, sectors: sectorTitleMap };
  };

  const validateLockTrio = async (res, { applicant, prize, sector }) => {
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
    if (value === undefined || value === null || value === "") return { openedEarlyFrom: null };
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      fail(res, 400, "INVALID_DATE", "تاريخ الفتح المبكر غير صالح", "openedEarlyFrom");
      return null;
    }
    return { openedEarlyFrom: date };
  };

  const findDuplicateActiveLock = async ({ applicant, prize, sector, excludeId = null }) => {
    const existing = await findOneLean(ExceptionLock, {
      applicant,
      prize,
      sector,
      active: true,
    });
    if (!existing) return null;
    if (excludeId && sameId(existing._id, excludeId)) return null;
    return existing;
  };

  const lockSnapshot = (lock) => ({
    applicant: String(idOf(lock.applicant)),
    prize: String(idOf(lock.prize)),
    sector: String(idOf(lock.sector)),
    startYear: lock.startYear,
    releaseYear: lock.releaseYear,
    openedEarlyFrom: lock.openedEarlyFrom ? new Date(lock.openedEarlyFrom).toISOString() : null,
    active: lock.active !== false,
  });

  const listLocks = async (req, res, next) => {
    try {
      const search = String(req.query.search || req.query.q || "").trim();
      const prizeFilter = req.query.prize || req.query.prizeId || "";
      const sectorFilter = req.query.sector || req.query.sectorId || "";
      const activeParam = String(req.query.active || "true");

      let applicantIds = null;
      if (search) {
        const pattern = new RegExp(escapeRegExp(search), "i");
        const matched = await findLean(User, {
          $or: [{ fullName: pattern }, { email: pattern }],
        });
        applicantIds = new Set((matched || []).map((u) => String(u._id)));
        if (applicantIds.size === 0) {
          return res.status(200).json({ success: true, data: [], total: 0, page: 1, pages: 1 });
        }
      }

      const filter = {};
      if (activeParam !== "all") filter.active = activeParam === "false" ? false : true;
      if (prizeFilter) filter.prize = prizeFilter;
      if (sectorFilter) filter.sector = sectorFilter;

      let locks = await findLean(ExceptionLock, filter);
      if (applicantIds) locks = locks.filter((l) => applicantIds.has(String(idOf(l.applicant))));
      locks = [...locks].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

      const total = locks.length;
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
      const paged = locks.slice((page - 1) * limit, page * limit);
      const maps = await lockMapsFor(paged);
      return res.status(200).json({
        success: true,
        data: paged.map((lock) => serializeLock(lock, maps)),
        total,
        page,
        pages: Math.max(1, Math.ceil(total / limit)),
      });
    } catch (err) {
      return next(err);
    }
  };

  const getLock = async (req, res, next) => {
    try {
      if (!isId(req.params.id)) return fail(res, 400, "INVALID_ID", "معرّف القفل غير صالح", "id");
      const lock = await findByIdLean(ExceptionLock, req.params.id);
      if (!lock) return fail(res, 404, "LOCK_NOT_FOUND", "القفل غير موجود", "id");
      const maps = await lockMapsFor([lock]);
      return res.status(200).json({ success: true, data: serializeLock(lock, maps) });
    } catch (err) {
      return next(err);
    }
  };

  const createLock = async (req, res, next) => {
    try {
      const body = req.body || {};
      const applicant = body.applicant;
      const prize = body.prize;
      const sector = body.sector;
      if (!(await validateLockTrio(res, { applicant, prize, sector }))) return undefined;
      const years = validateLockYears(res, body.startYear, body.releaseYear);
      if (!years) return undefined;
      const opened = parseOpenedEarlyFrom(res, body.openedEarlyFrom);
      if (!opened) return undefined;

      const duplicate = await findDuplicateActiveLock({ applicant, prize, sector });
      if (duplicate) {
        return fail(
          res,
          409,
          "LOCK_ALREADY_EXISTS",
          "يوجد قفل نشط بالفعل على هذا المتقدم في هذه الجائزة والقطاع",
          "applicant",
          "حرّر القفل القائم أو احذفه أولًا قبل إضافة قفل جديد.",
        );
      }

      const { actor } = actorOf(req);
      const lock = await ExceptionLock.create({
        applicant,
        prize,
        sector,
        startYear: years.startYear,
        releaseYear: years.releaseYear,
        openedEarlyFrom: opened.openedEarlyFrom,
        active: true,
        createdBy: actor,
        updatedBy: actor,
      });
      const reason = sanitizeReason(body.reason);
      await writeAudit(req, [
        {
          entityType: "lock",
          entityId: lock._id,
          field: "created",
          before: null,
          after: lockSnapshot(lock),
          reason,
        },
      ]);
      const maps = await lockMapsFor([lock]);
      return res.status(201).json({ success: true, data: serializeLock(lock, maps) });
    } catch (err) {
      return next(err);
    }
  };

  const updateLock = async (req, res, next) => {
    try {
      if (!isId(req.params.id)) return fail(res, 400, "INVALID_ID", "معرّف القفل غير صالح", "id");
      const lock = await findByIdLean(ExceptionLock, req.params.id);
      if (!lock) return fail(res, 404, "LOCK_NOT_FOUND", "القفل غير موجود", "id");
      if (lock.active === false) {
        return fail(res, 400, "LOCK_DELETED", "لا يمكن تعديل قفل محذوف", "id");
      }
      const body = req.body || {};
      const nextTrio = {
        applicant: body.applicant !== undefined ? body.applicant : String(idOf(lock.applicant)),
        prize: body.prize !== undefined ? body.prize : String(idOf(lock.prize)),
        sector: body.sector !== undefined ? body.sector : String(idOf(lock.sector)),
      };
      const trioChanged =
        !sameId(nextTrio.applicant, lock.applicant) ||
        !sameId(nextTrio.prize, lock.prize) ||
        !sameId(nextTrio.sector, lock.sector);
      if (trioChanged && !(await validateLockTrio(res, nextTrio))) return undefined;

      const startYear = body.startYear !== undefined ? body.startYear : lock.startYear;
      const releaseYear = body.releaseYear !== undefined ? body.releaseYear : lock.releaseYear;
      const years = validateLockYears(res, startYear, releaseYear);
      if (!years) return undefined;
      const opened =
        body.openedEarlyFrom !== undefined
          ? parseOpenedEarlyFrom(res, body.openedEarlyFrom)
          : { openedEarlyFrom: lock.openedEarlyFrom || null };
      if (!opened) return undefined;

      if (trioChanged) {
        const duplicate = await findDuplicateActiveLock({ ...nextTrio, excludeId: lock._id });
        if (duplicate) {
          return fail(
            res,
            409,
            "LOCK_ALREADY_EXISTS",
            "يوجد قفل نشط بالفعل على هذا المتقدم في هذه الجائزة والقطاع",
            "applicant",
          );
        }
      }

      const proposed = {
        applicant: nextTrio.applicant,
        prize: nextTrio.prize,
        sector: nextTrio.sector,
        startYear: years.startYear,
        releaseYear: years.releaseYear,
        openedEarlyFrom: opened.openedEarlyFrom,
      };
      const changes = [];
      for (const field of LOCK_FIELDS) {
        const before = lock[field] ?? null;
        const after = proposed[field] ?? null;
        const equal =
          field === "openedEarlyFrom"
            ? (before ? new Date(before).getTime() : null) === (after ? new Date(after).getTime() : null)
            : field === "applicant" || field === "prize" || field === "sector"
              ? sameId(before, after)
              : Number(before) === Number(after);
        if (!equal) changes.push({ field, before, after });
      }

      const { actor } = actorOf(req);
      const set = { updatedBy: actor };
      for (const change of changes) set[change.field] = change.after;
      if (changes.length > 0) {
        await ExceptionLock.updateOne({ _id: lock._id }, { $set: set });
      }
      const reason = sanitizeReason(body.reason);
      await writeAudit(
        req,
        changes.map((change) => ({
          entityType: "lock",
          entityId: lock._id,
          field: change.field,
          before: change.before,
          after: change.after,
          reason,
        })),
      );
      const updated = (await findByIdLean(ExceptionLock, lock._id)) || { ...lock, ...set };
      const maps = await lockMapsFor([updated]);
      return res.status(200).json({ success: true, data: serializeLock(updated, maps), changes: changes.length });
    } catch (err) {
      return next(err);
    }
  };

  const deleteLock = async (req, res, next) => {
    try {
      if (!isId(req.params.id)) return fail(res, 400, "INVALID_ID", "معرّف القفل غير صالح", "id");
      const lock = await findByIdLean(ExceptionLock, req.params.id);
      if (!lock) return fail(res, 404, "LOCK_NOT_FOUND", "القفل غير موجود", "id");
      if (lock.active !== false) {
        const { actor } = actorOf(req);
        await ExceptionLock.updateOne(
          { _id: lock._id },
          { $set: { active: false, updatedBy: actor } },
        );
        const reason = sanitizeReason((req.body && req.body.reason) || req.query.reason);
        await writeAudit(req, [
          {
            entityType: "lock",
            entityId: lock._id,
            field: "active",
            before: true,
            after: false,
            reason,
          },
        ]);
      }
      const updated = (await findByIdLean(ExceptionLock, lock._id)) || { ...lock, active: false };
      const maps = await lockMapsFor([updated]);
      return res.status(200).json({ success: true, data: serializeLock(updated, maps) });
    } catch (err) {
      return next(err);
    }
  };

  // ── التحكيمات ────────────────────────────────────────────────────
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

  const serializeAuditRows = async (rows) => {
    const users = await fetchUsersByIds((rows || []).map((row) => row.actor));
    return (rows || []).map((row) => {
      const actorDoc = row.actor ? users.get(String(idOf(row.actor))) : null;
      return {
        _id: String(row._id),
        entityType: row.entityType,
        entityId: String(row.entityId),
        field: row.field,
        before: row.before ?? null,
        after: row.after ?? null,
        reason: row.reason || null,
        actor: actorDoc || (row.actor ? pickUser(users, row.actor) : null),
        actorRole: row.actorRole || (actorDoc && actorDoc.role) || null,
        at: row.at || null,
      };
    });
  };

  const historyFor = async (entityType, entityId) => {
    let rows = await findLean(AuditLog, { entityType, entityId });
    rows = [...rows].sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));
    return serializeAuditRows(rows);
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
      createdAt: evaluation.createdAt || null,
      updatedAt: evaluation.updatedAt || null,
    };
  };

  // قائمة طلبات مختصرة لاختيار هدف ملاحظة من نوع «طلب» في واجهة الإنشاء.
  const listApplications = async (req, res, next) => {
    try {
      const search = String(req.query.search || "").trim();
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

      const items = [];
      for (const application of collected) {
        const applicantId = application.applicantId;
        const matchesApplicant = !applicantIds || applicantIds.has(String(applicantId));
        const matchesCode =
          application.referenceCode &&
          String(application.referenceCode).toLowerCase().includes(search.toLowerCase());
        if (search && !matchesApplicant && !matchesCode) continue;
        const award = application.awardId ? awardMap.get(String(application.awardId)) : null;
        const scope = await resolveAwardScope(award, prizeMap, sectorMap);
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
      items.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      const total = items.length;
      const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 100));
      return res.status(200).json({
        success: true,
        data: items.slice(0, limit),
        total,
      });
    } catch (err) {
      return next(err);
    }
  };

  const listEvaluations = async (req, res, next) => {
    try {
      const search = String(req.query.search || req.query.q || "").trim();
      const prizeFilter = String(req.query.prizeId || req.query.prize || "").trim();
      const sectorFilter = String(req.query.sectorId || req.query.sector || "").trim();
      const judgingFilter = String(req.query.judgingStatus || "").trim();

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
        const filter = applicantIds ? { applicantId: { $in: [...applicantIds] } } : {};
        const rows = await findLean(entry.Evaluation, filter);
        for (const evaluation of rows || []) collected.push({ entry, evaluation });
      }

      // تطبيق البحث على كود الطلب أيضًا
      let filtered = collected;
      if (search && applicantIds && applicantIds.size === 0) {
        filtered = [];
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

      const items = [];
      for (const { entry, evaluation } of collected) {
        const application = applicationsMap.get(String(evaluation.application || "")) || null;
        if (search) {
          const applicantMatch = applicantIds && applicantIds.has(String(idOf(evaluation.applicantId)));
          const codeMatch =
            application &&
            application.referenceCode &&
            String(application.referenceCode).toLowerCase().includes(search.toLowerCase());
          if (!applicantMatch && !codeMatch) continue;
        }
        const awardId = evaluation.awardId || (application && application.awardId);
        const award = awardId ? awardMap.get(String(awardId)) : null;
        const scope = await resolveAwardScope(award, prizeMap, sectorMap);
        if (prizeFilter && scope.prizeId !== prizeFilter) continue;
        if (sectorFilter && scope.sectorId !== sectorFilter) continue;
        const judgingStatus = judgingStatusOf(application, evaluation.judgeId);
        if (judgingFilter && judgingStatus !== judgingFilter) continue;
        items.push({
          entry,
          evaluation,
          application,
          award,
          scope,
          judgingStatus,
        });
      }

      items.sort(
        (a, b) =>
          new Date(b.evaluation.createdAt || 0) - new Date(a.evaluation.createdAt || 0),
      );
      const total = items.length;
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
      const paged = items.slice((page - 1) * limit, page * limit);

      const users = await fetchUsersByIds([
        ...paged.map((item) => item.evaluation.applicantId),
        ...paged.map((item) => item.evaluation.judgeId),
      ]);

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
      const payloadEvaluation = body.evaluation;
      if (!payloadEvaluation || typeof payloadEvaluation !== "object") {
        return fail(res, 400, "EVALUATION_REQUIRED", "يجب إرسال مجموعة الدرجات الكاملة في حقل evaluation", "evaluation");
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

      if (computed.changes.length > 0) {
        await entry.Evaluation.updateOne(
          { _id: evaluation._id },
          { $set: { evaluation: computed.next } },
        );
      }

      const allChanges = [...computed.changes, ...judgingChanges];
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

  // ── الملاحظات ────────────────────────────────────────────────────
  const serializeNote = (note, creatorMap, targetLabel = null) => {
    if (!note) return null;
    return {
      _id: String(note._id),
      targetType: note.targetType,
      targetId: String(note.targetId),
      targetLabel,
      application: note.application ? String(idOf(note.application)) : null,
      applicant: note.applicant ? String(idOf(note.applicant)) : null,
      body: note.body,
      visibleToApplicant: note.visibleToApplicant !== false,
      notifyApplicant: note.notifyApplicant === true,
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

      if (targetType === "judge") {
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

      const visibleToApplicant = body.visibleToApplicant === undefined ? true : body.visibleToApplicant === true;
      const notifyApplicant = body.notifyApplicant === true;
      const { actor } = actorOf(req);

      const note = await ApplicationNote.create({
        targetType,
        targetId,
        application: applicationId,
        applicant: applicantId,
        body: noteBody,
        visibleToApplicant,
        notifyApplicant,
        createdBy: actor,
      });

      await writeAudit(req, [
        {
          entityType: "note",
          entityId: note._id,
          field: "created",
          before: null,
          after: { targetType, targetId, visibleToApplicant, notifyApplicant },
          reason: null,
        },
      ]);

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

      const creatorMap = await fetchUsersByIds([note.createdBy]);
      const targetLabel = await noteTargetLabel(note);
      return res.status(201).json({
        success: true,
        data: serializeNote(note, creatorMap, targetLabel),
        notified,
      });
    } catch (err) {
      return next(err);
    }
  };

  const listNotes = async (req, res, next) => {
    try {
      const filter = {};
      if (req.query.targetType) filter.targetType = String(req.query.targetType);
      if (req.query.targetId) filter.targetId = String(req.query.targetId);
      if (req.query.application) filter.application = String(req.query.application);
      let notes = await findLean(ApplicationNote, filter);
      notes = [...notes].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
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

  const listApplicantNotes = async (req, res, next) => {
    try {
      const userId = req.user && (req.user._id || req.user.id);
      if (!userId) return fail(res, 401, "UNAUTHENTICATED", "يجب تسجيل الدخول أولًا");
      let notes = await findLean(ApplicationNote, {
        applicant: userId,
        visibleToApplicant: { $ne: false },
      });
      // ضمان إضافي عند النماذج الوهمية: استبعاد غير الظاهرة صراحة دائمًا.
      notes = notes.filter((n) => n.visibleToApplicant !== false);
      notes = [...notes].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      const creatorMap = await fetchUsersByIds(notes.map((n) => n.createdBy));
      return res.status(200).json({
        success: true,
        data: notes.map((note) => serializeNote(note, creatorMap)),
        total: notes.length,
      });
    } catch (err) {
      return next(err);
    }
  };

  // ── التاريخ والاسترجاع ───────────────────────────────────────────
  const getHistory = async (req, res, next) => {
    try {
      const { entityType, entityId } = req.params;
      if (!ENTITY_TYPES.includes(entityType)) {
        return fail(res, 400, "INVALID_ENTITY_TYPE", "نوع السجل غير صالح", "entityType");
      }
      if (!isId(entityId)) return fail(res, 400, "INVALID_ID", "معرّف السجل غير صالح", "entityId");
      const data = await historyFor(entityType, entityId);
      return res.status(200).json({ success: true, data, total: data.length });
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
      const filter = entityType ? { entityType } : {};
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
    if (audit.field === "created" || audit.field === "active" || !LOCK_FIELDS.includes(audit.field)) {
      return restoreUnsafe(res, "لا يمكن استرجاع هذا الحقل على قفل محذوف أو منشأ");
    }
    const lock = await findByIdLean(ExceptionLock, audit.entityId);
    if (!lock || lock.active === false) {
      return restoreUnsafe(res, "القفل محذوف ولا يمكن استرجاع أي حقل منه");
    }
    const beforeValue = audit.before;
    const currentValue = lock[audit.field] ?? null;
    const equal =
      audit.field === "openedEarlyFrom"
        ? (currentValue ? new Date(currentValue).getTime() : null) ===
          (beforeValue ? new Date(beforeValue).getTime() : null)
        : audit.field === "applicant" || audit.field === "prize" || audit.field === "sector"
          ? sameId(currentValue, beforeValue)
          : Number(currentValue) === Number(beforeValue);
    if (equal) {
      return res.status(200).json({ success: true, data: serializeLock(lock, await lockMapsFor([lock])), restored: false });
    }
    // المرور بنفس مسار التحديث الأصلي: فحص الثلاثي والتكرار قبل التطبيق
    const proposed = {
      applicant: audit.field === "applicant" ? beforeValue : String(idOf(lock.applicant)),
      prize: audit.field === "prize" ? beforeValue : String(idOf(lock.prize)),
      sector: audit.field === "sector" ? beforeValue : String(idOf(lock.sector)),
    };
    if (!(await validateLockTrio(res, proposed))) return undefined;
    const duplicate = await findDuplicateActiveLock({ ...proposed, excludeId: lock._id });
    if (duplicate) {
      return fail(res, 409, "LOCK_ALREADY_EXISTS", "يوجد قفل نشط بالفعل على هذا المتقدم في هذه الجائزة والقطاع", "applicant");
    }
    const { actor } = actorOf(req);
    const afterValue =
      audit.field === "openedEarlyFrom" && beforeValue ? new Date(beforeValue) : beforeValue;
    await ExceptionLock.updateOne(
      { _id: lock._id },
      { $set: { [audit.field]: afterValue, updatedBy: actor } },
    );
    const reason = sanitizeReason(req.body && req.body.reason);
    const [restoredAudit] = await writeAudit(req, [
      {
        entityType: "lock",
        entityId: lock._id,
        field: audit.field,
        before: currentValue,
        after: afterValue,
        reason,
      },
    ]);
    const updated = (await findByIdLean(ExceptionLock, lock._id)) || lock;
    return res.status(200).json({
      success: true,
      data: serializeLock(updated, await lockMapsFor([updated])),
      restoredAudit: restoredAudit || null,
      restored: true,
    });
  };

  const restoreEvaluationField = async (req, res, audit) => {
    if (audit.field === "created") {
      return restoreUnsafe(res, "لا يمكن استرجاع إنشاء سجل");
    }
    const resolved = await resolveEvaluation(audit.entityId);
    if (!resolved) return restoreUnsafe(res, "التحكيم غير موجود ولا يمكن الاسترجاع");
    const { entry, evaluation } = resolved;
    const reason = sanitizeReason(req.body && req.body.reason);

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

  const restoreHistory = async (req, res, next) => {
    try {
      if (!isId(req.params.id)) return fail(res, 400, "INVALID_ID", "معرّف سجل التاريخ غير صالح", "id");
      const audit = await findByIdLean(AuditLog, req.params.id);
      if (!audit) return fail(res, 404, "HISTORY_NOT_FOUND", "سجل التاريخ غير موجود", "id");
      if (audit.entityType === "lock") return restoreLockField(req, res, audit);
      if (audit.entityType === "evaluation") return restoreEvaluationField(req, res, audit);
      return restoreUnsafe(res, "الملاحظات سجلات ثابتة ولا يمكن استرجاعها");
    } catch (err) {
      return next(err);
    }
  };

  const getCounts = async (req, res, next) => {
    try {
      const locks = await findLean(ExceptionLock, { active: true });
      const notes = await findLean(ApplicationNote, {});
      let evaluations = 0;
      for (const entry of registry) {
        const rows = await findLean(entry.Evaluation, {});
        evaluations += rows.length;
      }
      return res.status(200).json({
        success: true,
        data: { locks: locks.length, evaluations, notes: notes.length },
      });
    } catch (err) {
      return next(err);
    }
  };

  return {
    listLocks,
    getLock,
    createLock,
    updateLock,
    deleteLock,
    listApplications,
    listEvaluations,
    getEvaluation,
    updateEvaluation,
    createNote,
    listNotes,
    listApplicantNotes,
    getHistory,
    getRecentHistory,
    restoreHistory,
    getCounts,
  };
};

module.exports = { createExceptionsController };
