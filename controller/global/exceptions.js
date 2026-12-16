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
const AttachmentModel = require("../../models/global/Attachment");
const { isCountedStatus } = require("../../config/eligibility");
const { yearInTimeZone } = require("../../utils/timeZone");
const {
  getRegistry,
  buildGroups,
  buildMaxMap,
  validateAndRecompute,
  labelFor,
  researchSubtotals,
} = require("../../services/exceptionEvaluationService");
const {
  SCIENTIFIC_PUBLISHING_TITLE,
  ELIGIBILITY_TIME_ZONE,
  RESTRICTION_YEARS,
  participationsOf,
  latestParticipationOf,
  serializeParticipation,
} = require("../../services/eligibilityService");
const { createAuditWriter, sanitizeReason, actorOf } = require("../../utils/auditWriter");

// حقول مستند الأهلية القابلة للتعديل والاسترجاع — النطاق (متقدم + جائزة + قطاع) ثابت لا يتعدل.
const ELIGIBILITY_EDITABLE_FIELDS = ["nextEligibleYear", "lastParticipationYear", "reason"];
// أسماء الحقول بالعربي لسجل الحركات (تُحسب عند قراءة السجل؛ auditlogs ما بيخزّنش fieldLabel).
const ELIGIBILITY_FIELD_LABELS = {
  userId: "المتقدم",
  prizeId: "الجائزة",
  sectorId: "القطاع",
  nextEligibleYear: "سنة الإفراج",
  lastParticipationYear: "سنة آخر مشاركة",
  reason: "السبب",
  active: "الحالة",
  created: "إنشاء المستند",
};
// أسماء حقول المشاركة الواحدة في سجل الحركات (الحقل الكامل participation.<id>.<field>).
const PARTICIPATION_FIELD_LABELS = {
  applicationId: "الطلب المرتبط بالمشاركة",
  userId: "متقدم المشاركة",
  awardId: "الجائزة الفرعية للمشاركة",
  prizeId: "جائزة المشاركة",
  sectorId: "قطاع المشاركة",
  submissionYear: "سنة تقديم المشاركة",
  submittedAt: "تاريخ تقديم المشاركة",
  applicationStatus: "حالة المشاركة",
  source: "مصدر المشاركة",
  note: "ملاحظة المشاركة",
  createdAt: "تاريخ تسجيل المشاركة",
};
const docUserId = (doc) => doc?.userId ?? null;
const docPrizeId = (doc) => doc?.prizeId ?? null;
const docSectorId = (doc) => doc?.sectorId ?? null;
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

// يقبل ObjectId الحقيقي أيضًا: معرّفات مستندات Mongoose (من .lean()) كائنات لا نصوص،
// واشتراط النص وحده جعل فحوص «هل يوجد مستند؟» على evaluation._id ترجع false دائمًا
// فتُنشأ نسخة مكررة ويرمي فهرس (application, judgeId) الفريد خطأ 11000 عند تعديل الدرجات.
const isId = (value) =>
  value instanceof mongoose.Types.ObjectId ||
  (typeof value === "string" && value.trim() !== "" && mongoose.isValidObjectId(value.trim()));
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
// أي معرّف غير ObjectId (كالمركّب applicationId__judgeId) يرجع null بدل CastError
const findByIdLean = async (Model, id) => {
  if (!id) return null;
  try {
    return await leanOf(Model.findById(id));
  } catch {
    return null;
  }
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
    // احتياطي عند نماذج واختبار لا تدعم $in — بالتوازي بدل await واحد لكل معرّف ناقص
    const missingUsers = unique.filter((id) => !map.has(id));
    if (missingUsers.length) {
      const fallback = await Promise.all(
        missingUsers.map(async (id) => {
          try {
            return await findByIdLean(User, id);
          } catch {
            return null;
          }
        }),
      );
      for (const row of fallback) if (row) map.set(String(row._id), row);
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
    const missingTitles = unique.filter((id) => !map.has(id));
    if (missingTitles.length) {
      const fallback = await Promise.all(
        missingTitles.map(async (id) => {
          try {
            return await findByIdLean(Model, id);
          } catch {
            return null;
          }
        }),
      );
      for (const row of fallback) if (row) map.set(String(row._id), row);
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
    const missingAwards = unique.filter((id) => !map.has(id));
    if (missingAwards.length) {
      const fallback = await Promise.all(
        missingAwards.map(async (id) => {
          try {
            return await findByIdLean(Award, id);
          } catch {
            return null;
          }
        }),
      );
      for (const row of fallback) if (row) map.set(String(row._id), row);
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

  // طلبات المشاركات بالمعرّف عبر كل موديلات الطلبات (للعرض المُجمّع بدل الـ id الخام).
  const fetchApplicationsByIds = async (ids) => {
    const map = new Map();
    const unique = [...new Set((ids || []).filter(Boolean).map(String))];
    if (!unique.length) return map;
    const models = [
      ...(registry || []).map((entry) => entry && entry.Application).filter(Boolean),
      ...(scientificApplicationModels || []),
    ];
    // جلب دفعة واحدة ($in) من كل موديل بالتوازي — كان الاستعلام لكل (معرّف × موديل)
    // متسلسلًا وهو أكبر سبب لبطء قوائم الأهلية.
    const perModel = await Promise.all(
      models.map(async (Model) => {
        try {
          return (await findLean(Model, { _id: { $in: unique } })) || [];
        } catch {
          return [];
        }
      }),
    );
    for (const rows of perModel) {
      for (const row of rows || []) {
        const key = String(idOf(row && row._id));
        if (key && !map.has(key)) map.set(key, row);
      }
    }
    // احتياطي للمعرّفات التي لم ترد في أي دفعة (نماذج لا تدعم $in) — بالتوازي أيضًا
    const missingApps = unique.filter((id) => !map.has(id));
    if (missingApps.length) {
      const fallback = await Promise.all(
        missingApps.map(async (id) => {
          for (const Model of models) {
            try {
              const row = await findByIdLean(Model, id);
              if (row) return [id, row];
            } catch {
              /* جرّب الموديل التالي */
            }
          }
          return null;
        }),
      );
      for (const entry of fallback) if (entry) map.set(entry[0], entry[1]);
    }
    return map;
  };

  // مشاركة واحدة بشكلها الأساسي (ids) + نسخ مُجمّعة (populate) للعرض:
  // user / prize / sector / award (بجائزته وقطاعه) / application (بكود الطلب) / manuallyEditedByUser.
  const serializeParticipationPopulated = (p, maps = {}) => {
    const base = serializeParticipation(p);
    if (!base) return base;
    const users = maps.users || new Map();
    const prizes = maps.prizes || new Map();
    const sectors = maps.sectors || new Map();
    const awards = maps.awards || new Map();
    const applications = maps.applications || new Map();
    const titleRef = (map, id) => {
      if (!id) return null;
      const key = String(idOf(id) || "");
      const row = key ? map.get(key) : null;
      return { _id: key || String(id), title: row ? row.title ?? null : null };
    };
    const awardRow = p.awardId ? awards.get(String(idOf(p.awardId))) : null;
    return {
      ...base,
      user: p.userId ? pickUser(users, p.userId) : null,
      prize: titleRef(prizes, p.prizeId),
      sector: titleRef(sectors, p.sectorId),
      award: p.awardId
        ? {
            _id: String(idOf(p.awardId)),
            title: awardRow ? awardRow.title ?? null : null,
            prize: awardRow ? titleRef(prizes, awardRow.type) : null,
            sector: awardRow ? titleRef(sectors, awardRow.category) : null,
          }
        : null,
      application: p.applicationId
        ? {
            _id: String(idOf(p.applicationId)),
            referenceCode: applications.get(String(idOf(p.applicationId)))?.referenceCode ?? null,
          }
        : null,
      manuallyEditedByUser: p.manuallyEditedBy ? pickUser(users, p.manuallyEditedBy) : null,
    };
  };

  // ── أهلية التقديم (applicanteligibilities) — مستند منع لكل (متقدم + جائزة + قطاع)
  const serializeEligibility = (doc, maps, meta = null) => {
    if (!doc) return null;
    const userRef = doc.userId ? pickUser(maps.users, docUserId(doc)) : null;
    const prizeRef = maps.prizes.get(String(idOf(docPrizeId(doc)) || "")) || {
      _id: idOf(docPrizeId(doc)) ? String(idOf(docPrizeId(doc))) : null,
      title: null,
    };
    const sectorRef = maps.sectors.get(String(idOf(docSectorId(doc)) || "")) || {
      _id: idOf(docSectorId(doc)) ? String(idOf(docSectorId(doc))) : null,
      title: null,
    };
    return {
      _id: String(doc._id),
      userId: userRef,
      // أسماء موازية بنفس القيم لتوافق المستهلكين القدامى.
      user: userRef,
      applicant: userRef,
      prizeId: prizeRef,
      prize: prizeRef,
      sectorId: sectorRef,
      sector: sectorRef,
      nextEligibleYear: doc.nextEligibleYear ?? null,
      lastParticipationYear: doc.lastParticipationYear ?? null,
      lastParticipationId:
        latestParticipationOf(doc)?._id
          ? String(idOf(latestParticipationOf(doc)._id))
          : doc.lastParticipationId
            ? String(idOf(doc.lastParticipationId))
            : null,
      participations: participationsOf(doc).map((p) => serializeParticipationPopulated(p, maps)),
      origin: doc.origin || "submission",
      reason: doc.reason ?? null,
      active: doc.active !== false,
      hasEdits: meta ? meta.hasEdits === true : false,
      deactivatedAt: meta ? meta.deactivatedAt || null : null,
      createdBy: doc.createdBy ? pickUser(maps.users, doc.createdBy) : null,
      updatedBy: doc.updatedBy ? pickUser(maps.users, doc.updatedBy) : null,
      createdAt: doc.createdAt || null,
      updatedAt: doc.updatedAt || null,
      lastChangeReason: meta ? meta.lastChangeReason || null : null,
      lastChangedAt: meta ? meta.lastChangedAt || null : null,
    };
  };

  const eligibilityMapsFor = async (records) => {
    const allParticipations = (records || []).flatMap((r) => participationsOf(r || {}));
    // كل الجلبات مستقلة عن بعضها — بالتوازي بدل ستة استعلامات متسلسلة
    const [users, prizes, sectors, awards, applications] = await Promise.all([
      fetchUsersByIds([
        ...(records || []).map((r) => docUserId(r)),
        ...(records || []).map((r) => r.createdBy),
        ...(records || []).map((r) => r.updatedBy),
        ...allParticipations.map((p) => p.userId),
        ...allParticipations.map((p) => p.manuallyEditedBy),
      ]),
      fetchTitles(Prize, [
        ...(records || []).map((r) => idOf(docPrizeId(r))),
        ...allParticipations.map((p) => idOf(p.prizeId)),
      ]),
      fetchTitles(Category, [
        ...(records || []).map((r) => idOf(docSectorId(r))),
        ...allParticipations.map((p) => idOf(p.sectorId)),
      ]),
      fetchAwardsByIds(allParticipations.map((p) => p.awardId)),
      fetchApplicationsByIds(allParticipations.map((p) => p.applicationId)),
    ]);
    // جوائز/قطاعات الجوائز الفرعية نفسها (للعرض المُجمّع Denormalized في المشاركة).
    const [awardPrizes, awardSectors] = await Promise.all([
      fetchTitles(Prize, [...awards.values()].map((a) => a.type)),
      fetchTitles(Category, [...awards.values()].map((a) => a.category)),
    ]);
    const prizeTitleMap = new Map([...prizes].map(([k, v]) => [k, { _id: k, title: v.title }]));
    const sectorTitleMap = new Map([...sectors].map(([k, v]) => [k, { _id: k, title: v.title }]));
    for (const [k, v] of awardPrizes) if (!prizeTitleMap.has(k)) prizeTitleMap.set(k, { _id: k, title: v.title });
    for (const [k, v] of awardSectors) if (!sectorTitleMap.has(k)) sectorTitleMap.set(k, { _id: k, title: v.title });
    return { users, prizes: prizeTitleMap, sectors: sectorTitleMap, awards, applications };
  };

  // ميتاداتا السجل على دفعة واحدة: آخر تغيير (سبب + وقت)، وهل فيه تعديلات
  // (حركة بحقل غير created وغير active)، ووقت آخر إلغاء منع — لعمود «التعديل» في الجدول.
  const fetchEligibilityAuditMeta = async (records) => {
    const map = new Map();
    const ids = [...new Set((records || []).map((r) => (r ? String(r._id) : null)).filter(Boolean))];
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
      if (!key) continue;
      let meta = map.get(key);
      if (!meta) {
        meta = { lastChangeReason: null, lastChangedAt: null, hasEdits: false, deactivatedAt: null, seenLast: false };
        map.set(key, meta);
      }
      if (!meta.seenLast) {
        meta.lastChangeReason = row.reason || null;
        meta.lastChangedAt = row.at || null;
        meta.seenLast = true;
      }
      if (row.field !== "created" && row.field !== "active") meta.hasEdits = true;
      if (!meta.deactivatedAt && row.field === "active" && row.after === false) {
        meta.deactivatedAt = row.at || null;
      }
    }
    return map;
  };

  const serializeEligibilityWithMeta = async (doc, maps) => {
    if (!doc) return null;
    const metas = await fetchEligibilityAuditMeta([doc]);
    return serializeEligibility(doc, maps, metas.get(String(doc._id)) || null);
  };

  const validateEligibilityTrio = async (res, trio = {}) => {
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
        "SCIENTIFIC_PUBLISHING_NOT_BLOCKABLE",
        "تقييد الأهلية الاستثنائي لا ينطبق على جائزة النشر العلمي",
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

  // سنة واحدة (إفراج أو آخر مشاركة): عدد صحيح 1900–2200. السنون حرة — مفيش مقارنة بينهما.
  const parseEligibilityYear = (res, value, field, label) => {
    const year = Number(value);
    if (!Number.isInteger(year) || year < 1900 || year > 2200) {
      fail(res, 400, "INVALID_ELIGIBILITY_YEAR", `${label} يجب أن تكون عددًا صحيحًا بين 1900 و2200`, field);
      return undefined;
    }
    return year;
  };

  const validateEligibilityReason = (res, value) => {
    if (value === undefined || value === null) return null;
    const text = String(value).trim();
    if (text.length > 500) {
      fail(res, 400, "REASON_TOO_LONG", "سبب التقييد يجب ألا يتجاوز 500 حرف", "reason");
      return undefined;
    }
    return text || null;
  };

  // التكرار على الثلاثية نفسها: منع نشط واحد فقط لكل (متقدم، جائزة، قطاع).
  const findDuplicateActiveEligibility = async (trio = {}, excludeId = null) => {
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
  const eligibilitySnapshot = (doc) => ({
    userId: String(idOf(docUserId(doc))),
    prizeId: String(idOf(docPrizeId(doc))),
    sectorId: String(idOf(docSectorId(doc))),
    nextEligibleYear: doc.nextEligibleYear ?? null,
    lastParticipationYear: doc.lastParticipationYear ?? null,
    origin: doc.origin || "exception",
    reason: doc.reason ?? null,
    active: doc.active !== false,
  });

  const listEligibility = async (req, res, next) => {
    try {
      const range = parseDateRange(res, req.query);
      if (!range) return undefined;
      const search = String(req.query.search || req.query.q || "").trim();
      const prizeFilter = req.query.prize || req.query.prizeId || "";
      const sectorFilter = req.query.sector || req.query.sectorId || "";
      const activeParam = String(req.query.active || "true");
      // فلتر سنة الإفراج: ?year=2031 (أو قائمة مفصولة بفاصلة) — مطابقة تامة.
      const yearFilterRaw = req.query.year ?? req.query.nextEligibleYear ?? "";
      const yearValues = splitComma(yearFilterRaw).map(Number).filter(Number.isFinite);
      const lastYearFilterRaw = req.query.lastParticipationYear ?? req.query.lastYear ?? "";
      const lastYearValues = splitComma(lastYearFilterRaw).map(Number).filter(Number.isFinite);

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
      // فلاتر قابلة للدفع لقاعدة البيانات مباشرة بدل تصفية كل السجلات في الذاكرة
      // (السنين والمتقدم المختار من الدروب داون). البحث النصي والمدى الزمني
      // يظلان في الذاكرة لاحتياجهما مطابقة مرنة/تحويل توقيت.
      if (yearValues.length) {
        filter.nextEligibleYear = yearValues.length > 1 ? { $in: yearValues } : yearValues[0];
      }
      if (lastYearValues.length) {
        filter.lastParticipationYear =
          lastYearValues.length > 1 ? { $in: lastYearValues } : lastYearValues[0];
      }
      const applicantParamIds = new Set([
        ...applicantFilterIds(req.query),
        ...splitComma(req.query.userId || req.query.user || ""),
      ]);
      if (applicantParamIds.size) {
        const ids = [...applicantParamIds];
        filter.userId = ids.length > 1 ? { $in: ids } : ids[0];
      }

      let records = await findLean(Eligibility, filter);
      if (search) {
        records = records.filter(
          (r) => applicantIds.has(String(idOf(docUserId(r)))) || String(r._id) === search,
        );
      }
      // from/to يفلتران على createdAt فقط.
      records = records.filter((r) => inDateRange(r.createdAt, range));
      if (yearValues.length) {
        records = records.filter((r) => yearValues.includes(Number(r.nextEligibleYear)));
      }
      if (lastYearValues.length) {
        records = records.filter(
          (r) => r.lastParticipationYear !== null && r.lastParticipationYear !== undefined && lastYearValues.includes(Number(r.lastParticipationYear)),
        );
      }
      // الترتيب الافتراضي: النشطة أولًا ثم سنة إفراج تصاعدية (sort=oldest للتوافق القديم فقط).
      if (String(req.query.sort || "").trim().toLowerCase() === "oldest") {
        records = [...records].sort(
          (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0),
        );
      } else {
        records = [...records].sort((a, b) => {
          const activeDiff = (b.active !== false ? 1 : 0) - (a.active !== false ? 1 : 0);
          if (activeDiff !== 0) return activeDiff;
          const yearDiff = (Number(a.nextEligibleYear) || 0) - (Number(b.nextEligibleYear) || 0);
          if (yearDiff !== 0) return yearDiff;
          return new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
        });
      }

      const total = records.length;
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(1000, Math.max(1, parseInt(req.query.limit, 10) || 50));
      const paged = records.slice((page - 1) * limit, page * limit);
      const [maps, metas] = await Promise.all([
        eligibilityMapsFor(paged),
        fetchEligibilityAuditMeta(paged),
      ]);
      return res.status(200).json({
        success: true,
        data: paged.map((record) =>
          serializeEligibility(record, maps, metas.get(String(record._id)) || null),
        ),
        total,
        page,
        pages: Math.max(1, Math.ceil(total / limit)),
      });
    } catch (err) {
      return next(err);
    }
  };

  // مرشحو القفل: صف لكل (متقدم، جائزة، قطاع) له مشاركة سابقة، بآخر مشاركة
  // وسنة بدايتها، مع استبعاد الثلاثيات المقفولة نشطًا والجائزة العلمية.
  // المصدر: سجل المشاركات عند توفره، وطلبات الريجستري (المحسوبة فقط) احتياطيًا.
  const listEligibilityCandidates = async (req, res, next) => {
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

      // كل موديلات الطلبات + مستندات الأهلية بالتوازي (كانت متسلسلة موديلًا موديلًا)
      const [collectedApplications, eligibilityDocs] = await Promise.all([
        (async () => {
          const groups = await Promise.all(
            [
              ...registry.map((entry) => entry.Application),
              ...scientificApplicationModels,
            ]
              .filter(Boolean)
              .map(async (Model) => (await findLean(Model, {})) || []),
          );
          return groups.flat();
        })(),
        findLean(Eligibility, {}).catch(() => []),
      ]);
      const awardMap = await fetchAwardsByIds(collectedApplications.map((a) => a.awardId));
      const [prizeTitleMap, sectorTitleMap] = await Promise.all([
        fetchTitles(Prize, [...awardMap.values()].map((a) => a.type)),
        fetchTitles(Category, [...awardMap.values()].map((a) => a.category)),
      ]);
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

      // المشاركات بقت جوه مستندات الأهلية (participations[]) — لا كولكشن منفصل.
      // إعادة استخدام نفس الجلب أعلاه بدل استعلامين إضافيين على نفس الكولكشن.
      for (const doc of eligibilityDocs || []) {
        for (const p of participationsOf(doc)) {
          addRecord({
            applicantId: p.userId ?? docUserId(doc),
            prizeId: p.prizeId ?? docPrizeId(doc),
            sectorId: p.sectorId ?? docSectorId(doc),
            awardId: p.awardId,
            applicationId: p.applicationId,
            referenceCode: p.referenceCode ?? null,
            date: p.submittedAt ?? null,
            year: p.submissionYear,
          });
        }
      }

      // مستند أهلية نشط واحد لكل ثلاثية يمنعها مهما اختلفت سنة الإفراج.
      const blockedKeys = new Set(
        (eligibilityDocs || [])
          .filter((r) => r.active !== false)
          .map(
            (r) => `${idOf(docUserId(r))}|${idOf(docPrizeId(r))}|${idOf(docSectorId(r))}`,
          ),
      );

      const candidates = [...byTrio.values()];
      const [users, prizes, sectors] = await Promise.all([
        fetchUsersByIds(candidates.map((c) => c.applicantId)),
        fetchTitles(Prize, candidates.map((c) => c.prizeId)),
        fetchTitles(Category, candidates.map((c) => c.sectorId)),
      ]);

      const rows = [];
      for (const candidate of candidates) {
        const suggestedNextEligibleYear = candidate.lastYear
          ? candidate.lastYear + RESTRICTION_YEARS
          : null;
        if (
          blockedKeys.has(`${candidate.applicantId}|${candidate.prizeId}|${candidate.sectorId}`)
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
          nextEligibleYear: suggestedNextEligibleYear,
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
      const record = await findByIdLean(Eligibility, req.params.id);
      if (!record) return fail(res, 404, "ELIGIBILITY_NOT_FOUND", "مستند الأهلية غير موجود", "id");
      const maps = await eligibilityMapsFor([record]);
      return res.status(200).json({ success: true, data: await serializeEligibilityWithMeta(record, maps) });
    } catch (err) {
      return next(err);
    }
  };

  const createEligibility = async (req, res, next) => {
    try {
      const body = req.body || {};
      const trio = {
        userId: body.userId ?? body.applicant,
        prizeId: body.prizeId ?? body.prize,
        sectorId: body.sectorId ?? body.sector,
      };
      if (!(await validateEligibilityTrio(res, trio))) return undefined;

      // سنة الإفراج إلزامية؛ الحقول القديمة تُتجاهل بهدوء إن وردت في الـbody.
      if (body.nextEligibleYear === undefined || body.nextEligibleYear === null || String(body.nextEligibleYear).trim() === "") {
        return fail(res, 400, "ELIGIBILITY_YEAR_REQUIRED", "سنة الإفراج مطلوبة", "nextEligibleYear");
      }
      const nextEligibleYear = parseEligibilityYear(res, body.nextEligibleYear, "nextEligibleYear", "سنة الإفراج");
      if (nextEligibleYear === undefined) return undefined;
      let lastParticipationYear = null;
      if (body.lastParticipationYear !== undefined && body.lastParticipationYear !== null && String(body.lastParticipationYear).trim() !== "") {
        lastParticipationYear = parseEligibilityYear(res, body.lastParticipationYear, "lastParticipationYear", "سنة آخر مشاركة");
        if (lastParticipationYear === undefined) return undefined;
      }
      const reason = validateEligibilityReason(res, body.reason);
      if (reason === undefined) return undefined;

      const duplicate = await findDuplicateActiveEligibility(trio);
      if (duplicate) {
        return fail(
          res,
          409,
          "ELIGIBILITY_ALREADY_EXISTS",
          "يوجد مستند أهلية نشط بالفعل على هذا المتقدم في هذه الجائزة والقطاع",
          "applicant",
          "عدّل المستند القائم أو ارفع تقييدَه أولًا قبل إضافة مستند جديد.",
        );
      }

      const { actor } = actorOf(req);
      const record = await Eligibility.create({
        userId: trio.userId,
        prizeId: trio.prizeId,
        sectorId: trio.sectorId,
        nextEligibleYear,
        lastParticipationYear,
        origin: "exception",
        reason,
        active: true,
        createdBy: actor,
        updatedBy: actor,
      });
      await writeAudit(req, [
        {
          entityType: "eligibility",
          entityId: record._id,
          field: "created",
          before: null,
          after: eligibilitySnapshot(record),
          reason,
        },
      ]);
      const maps = await eligibilityMapsFor([record]);
      return res.status(201).json({ success: true, data: await serializeEligibilityWithMeta(record, maps) });
    } catch (err) {
      return next(err);
    }
  };

  const updateEligibility = async (req, res, next) => {
    try {
      if (!isId(req.params.id)) return fail(res, 400, "INVALID_ID", "معرّف الأهلية غير صالح", "id");
      const record = await findByIdLean(Eligibility, req.params.id);
      if (!record) return fail(res, 404, "ELIGIBILITY_NOT_FOUND", "مستند الأهلية غير موجود", "id");
      const body = req.body || {};
      const currentUserId = String(idOf(docUserId(record)));
      const currentPrizeId = String(idOf(docPrizeId(record)));
      const currentSectorId = String(idOf(docSectorId(record)));

      // المتقدم ثابت لا يتعدل (بيان مرجعي للمستند)؛ الجائزة والقطاع قابلان للتعديل الاستثنائي مع التحقق من التبعية.
      const sentUserId = body.userId !== undefined ? body.userId : body.applicant;
      if (sentUserId !== undefined && !sameId(sentUserId, currentUserId)) {
        return fail(
          res,
          400,
          "ELIGIBILITY_SCOPE_IMMUTABLE",
          "لا يمكن تغيير المتقدم في مستند التقييد، أنشئ مستندًا جديدًا",
          "applicant",
        );
      }
      const nextUserId = currentUserId;
      const sentPrizeId = body.prizeId !== undefined ? body.prizeId : body.prize;
      const sentSectorId = body.sectorId !== undefined ? body.sectorId : body.sector;
      const nextPrizeId = sentPrizeId !== undefined ? String(idOf(sentPrizeId) || sentPrizeId) : currentPrizeId;
      const nextSectorId = sentSectorId !== undefined ? String(idOf(sentSectorId) || sentSectorId) : currentSectorId;
      const scopeChanged =
        !sameId(nextPrizeId, currentPrizeId) || !sameId(nextSectorId, currentSectorId);
      if (scopeChanged) {
        const trioOk = await validateEligibilityTrio(res, {
          userId: nextUserId,
          prizeId: nextPrizeId,
          sectorId: nextSectorId,
        });
        if (!trioOk) return undefined;
      }

      let nextEligibleYear = record.nextEligibleYear ?? null;
      if (body.nextEligibleYear !== undefined) {
        if (body.nextEligibleYear === null || String(body.nextEligibleYear).trim() === "") {
          return fail(res, 400, "ELIGIBILITY_YEAR_REQUIRED", "سنة الإفراج مطلوبة", "nextEligibleYear");
        }
        nextEligibleYear = parseEligibilityYear(res, body.nextEligibleYear, "nextEligibleYear", "سنة الإفراج");
        if (nextEligibleYear === undefined) return undefined;
      }
      let lastParticipationYear = record.lastParticipationYear ?? null;
      if (body.lastParticipationYear !== undefined) {
        if (body.lastParticipationYear === null || String(body.lastParticipationYear).trim() === "") {
          lastParticipationYear = null;
        } else {
          lastParticipationYear = parseEligibilityYear(res, body.lastParticipationYear, "lastParticipationYear", "سنة آخر مشاركة");
          if (lastParticipationYear === undefined) return undefined;
        }
      }
      let reasonValue = record.reason ?? null;
      if (body.reason !== undefined) {
        reasonValue = validateEligibilityReason(res, body.reason);
        if (reasonValue === undefined) return undefined;
      }

      const nextActive =
        body.active !== undefined ? body.active === true : record.active !== false;
      const activating = nextActive && record.active === false;
      if (nextActive && (activating || scopeChanged)) {
        const duplicate = await findDuplicateActiveEligibility(
          { userId: nextUserId, prizeId: nextPrizeId, sectorId: nextSectorId, excludeId: record._id },
        );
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

      const proposed = {
        prizeId: nextPrizeId,
        sectorId: nextSectorId,
        nextEligibleYear,
        lastParticipationYear,
        reason: reasonValue,
        active: nextActive,
      };
      const current = {
        prizeId: currentPrizeId,
        sectorId: currentSectorId,
        nextEligibleYear: record.nextEligibleYear ?? null,
        lastParticipationYear: record.lastParticipationYear ?? null,
        reason: record.reason ?? null,
        active: record.active !== false,
      };
      const changes = [];
      for (const field of ["prizeId", "sectorId", ...ELIGIBILITY_EDITABLE_FIELDS, "active"]) {
        const before = current[field];
        const after = proposed[field];
        const equal =
          field === "prizeId" || field === "sectorId"
            ? sameId(before, after)
            : field === "nextEligibleYear" || field === "lastParticipationYear"
              ? Number(before) === Number(after)
              : field === "active"
                ? before === after
                : String(before ?? "") === String(after ?? "");
        if (!equal) changes.push({ field, before: before ?? null, after: after ?? null });
      }

      const { actor } = actorOf(req);
      const set = { updatedBy: actor };
      for (const change of changes) set[change.field] = change.after;
      // إلغاء المنع يمسح أي حجز معلّق (المستند غير النشط لا يؤثر في القرار أصلًا).
      if (changes.some((c) => c.field === "active" && c.after === false)) {
        set.bookedAt = null;
        set.bookingExpiresAt = null;
      }
      if (changes.length > 0) {
        await Eligibility.updateOne({ _id: record._id }, { $set: set });
      }
      const reason = sanitizeReason(body.reason);
      await writeAudit(
        req,
        changes.map((change) => ({
          entityType: "eligibility",
          entityId: record._id,
          field: change.field,
          before: change.before,
          after: change.after,
          reason,
        })),
      );
      const updated = (await findByIdLean(Eligibility, record._id)) || { ...record, ...set };
      const maps = await eligibilityMapsFor([updated]);
      return res.status(200).json({ success: true, data: await serializeEligibilityWithMeta(updated, maps), changes: changes.length });
    } catch (err) {
      return next(err);
    }
  };

  // ── التحكيمات
  // قائمة مرفقات الطلب بنفس بناء مصانع الطلبات (مستندات Attachment + فهارس الأبحاث)
  const builtAttachmentsList = async (application) => {
    if (!application) return [];
    const docs = await findLean(AttachmentModel, { applicationId: application._id }).catch(() => []);
    const entryIndexById = new Map();
    const entryTitleById = new Map();
    for (const list of [application.internationalResearchEvaluation || [], application.councilApprovedResearch || []]) {
      (list || []).forEach((entry, idx) => {
        const id = String((entry && (entry._id || entry.researchId)) || "");
        if (id && !entryIndexById.has(id)) {
          entryIndexById.set(id, idx);
          entryTitleById.set(id, entry.researchTitle || null);
        }
      });
    }
    return (docs || []).map((att) => {
      const isResearch = Boolean(att.journalEntryId);
      const base = {
        _id: att._id,
        kind: isResearch ? "research" : "item",
        category: att.category,
        url: att.url,
        fileName: att.fileName,
        originalName: att.originalName || att.fileName,
        label: att.label || null,
        displayName: att.label || att.originalName || att.fileName,
        mimeType: att.mimeType,
        isImage: String(att.mimeType || "").startsWith("image/"),
        ...(att.createdAt ? { createdAt: att.createdAt } : {}),
      };
      if (isResearch) {
        const entryId = String(att.journalEntryId);
        return {
          ...base,
          journalEntryId: att.journalEntryId,
          entryIndex: entryIndexById.get(entryId) ?? 0,
          researchTitle: entryTitleById.get(entryId) ?? null,
        };
      }
      return { ...base, itemType: att.itemType ?? null, itemId: att.itemId ?? null };
    });
  };

  // معرّف مركّب لتعيين محكّم بلا مستند تقييم بعد: applicationId__judgeId
  const SYNTHETIC_EVALUATION_SEPARATOR = "__";
  const parseSyntheticEvaluationId = (id) => {
    if (typeof id !== "string" || !id.includes(SYNTHETIC_EVALUATION_SEPARATOR)) return null;
    const [applicationId, judgeId] = id.split(SYNTHETIC_EVALUATION_SEPARATOR);
    return isId(applicationId) && isId(judgeId) ? { applicationId, judgeId } : null;
  };
  const isEvaluationRouteId = (id) => isId(id) || Boolean(parseSyntheticEvaluationId(id));

  const resolveEvaluation = async (evaluationId) => {
    // المعرّف المركّب (تعيين بلا مستند بعد) ليس ObjectId — تخطَّ البحث المباشر كي لا يرمي Mongoose بـ CastError
    if (isId(evaluationId)) {
      for (const entry of registry) {
        const doc = await findByIdLean(entry.Evaluation, evaluationId);
        if (doc) return { entry, evaluation: doc };
      }
    }
    // تعيين محكّم لم يُنشأ له مستند تقييم بعد: تفاصيل فارغة متفILLة من الطلب،
    // وأول حفظ ينشئ المستند الفعلي لهذا التعيين.
    const synthetic = parseSyntheticEvaluationId(evaluationId);
    if (synthetic) {
      const resolvedApp = await resolveApplication(synthetic.applicationId);
      if (resolvedApp && resolvedApp.entry) {
        const { entry, application } = resolvedApp;
        const progress = (application.judgeProgress || []).find((item) =>
          sameId(item.judgeId, synthetic.judgeId),
        );
        if (progress) {
          const existing = await findLean(entry.Evaluation, {
            application: synthetic.applicationId,
            judgeId: synthetic.judgeId,
          }).catch(() => []);
          const realDoc = Array.isArray(existing) && existing[0] ? existing[0] : null;
          if (realDoc) return { entry, evaluation: realDoc };
          return {
            entry,
            synthetic: true,
            evaluation: {
              _id: evaluationId,
              application: synthetic.applicationId,
              judgeId: synthetic.judgeId,
              applicantId: application.applicantId || null,
              awardId: application.awardId || null,
              evaluation: {},
              statusOfJudgment: null,
              createdAt: progress.startedAt || application.createdAt || null,
              lockedByJudgeAt: null,
            },
          };
        }
      }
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
    // مستندات بلا درجة نهائية بعد (أُنشئت فارغة لتوثيق بدء التحكيم) لا تدخل في المتوسط ولا المحكّمين الحاسبين
    const counted = evaluations.filter(
      (ev) =>
        !EXCLUDED_JUDGMENT_STATUSES.includes(ev.statusOfJudgment) &&
        ev.evaluation &&
        ev.evaluation.finalScore !== null &&
        ev.evaluation.finalScore !== undefined,
    );
    const total = counted.reduce((sum, ev) => sum + (Number(ev.evaluation && ev.evaluation.finalScore) || 0), 0);
    const average = counted.length ? round2(total / counted.length) : null;
    const judgmentsBy = [...new Set(counted.map((ev) => String(idOf(ev.judgeId))))];
    await entry.Application.updateOne(
      { _id: applicationId },
      { $set: { judgmentsBy, finalAvgScore: average } },
    );
    await Promise.all(
      evaluations.map((ev) =>
        entry.Evaluation.updateOne(
          { _id: ev._id },
          { $set: { myFinalScore: (ev.evaluation && ev.evaluation.finalScore) ?? null } },
        ),
      ),
    );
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
        // الاسم المحفوظ في الصف هو الأساس؛ حساب وقت القراءة يكون احتياطي للسجلات القديمة.
        fieldLabel: row.fieldLabel || (fieldLabelOf && fieldLabelOf(row)) || null,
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
    // معرّف مركّب بلا مستند تقييم بعد: لا صفوف سجل يمكن أن تكون مكتوبة به (entityId في السجل ObjectId)،
    // فإن وُجد مستند حقيقي لاحقًا اقرأ سجلّه وإلا فالسجل فارغ — بدل خطأ CastError.
    let auditEntityId = entityId;
    let resolvedEvaluation = null;
    if (!isId(entityId)) {
      if (entityType !== "evaluation") return [];
      resolvedEvaluation = await resolveEvaluation(entityId).catch(() => null);
      if (!resolvedEvaluation || resolvedEvaluation.synthetic) return [];
      auditEntityId = String(resolvedEvaluation.evaluation._id);
    }
    // lock/eligibility سجل واحد عبر الزمن: صفوف ما قبل التوحيد entityType:"lock".
    const filter =
      entityType === "lock" || entityType === "eligibility"
        ? { entityType: { $in: ["eligibility", "lock"] }, entityId: auditEntityId }
        : { entityType, entityId: auditEntityId };
    let rows = await findLean(AuditLog, filter);
    rows = [...rows]
      .map((row, index) => ({ row, index }))
      .sort((a, b) => new Date(b.row.at || 0) - new Date(a.row.at || 0) || b.index - a.index)
      .map((item) => item.row);
    let fieldLabelOf = null;
    if (entityType === "lock" || entityType === "eligibility") {
      fieldLabelOf = (row) => {
        if (ELIGIBILITY_FIELD_LABELS[row.field]) return ELIGIBILITY_FIELD_LABELS[row.field];
        if (String(row.field || "").startsWith("participation.")) {
          const leaf = String(row.field).split(".").pop();
          return PARTICIPATION_FIELD_LABELS[leaf] || null;
        }
        return null;
      };
    }
    if (entityType === "evaluation") {
      // إعادة استخدام نفس الحلّ أعلاه بدل بحث ثانٍ في كل موديلات التحكيم
      const resolved =
        resolvedEvaluation || (await resolveEvaluation(auditEntityId).catch(() => null));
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
    // الجائزة والمستخدمون وملاحظات التحكيم مستقلة عن بعضها بعد جلب الطلب — بالتوازي
    // (كانت ست جلبات متسلسلة). معرّف مركّب (بلا مستند بعد) لا يمكن أن توجد له
    // ملاحظات مخزّنة — وتخطّي الاستعلام يمنع CastError
    const [award, users, evaluationNotes] = await Promise.all([
      application ? findByIdLean(Award, application.awardId) : null,
      fetchUsersByIds([
        evaluation.applicantId,
        evaluation.judgeId,
        application && application.applicantId,
      ]),
      isId(evaluation._id)
        ? findLean(ApplicationNote, {
            targetType: "evaluation",
            targetId: evaluation._id,
          }).catch(() => [])
        : [],
    ]);
    const [prizeMap, sectorMap] = await Promise.all([
      fetchTitles(Prize, award ? [award.type] : []),
      fetchTitles(Category, award ? [award.category] : []),
    ]);
    const scope = await resolveAwardScope(award, prizeMap, sectorMap);
    const applicantId = evaluation.applicantId || (application && application.applicantId);
    if (application) application.attachments = await builtAttachmentsList(application);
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
      // نوع الجائزة وبيانات الطلب المرجعية والمرفقات: لعرض تفاصيل التحكيم الاستثنائي
      // بنفس بيانات صفحة تحكيم المحكّم (بيانات مرجعية لكل بند/بحث + مرفقات الطلب).
      entryKey: (entry && entry.key) || null,
      application: application || null,
      groups: buildGroups(evaluation.evaluation || {}, entry, application),
      notesCount: (evaluationNotes || []).length,
      createdAt: evaluation.createdAt || null,
      updatedAt: evaluation.updatedAt || null,
    };
  };

  // قائمة طلبات مختصرة لاختيار هدف ملاحظة من نوع «طلب» في واجهة الإنشاء.

  const updateEligibilityParticipation = async (req, res, next) => {
    try {
      if (!isId(req.params.id)) return fail(res, 400, "INVALID_ID", "معرّف الأهلية غير صالح", "id");
      if (!isId(req.params.participationId)) return fail(res, 400, "INVALID_ID", "معرّف المشاركة غير صالح", "participationId");
      const record = await findByIdLean(Eligibility, req.params.id);
      if (!record) return fail(res, 404, "ELIGIBILITY_NOT_FOUND", "مسند الأهلية غير موجود", "id");
      const rows = Array.isArray(record.participations) ? [...record.participations] : [];
      const index = rows.findIndex((row) => String(row && row._id) === String(req.params.participationId));
      if (index < 0) return fail(res, 404, "PARTICIPATION_NOT_FOUND", "المشاركة غير موجودة", "participationId");

      const body = req.body || {};
      const current = rows[index] || {};
      const nextVal = { ...current };

      // بيانات مرجعية ثابتة لا تتعدل أبدًا: الطلب المرتبط والمتقدم والجائزة الفرعية وتاريخ التسجيل —
      // أي محاولة تغيير ليهم مرفوضة صراحة (PARTICIPATION_FIELD_IMMUTABLE).
      const immutableRefs = [
        ["applicationId", "الطلب المرتبط بالمشاركة"],
        ["userId", "متقدم المشاركة"],
        ["awardId", "الجائزة الفرعية للمشاركة"],
      ];
      for (const [field, label] of immutableRefs) {
        if (body[field] !== undefined && !sameId(body[field], current[field])) {
          return fail(res, 400, "PARTICIPATION_FIELD_IMMUTABLE", `لا يمكن تغيير ${label}، فهو بيان ثابت للمشاركة`, field);
        }
      }
      if (body.createdAt !== undefined) {
        const sentAt = body.createdAt ? new Date(body.createdAt).getTime() : null;
        const currentAt = current.createdAt ? new Date(current.createdAt).getTime() : null;
        if (sentAt !== currentAt) {
          return fail(res, 400, "PARTICIPATION_FIELD_IMMUTABLE", "لا يمكن تغيير تاريخ تسجيل المشاركة، فهو بيان ثابت لها", "createdAt");
        }
      }
      // sectorId يقبل الفراغ null زي prizeId.
      const optionalRef = (field, label) => {
        if (body[field] === undefined) return true;
        if (body[field] === null || String(body[field]).trim() === "") {
          nextVal[field] = null;
          return true;
        }
        if (!isId(String(body[field]))) {
          fail(res, 400, "INVALID_ID", `${label} غير صالح`, field);
          return false;
        }
        nextVal[field] = String(body[field]);
        return true;
      };
      if (!optionalRef("sectorId", "معرّف القطاع")) return undefined;

      if (body.prizeId !== undefined) {
        if (body.prizeId === null || String(body.prizeId).trim() === "") {
          nextVal.prizeId = null;
        } else if (!isId(String(body.prizeId))) {
          return fail(res, 400, "INVALID_ID", "معرّف الجائزة غير صالح", "prizeId");
        } else {
          nextVal.prizeId = body.prizeId;
        }
      }

      if (body.submissionYear !== undefined) {
        const year = Number(body.submissionYear);
        if (!Number.isInteger(year) || year < 1900 || year > 3000) {
          return fail(res, 400, "INVALID_YEAR", "سنة التقديم يجب أن تكون رقمًا صحيحًا بين 1900 و3000", "submissionYear");
        }
        nextVal.submissionYear = year;
      }

      if (body.submittedAt !== undefined) {
        if (body.submittedAt === null || String(body.submittedAt).trim() === "") {
          return fail(res, 400, "INVALID_DATE", "تاريخ التقديم مطلوب", "submittedAt");
        }
        const date = new Date(body.submittedAt);
        if (Number.isNaN(date.getTime())) {
          return fail(res, 400, "INVALID_DATE", "تاريخ التقديم غير صالح", "submittedAt");
        }
        nextVal.submittedAt = date;
      }

      if (body.applicationStatus !== undefined) {
        const status = String(body.applicationStatus || "").trim();
        if (!status) return fail(res, 400, "INVALID_STATUS", "حالة الطلب مطلوبة", "applicationStatus");
        nextVal.applicationStatus = status;
      }

      if (body.source !== undefined) {
        const source = String(body.source || "").trim();
        if (!["submission"].includes(source)) {
          return fail(res, 400, "INVALID_SOURCE", "مصدر المشاركة غير صالح", "source");
        }
        nextVal.source = source;
      }

      if (body.note !== undefined) {
        if (body.note === null || String(body.note).trim() === "") nextVal.note = null;
        else nextVal.note = String(body.note).trim().slice(0, 1000);
      }

      const editableFields = [
        "prizeId",
        "sectorId",
        "submissionYear",
        "submittedAt",
        "applicationStatus",
        "source",
        "note",
      ];
      const changes = [];
      for (const field of editableFields) {
        const before = current[field] ?? null;
        const after = nextVal[field] ?? null;
        let equal = false;
        if (field === "submittedAt") {
          const b = before ? new Date(before).getTime() : null;
          const a = after ? new Date(after).getTime() : null;
          equal = b === a;
        } else if (field === "submissionYear") {
          equal = Number(before) === Number(after);
        } else {
          equal = String(before ?? "") === String(after ?? "");
        }
        if (!equal) changes.push({ field, before, after });
      }

      if (changes.length === 0) {
        const maps = await eligibilityMapsFor([record]);
        return res.status(200).json({ success: true, data: await serializeEligibilityWithMeta(record, maps), changes: 0 });
      }

      const { actor } = actorOf(req);
      const now = nowFn();
      nextVal.manuallyEditedAt = now;
      nextVal.manuallyEditedBy = actor || null;
      rows[index] = nextVal;

      await Eligibility.updateOne(
        { _id: record._id },
        { $set: { participations: rows, updatedBy: actor || null } },
      );

      const reason = sanitizeReason(body.reason);
      await writeAudit(
        req,
        changes.map((change) => ({
          entityType: "eligibility",
          entityId: record._id,
          field: `participation.${String(req.params.participationId)}.${change.field}`,
          before: change.before,
          after: change.after,
          reason,
        })),
      );

      const updated = (await findByIdLean(Eligibility, record._id)) || { ...record, participations: rows };
      const maps = await eligibilityMapsFor([updated]);
      return res.status(200).json({ success: true, data: await serializeEligibilityWithMeta(updated, maps), changes: changes.length });
    } catch (err) {
      return next(err);
    }
  };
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
      // فلتر الحالة يُدفع لقاعدة البيانات لكل موديل بدل جلبه كله ثم تصفيته
      const statusValuesPre = splitComma(statusFilter);
      const appFilter = statusValuesPre.length
        ? { status: statusValuesPre.length > 1 ? { $in: statusValuesPre } : statusValuesPre[0] }
        : {};
      const groups = await Promise.all(
        [...registry.map((entry) => entry.Application), ...scientificApplicationModels]
          .filter(Boolean)
          .map(async (Model) => (await findLean(Model, appFilter)) || []),
      );
      const collected = groups.flat();
      const awardMap = await fetchAwardsByIds(collected.map((a) => a.awardId));
      const [prizeMap, sectorMap, users] = await Promise.all([
        fetchTitles(Prize, [...awardMap.values()].map((a) => a.type)),
        fetchTitles(Category, [...awardMap.values()].map((a) => a.category)),
        fetchUsersByIds(collected.map((a) => a.applicantId)),
      ]);

      const applicantParamIds = applicantFilterIds(req.query);
      const prizeValuesPre = splitComma(prizeFilter);
      const sectorValuesPre = splitComma(sectorFilter);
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
        const statusValues = statusValuesPre;
        if (statusValues.length && !statusValues.includes(String(application.status || ""))) continue;
        const award = application.awardId ? awardMap.get(String(application.awardId)) : null;
        const scope = await resolveAwardScope(award, prizeMap, sectorMap);
        if (prizeValuesPre.length && !prizeValuesPre.includes(scope.prizeId)) continue;
        if (sectorValuesPre.length && !sectorValuesPre.includes(scope.sectorId)) continue;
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

      // فلاتر المحكّم وحالة الحكم تُدفع لقاعدة البيانات لكل موديل تحكيم
      const evalFilter = {};
      if (judgeValues.length) {
        evalFilter.judgeId = judgeValues.length > 1 ? { $in: judgeValues } : judgeValues[0];
      }
      const judgmentValuesPre = splitComma(judgmentFilter);
      if (judgmentValuesPre.length) {
        evalFilter.statusOfJudgment =
          judgmentValuesPre.length > 1 ? { $in: judgmentValuesPre } : judgmentValuesPre[0];
      }
      const prizeValuesPre = splitComma(prizeFilter);
      const sectorValuesPre = splitComma(sectorFilter);
      const judgingValuesPre = splitComma(judgingFilter);

      // التحكيمات وكل الطلبات مرة واحدة بالتوازي — كان الطلب يُجلب ثلاث مرات
      // (خريطة بالمعرّفات + احتياطي متسلسل لكل ناقص + جلب كامل للصفوف التركيبية).
      const [evalGroups, appGroups] = await Promise.all([
        Promise.all(
          registry.map(async (entry) => ({
            entry,
            rows: (await findLean(entry.Evaluation, evalFilter)) || [],
          })),
        ),
        Promise.all(
          registry.map(async (entry) => ({
            entry,
            rows: (await findLean(entry.Application, {}).catch(() => [])) || [],
          })),
        ),
      ]);
      const collected = evalGroups.flatMap(({ entry, rows }) =>
        rows.map((evaluation) => ({ entry, evaluation })),
      );
      const allApplications = appGroups.flatMap(({ entry, rows }) =>
        rows.map((application) => ({ entry, application })),
      );
      const applicationsMap = new Map(
        allApplications.map(({ application }) => [String(application._id), application]),
      );
      // المجموعات عبر application.awardId عند غياب awardId على التحكيم؛
      // احتياطي دفعة واحدة لأي طلب مش في الريجستري (كالموديل العلمي).
      const applicationIds = [
        ...new Set(collected.map((item) => String(item.evaluation.application || ""))),
      ].filter((id) => id && id !== "null" && id !== "undefined");
      const missingAppIds = applicationIds.filter((id) => !applicationsMap.has(id));
      if (missingAppIds.length) {
        const extraApps = await fetchApplicationsByIds(missingAppIds);
        for (const [k, v] of extraApps) if (!applicationsMap.has(k)) applicationsMap.set(k, v);
      }

      const awardMap = await fetchAwardsByIds([
        ...collected.map((item) => item.evaluation.awardId),
        ...collected.map((item) => {
          const app = applicationsMap.get(String(item.evaluation.application || ""));
          return app && app.awardId;
        }),
        ...allApplications.map((item) => item.application && item.application.awardId),
      ]);
      const [prizeMap, sectorMap] = await Promise.all([
        fetchTitles(Prize, [...awardMap.values()].map((a) => a.type)),
        fetchTitles(Category, [...awardMap.values()].map((a) => a.category)),
      ]);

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
        if (prizeValuesPre.length && !prizeValuesPre.includes(scope.prizeId)) continue;
        if (sectorValuesPre.length && !sectorValuesPre.includes(scope.sectorId)) continue;
        if (judgeValues.length && !judgeValues.includes(String(idOf(evaluation.judgeId)))) continue;
        const judgingStatus = judgingStatusOf(application, evaluation.judgeId);
        if (judgingValuesPre.length && !judgingValuesPre.includes(judgingStatus)) continue;
        if (
          judgmentValuesPre.length &&
          !judgmentValuesPre.includes(String(evaluation.statusOfJudgment || ""))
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

      // تعيينات المحكّمين بلا مستند تقييم بعد تُعرض كصفوف تركيبية بكل بياناتها المعروفة
      // (allApplications وawardMap جُلبا أعلاه مرة واحدة — لا إعادة جلب هنا)
      const evaluatedKeys = new Set(
        collected.map(
          ({ entry, evaluation }) =>
            `${entry.key}|${evaluation.application}|${idOf(evaluation.judgeId)}`,
        ),
      );
      for (const { entry, application } of allApplications) {
        for (const progress of application.judgeProgress || []) {
          const judgeId = idOf(progress.judgeId);
          if (!judgeId) continue;
          if (evaluatedKeys.has(`${entry.key}|${application._id}|${judgeId}`)) continue;
          if (
            evaluationApplicantParamIds.size &&
            !evaluationApplicantParamIds.has(String(idOf(application.applicantId)))
          ) {
            continue;
          }
          if (search) {
            const applicantMatch =
              matchedUserIds && matchedUserIds.has(String(idOf(application.applicantId)));
            const judgeMatch = matchedUserIds && matchedUserIds.has(String(judgeId));
            const codeMatch =
              application.referenceCode &&
              String(application.referenceCode).toLowerCase().includes(search.toLowerCase());
            if (!applicantMatch && !judgeMatch && !codeMatch) continue;
          }
          const award = application.awardId ? awardMap.get(String(application.awardId)) : null;
          const scope = await resolveAwardScope(award, prizeMap, sectorMap);
          if (prizeValuesPre.length && !prizeValuesPre.includes(scope.prizeId)) continue;
          if (sectorValuesPre.length && !sectorValuesPre.includes(scope.sectorId)) continue;
          if (judgeValues.length && !judgeValues.includes(String(judgeId))) continue;
          const judgingStatus = progress.status || "not_started";
          if (judgingValuesPre.length && !judgingValuesPre.includes(judgingStatus)) continue;
          if (judgmentFilter) continue;
          const createdAt = progress.startedAt || application.createdAt || null;
          if (!inDateRange(createdAt, range)) continue;
          if (!applicationsMap.has(String(application._id))) applicationsMap.set(String(application._id), application);
          items.push({
            entry,
            evaluation: {
              _id: `${application._id}${SYNTHETIC_EVALUATION_SEPARATOR}${judgeId}`,
              application: application._id,
              judgeId: progress.judgeId,
              applicantId: application.applicantId || null,
              awardId: application.awardId || null,
              evaluation: {},
              statusOfJudgment: null,
              createdAt,
            },
            application,
            award,
            scope,
            judgingStatus,
          });
        }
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
        // ملاحظات الصفوف المعروضة فقط (بمعرّفات حقيقية) بدل كل ملاحظات التحكيمات
        const pagedRealIds = [
          ...new Set(paged.map((item) => String(item.evaluation._id)).filter((id) => isId(id))),
        ];
        const evaluationNotes = pagedRealIds.length
          ? await findLean(ApplicationNote, {
              targetType: "evaluation",
              targetId: { $in: pagedRealIds },
            }).catch(() => [])
          : [];
        for (const note of evaluationNotes || []) {
          const key = String(idOf(note.targetId));
          notesCountByEvaluation.set(key, (notesCountByEvaluation.get(key) || 0) + 1);
        }
      }

      return res.status(200).json({
        success: true,
        data: paged.map(({ evaluation, application, scope, judgingStatus }) => {
          const subtotals = researchSubtotals(evaluation.evaluation || {});
          return {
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
            researchScoreTotal: subtotals.researchScoreTotal,
            researcherRoleScoreTotal: subtotals.researcherRoleScoreTotal,
            notesCount: notesCountByEvaluation.get(String(evaluation._id)) || 0,
            createdAt: evaluation.createdAt || null,
          };
        }),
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
      if (!isEvaluationRouteId(req.params.id)) return fail(res, 400, "INVALID_ID", "معرّف التحكيم غير صالح", "id");
      const resolved = await resolveEvaluation(req.params.id);
      if (!resolved) return fail(res, 404, "EVALUATION_NOT_FOUND", "التحكيم غير موجود", "id");
      const [detail, history] = await Promise.all([
        buildEvaluationDetail(resolved),
        historyFor("evaluation", resolved.evaluation._id),
      ]);
      detail.history = history;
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
    // بلا مستند تقييم بعد (معرّف مركّب): لا تحديث ممكن هنا — يُنشأ المستند لاحقًا في updateEvaluation
    // (مع lockedByJudgeAt عند الإنهاء) بدل CastError على فلتر _id غير صالح.
    if (Object.keys(updates).length > 0 && isId(evaluation._id)) {
      await entry.Evaluation.updateOne({ _id: evaluation._id }, { $set: updates });
    }
    if (Object.keys(appUpdates).length > 0 && entry.Application) {
      await entry.Application.updateOne({ _id: application._id }, { $set: appUpdates });
    }
    return changes;
  };

  const updateEvaluation = async (req, res, next) => {
    try {
      if (!isEvaluationRouteId(req.params.id)) return fail(res, 400, "INVALID_ID", "معرّف التحكيم غير صالح", "id");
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

      const reason = sanitizeReason(body.reason);
      const application =
        (entry.Application && (await findByIdLean(entry.Application, evaluation.application))) || null;

      let computed;
      try {
        computed = validateAndRecompute(
          evaluation.evaluation || {},
          payloadEvaluation,
          entry,
          application,
        );
      } catch (err) {
        if (err && err.status === 400) {
          return fail(res, 400, err.code || "SCORE_INVALID", err.message, err.field || "evaluation", "يُرجى مراجعة درجة المعيار المذكور قبل الحفظ.");
        }
        throw err;
      }

      // السبب اختياري: يُحفَظ في سجل الحركات إن كُتب، والحفظ يتم بدونه.
      const verdictChanged =
        hasVerdict && verdictValue !== (evaluation.statusOfJudgment || null);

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

      let persistedEvaluationId = evaluation._id;
      const existingEvaluationDoc = isId(evaluation._id)
        ? await findByIdLean(entry.Evaluation, evaluation._id)
        : null;
      if (computed.changes.length > 0 || verdictChanges.length > 0 || judgingChanges.length > 0) {
        const set = {};
        if (computed.changes.length > 0) set.evaluation = computed.next;
        if (verdictChanges.length > 0) set.statusOfJudgment = verdictValue;
        if (existingEvaluationDoc) {
          if (Object.keys(set).length > 0) {
            await entry.Evaluation.updateOne({ _id: evaluation._id }, { $set: set });
          }
        } else {
          // أول حفظ لهذا التعيين: إنشاء مستند التقييم الفعلي له — بما فيه توثيق بدء التحكيم وحده
          // (كي يُكتب سجل التدقيق بمعرّف حقيقي بدل المركّب). بلا تغيير درجات يُحفظ كائن الدرجات كما هو
          // (فارغ غالبًا) فلا تدخل درجة صفر وهمية في متوسط الطلب.
          const created = await entry.Evaluation.create({
            application: evaluation.application,
            judgeId: evaluation.judgeId,
            applicantId: evaluation.applicantId || undefined,
            awardId: evaluation.awardId || undefined,
            evaluation: computed.changes.length > 0 ? computed.next : evaluation.evaluation || {},
            ...(verdictValue ? { statusOfJudgment: verdictValue } : {}),
            // إنهاء مباشر من «لم يبدأ» بلا مستند سابق: القفل يُضبط عند الإنشاء (تخطّاه applyJudgingStatus لعدم وجود مستند)
            ...(body.judgingStatus === "finished" ? { lockedByJudgeAt: nowFn() } : {}),
          });
          persistedEvaluationId = created._id;
        }
      }

      // الدرجة النهائية تُعاد حسابها من البنود؛ تغيّرها يُسجَّل كحقل مستقل.
      const finalBefore = evaluation.evaluation?.finalScore ?? null;
      const finalAfter = computed.next?.finalScore ?? null;
      if (finalBefore !== null && finalAfter !== null && Number(finalBefore) !== Number(finalAfter)) {
        computed.changes.push({ field: "evaluation.finalScore", before: finalBefore, after: finalAfter });
      }

      // اسم المعيار من إعداد الجائزة يُحفظ مع الصف؛ وما كان عربياً يُترك لخريطة الأسماء.
      const labelOfChange = (field) => {
        if (!String(field || "").startsWith("evaluation.")) return null;
        const label = labelFor(entry.scoring, String(field).slice("evaluation.".length));
        return /[؀-ۿ]/.test(String(label || "")) ? label : null;
      };

      const allChanges = [...computed.changes, ...judgingChanges, ...verdictChanges];
      await writeAudit(
        req,
        allChanges.map((change) => ({
          entityType: "evaluation",
          entityId: persistedEvaluationId,
          field: change.field,
          label: labelOfChange(change.field),
          before: change.before,
          after: change.after,
          reason,
        })),
      );

      if (application) await refreshApplicationScores(entry, application._id);

      const fresh = await resolveEvaluation(persistedEvaluationId);
      const detail = await buildEvaluationDetail(fresh || resolved);
      detail.history = await historyFor("evaluation", persistedEvaluationId);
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
  // المصدر الوحيد للجمهور هو visibility؛ عند غيابه يُشتق من
  // visibleToApplicant والمنشئ: ظاهر ← applicant،
  // مخفي ← judge، ومخفي من مدير نظام ← internal.
  const visibilityOf = (note, creatorMap) => {
    if (note && ALL_VISIBILITIES.includes(note.visibility)) return normalizeVisibility(note.visibility);
    if (note && note.visibleToApplicant === false) {
      const creatorId = note.createdBy ? String(idOf(note.createdBy)) : null;
      const creator = creatorId && creatorMap ? creatorMap.get(creatorId) : null;
      if (creator && (creator.role === "admin" || creator.role === "supervisor")) return "internal";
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
      // تحكيم بلا مستند بعد يُقبل بمعرّفه المركّب ويُنشأ مستنده الفعلي عند الحفظ أدناه
      const targetIsSyntheticEvaluation =
        targetType === "evaluation" && Boolean(parseSyntheticEvaluationId(targetId));
      if (!isId(targetId) && !targetIsSyntheticEvaluation) {
        return fail(res, 400, "INVALID_ID", "معرّف الهدف غير صالح", "targetId");
      }
      if (!noteBody) return fail(res, 400, "NOTE_BODY_REQUIRED", "نص الملاحظة مطلوب", "body");
      if (noteBody.length > 2000) {
        return fail(res, 400, "NOTE_TOO_LONG", "الملاحظة يجب ألا تتجاوز 2000 حرف", "body");
      }

      let applicationId = null;
      let applicantId = null;
      let applicationDoc = null;
      let judgeId = null;
      let evaluationAwardId = null;
      let storedTargetId = targetId;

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
        if (resolved.synthetic) {
          // أول ربط بهذا التعيين: إنشاء مستند التقييم الفعلي ليُخزَّن بمعرّفه الحقيقي
          const created = await resolved.entry.Evaluation.create({
            application: resolved.evaluation.application,
            judgeId: resolved.evaluation.judgeId,
            applicantId: resolved.evaluation.applicantId || undefined,
            awardId: resolved.evaluation.awardId || undefined,
            evaluation: resolved.evaluation.evaluation || {},
          });
          storedTargetId = String(created._id);
        }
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
      // (مخفي + منشئ مدير نظام ← internal، وإلا judge).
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
            : actorRole === "admin" || actorRole === "supervisor"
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
        targetId: storedTargetId,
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
          ? { entityType: "evaluation", entityId: storedTargetId }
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
      // ليبل هدف كل ملاحظة بالتوازي (كانت متسلسلة: بحثان لكل ملاحظة)
      const labelEntries = await Promise.all(
        paged.map(async (note) => [String(note._id), await noteTargetLabel(note)]),
      );
      const labels = new Map(labelEntries);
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
  // تُرجّع البيانات فقط — تُستخدم في /api/judge-notes وأيضًا مع ملاحظات
  // طلبات المحكم نفسه في /api/application-notes.
  const collectJudgeNotes = async (userId, range) => {
    const ownEvaluationIds = new Set();
    const ownApplicationIds = new Set();
      // كل موديلات الريجستري بالتوازي (تحكيمات المحكّم + طلباته المسندة)
      const perEntry = await Promise.all(
        registry.map(async (entry) => {
          let rows = [];
          try {
            rows = await findLean(entry.Evaluation, { judgeId: userId });
          } catch {
            rows = [];
          }
          let assigned = [];
          // التعيين على الطلب نفسه (judgmentIds) — قد لا يوجد مستند تقييم بعد،
          // فملاحظة المحكّم على الطلب يجب أن تصل حتى قبل بدء التحكيم.
          if (entry.Application) {
            try {
              assigned = await findLean(entry.Application, { judgmentIds: userId });
            } catch {
              assigned = [];
            }
          }
          return { rows: rows || [], assigned: assigned || [] };
        }),
      );
      for (const { rows, assigned } of perEntry) {
        for (const row of rows) {
          ownEvaluationIds.add(String(row._id));
          if (row.application) ownApplicationIds.add(String(idOf(row.application)));
        }
        for (const row of assigned) ownApplicationIds.add(String(idOf(row._id)));
      }
      const allNotes = await findLean(ApplicationNote, {});
      const targeted = (allNotes || []).filter(
        (n) =>
          (n.targetType === "judge" && sameId(n.targetId, userId)) ||
          (n.targetType === "evaluation" && ownEvaluationIds.has(String(idOf(n.targetId)))) ||
          // ملاحظة على طلبٍ بعينه بجمهور المحكّم — تصل للمحكّم المعيَّن على الطلب
          // نفسه (من تحكيماته) حتى تظهر على كارت الطلب في «المسندة إليّ».
          (n.targetType === "application" &&
            n.application &&
            ownApplicationIds.has(String(idOf(n.application)))),
      );
      const creatorMap = await fetchUsersByIds(targeted.map((n) => n.createdBy));
      // جمهور المحكم فقط: لا ملاحظات المتقدم ولا الداخلية تصل له.
      let notes = targeted.filter((n) => visibilityOf(n, creatorMap) === "judge");
      if (range) notes = notes.filter((n) => inDateRange(n.createdAt, range));
      notes = [...notes].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      const labels = await Promise.all(
        notes.map(async (note) => [note, await noteTargetLabel(note)]),
      );
      return labels.map(([note, label]) => serializeNote(note, creatorMap, label));
  };

  const listJudgeNotes = async (req, res, next) => {
    try {
      const userId = req.user && (req.user._id || req.user.id);
      if (!userId) return fail(res, 401, "UNAUTHENTICATED", "يجب تسجيل الدخول أولًا");
      const range = parseDateRange(res, req.query);
      if (!range) return undefined;
      const data = await collectJudgeNotes(userId, range);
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
    // نفس المسار يخدم ملاحظات المتقدم. المحكم قد يكون متقدمًا أيضًا
    // (جائزة النشر العلمي)، فبنرجّع له ملاحظات طلباته مع ملاحظات المحكم.
    try {
      const userId = req.user && (req.user._id || req.user.id);
      if (!userId) return fail(res, 401, "UNAUTHENTICATED", "يجب تسجيل الدخول أولًا");
      let notes = await findLean(ApplicationNote, { applicant: userId });
      const creatorMap = await fetchUsersByIds((notes || []).map((n) => n.createdBy));
      // جمهور المتقدم فقط — visibility هو المصدر، وvisibleToApplicant مشتق منه.
      notes = (notes || []).filter((n) => visibilityOf(n, creatorMap) === "applicant");
      const data = notes.map((note) => serializeNote(note, creatorMap));

      if (req.user.role === "judge") {
        const judgeNotes = await collectJudgeNotes(userId, null);
        const seen = new Set(data.map((note) => String(note._id)));
        for (const note of judgeNotes) {
          if (!seen.has(String(note._id))) data.push(note);
        }
      }

      data.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      return res.status(200).json({
        success: true,
        data,
        total: data.length,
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
      if (!isId(entityId)) {
        // سجل تحكيم بلا مستند بعد (معرّف مركّب): فارغ صالح بدل 400 — فتح «السجل» لا يجب أن يخطئ.
        const syntheticEval = entityType === "evaluation" ? parseSyntheticEvaluationId(entityId) : null;
        if (!syntheticEval) return fail(res, 400, "INVALID_ID", "معرّف السجل غير صالح", "entityId");
      }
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

  // استرجاع حقل أهلية: السنون والسبب بس — النطاق والحالة والإنشاء غير قابلة للاسترجاع.
  const restoreEligibilityField = async (req, res, audit) => {
    if (
      audit.field === "created" ||
      audit.field === "active" ||
      !ELIGIBILITY_EDITABLE_FIELDS.includes(audit.field)
    ) {
      return restoreUnsafe(res, "لا يمكن استرجاع هذا الحقل على مستند الأهلية");
    }
    const record = await findByIdLean(Eligibility, audit.entityId);
    if (!record || record.active === false) {
      return restoreUnsafe(res, "المستند غير نشط ولا يمكن استرجاع أي حقل منه");
    }
    const storageField = audit.field;
    const beforeValue = audit.before;
    const currentValue = record[storageField] ?? null;
    const equal =
      storageField === "nextEligibleYear" || storageField === "lastParticipationYear"
        ? Number(currentValue) === Number(beforeValue)
        : String(currentValue ?? "") === String(beforeValue ?? "");
    if (equal) {
      return res.status(200).json({
        success: true,
        data: await serializeEligibilityWithMeta(record, await eligibilityMapsFor([record])),
        restored: false,
      });
    }
    let afterValue = beforeValue;
    if (storageField === "nextEligibleYear") {
      if (beforeValue === null || beforeValue === undefined || String(beforeValue).trim() === "") {
        return restoreUnsafe(res, "قيمة سنة الإفراج السابقة غير صالحة للاسترجاع");
      }
      afterValue = parseEligibilityYear(res, beforeValue, "nextEligibleYear", "سنة الإفراج");
      if (afterValue === undefined) return undefined;
    }
    if (storageField === "lastParticipationYear") {
      if (beforeValue === null || beforeValue === undefined || String(beforeValue).trim() === "") {
        afterValue = null;
      } else {
        afterValue = parseEligibilityYear(res, beforeValue, "lastParticipationYear", "سنة آخر مشاركة");
        if (afterValue === undefined) return undefined;
      }
    }
    const { actor } = actorOf(req);
    const set = { [storageField]: afterValue, updatedBy: actor };
    await Eligibility.updateOne({ _id: record._id }, { $set: set });
    const reason = sanitizeReason(req.body && req.body.reason);
    const [restoredAudit] = await writeAudit(req, [
      {
        entityType: "eligibility",
        entityId: record._id,
        field: storageField,
        before: currentValue,
        after: afterValue,
        reason,
      },
    ]);
    const updated = (await findByIdLean(Eligibility, record._id)) || record;
    return res.status(200).json({
      success: true,
      data: await serializeEligibilityWithMeta(updated, await eligibilityMapsFor([updated])),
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
    if (relative.startsWith("notes.")) {
      // استرجاع ملاحظة معيار/قسم واحدة عبر نفس إعادة الحساب (بدون أي إجمالي).
      const noteKey = relative.slice("notes.".length);
      const sectionKeys = new Set(Object.keys(leaves).map((p) => p.split(".")[0]));
      const rowKeys = new Set();
      for (const arrayKey of ["researchScores", "councilApproved"]) {
        for (const row of Array.isArray(current[arrayKey]) ? current[arrayKey] : []) {
          const researchId = String((row && row.researchId) || "");
          if (researchId) {
            rowKeys.add(`${arrayKey}.${researchId}`);
            rowKeys.add(`${arrayKey}.${researchId}.note`);
          }
        }
      }
      const isLeaf =
        leaves[noteKey] !== undefined &&
        noteKey !== "finalScore" &&
        !noteKey.endsWith(".total");
      if (!isLeaf && !sectionKeys.has(noteKey) && !rowKeys.has(noteKey)) {
        return restoreUnsafe(res, "ملاحظة هذا الحقل لم تعد موجودة في هذا التحكيم");
      }
      payload = { notes: { [noteKey]: audit.before ?? "" } };
    } else if (researchMatch) {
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

    const evaluationApplication =
      (entry.Application &&
        (await findByIdLean(entry.Application, evaluation.application))) ||
      null;
    let computed;
    try {
      computed = validateAndRecompute(current, payload, entry, evaluationApplication);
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
        return restoreEligibilityField(req, res, audit);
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

  // عدد الكيانات المتميزة عليها تعديل فعلي في السجل (لكروت «معدّلة»).
  const distinctEditedIds = async (entityType) => {
    try {
      if (typeof AuditLog.distinct === "function") {
        const ids = await AuditLog.distinct("entityId", { entityType });
        if (Array.isArray(ids)) return ids;
      }
    } catch {
      // احتياطي: derive من صفوف السجل (نفس النتيجة، IDs متميزة).
    }
    const rows = await findLean(AuditLog, { entityType });
    return [...new Set((rows || []).map((row) => String(idOf(row.entityId))))].filter(Boolean);
  };

  // مسار سريع للأعداد بلا فلاتر (حالة الفرونت: getCounts() عارٍ): جلب واحد لكل
  // كولكشن بالتوازي ثم تقسيم في الذاكرة — بدل استدعاء كل قائمة حتى 18 مرة
  // (كل مرة تجلب كل السجلات وتُجمّعها بالكامل). النتيجة بنفس شكل المسار العام
  // تمامًا، مع إضافات توافقية: eligibility.expired وسنوات الأهلية المتميزة
  // (تُغني الفرونت عن جلب قائمة الأهلية كاملة limit=1000 لحساب الكروت والسنين).
  const computeCountsFast = async () => {
    const [eligibilityDocs, noteDocs, registryAppGroups, scientificAppGroups, evalGroups] =
      await Promise.all([
        findLean(Eligibility, {}),
        findLean(ApplicationNote, {}),
        Promise.all(
          registry.map(async (entry) => ({
            entry,
            rows: (await findLean(entry.Application, {}).catch(() => [])) || [],
          })),
        ),
        Promise.all(
          (scientificApplicationModels || []).map(
            async (Model) => (await findLean(Model, {}).catch(() => [])) || [],
          ),
        ),
        Promise.all(
          registry.map(async (entry) => ({
            entry,
            rows: (await findLean(entry.Evaluation, {}).catch(() => [])) || [],
          })),
        ),
      ]);

    const currentYear = yearOfDate(new Date()) || new Date().getFullYear();
    let eligibilityActive = 0;
    let eligibilityInactive = 0;
    let eligibilityExpired = 0;
    const nextYears = new Set();
    const lastYears = new Set();
    for (const doc of eligibilityDocs || []) {
      if (doc.active !== false) {
        eligibilityActive++;
        if (Number(doc.nextEligibleYear) <= currentYear) eligibilityExpired++;
      } else {
        eligibilityInactive++;
      }
      if (Number.isFinite(Number(doc.nextEligibleYear)) && doc.nextEligibleYear != null) {
        nextYears.add(Number(doc.nextEligibleYear));
      }
      if (Number.isFinite(Number(doc.lastParticipationYear)) && doc.lastParticipationYear != null) {
        lastYears.add(Number(doc.lastParticipationYear));
      }
    }
    const eligibilityTotal = eligibilityActive + eligibilityInactive;

    const activeNotes = (noteDocs || []).filter((n) => n.status !== "archived");
    const creatorMap = await fetchUsersByIds(activeNotes.map((n) => n.createdBy));
    let notesVisible = 0;
    let notesJudge = 0;
    for (const note of activeNotes) {
      const visibility = visibilityOf(note, creatorMap);
      if (visibility === "applicant") notesVisible++;
      if (visibility === "judge") notesJudge++;
    }

    const registryApps = registryAppGroups.flatMap((g) => g.rows);
    const allApps = [...registryApps, ...scientificAppGroups.flat()];
    const applicationStatuses = [
      "draft", "pending", "under_review", "evaluated", "grievance", "grievance_editing", "finished",
    ];
    const applicationStateCounts = {};
    for (const status of applicationStatuses) applicationStateCounts[status] = 0;
    for (const app of allApps) {
      if (app.status in applicationStateCounts) applicationStateCounts[app.status]++;
    }

    const applicationsMap = new Map(
      registryApps.map((app) => [String(app._id), app]),
    );
    const evaluatedKeys = new Set();
    const evalByStatus = { not_started: 0, started: 0, finished: 0 };
    let evaluationsTotal = 0;
    for (const { entry, rows } of evalGroups) {
      for (const evaluation of rows) {
        evaluationsTotal++;
        evaluatedKeys.add(
          `${entry.key}|${evaluation.application}|${idOf(evaluation.judgeId)}`,
        );
        const status = judgingStatusOf(
          applicationsMap.get(String(evaluation.application || "")) || null,
          evaluation.judgeId,
        );
        if (status in evalByStatus) evalByStatus[status]++;
      }
    }
    for (const { entry, rows } of registryAppGroups) {
      for (const application of rows) {
        for (const progress of application.judgeProgress || []) {
          const judgeId = idOf(progress.judgeId);
          if (!judgeId) continue;
          if (evaluatedKeys.has(`${entry.key}|${application._id}|${judgeId}`)) continue;
          evaluationsTotal++;
          const status = progress.status || "not_started";
          if (status in evalByStatus) evalByStatus[status]++;
        }
      }
    }

    const [evaluationEditedIds, applicationEditedIds] = await Promise.all([
      distinctEditedIds("evaluation"),
      distinctEditedIds("application"),
    ]);

    return {
      eligibility: eligibilityTotal,
      evaluations: evaluationsTotal,
      notes: activeNotes.length,
      applications: allApps.length,
      evaluationsEdited: evaluationEditedIds.length,
      applicationsEdited: applicationEditedIds.length,
      byState: {
        eligibility: {
          total: eligibilityTotal,
          active: eligibilityActive,
          inactive: eligibilityInactive,
          expired: eligibilityExpired,
        },
        evaluations: {
          total: evaluationsTotal,
          not_started: evalByStatus.not_started,
          started: evalByStatus.started,
          finished: evalByStatus.finished,
          pending: evalByStatus.started + evalByStatus.not_started,
          edited: evaluationEditedIds.length,
        },
        notes: {
          total: activeNotes.length,
          visible: notesVisible,
          hidden: activeNotes.length - notesVisible,
          judge: notesJudge,
        },
        applications: {
          total: allApps.length,
          ...applicationStateCounts,
          edited: applicationEditedIds.length,
        },
      },
      eligibilityYears: {
        nextEligibleYears: [...nextYears].sort((a, b) => a - b),
        lastParticipationYears: [...lastYears].sort((a, b) => a - b),
      },
    };
  };

  // الأعداد من نفس مسارات القوائم وبنفس فلاترها (from/to وغيرها) حتى لا تخالف
  // أرقام الهيرو الجداول المفلترة؛ وعدد الطلبات من الريجستري الفعلي لا من سجل التدقيق.
  const getCounts = async (req, res, next) => {
    try {
      const query = req.query || {};
      const hasAnyFilter = Object.values(query).some(
        (v) => v !== undefined && v !== null && String(v).trim() !== "",
      );
      if (!hasAnyFilter) {
        return res.status(200).json({ success: true, data: await computeCountsFast() });
      }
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

      const eligibilityQuery = pick([
        "from", "to", "search", "q", "prize", "prizeId", "sector", "sectorId",
        "year", "nextEligibleYear", "lastParticipationYear", "lastYear",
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

      let eligibilityTotal;
      let evaluations;
      let notes;
      let applications;
      let byState;
      let evaluationsEdited = 0;
      let applicationsEdited = 0;
      try {
        // الأعداد الأساسية الأربعة مستقلة — بالتوازي بدل أربعة جلبات كاملة متسلسلة
        [eligibilityTotal, evaluations, notes, applications] = await Promise.all([
          countViaList(listEligibility, { ...eligibilityQuery, active: pick(["active"]).active ?? "all" }),
          countViaList(listEvaluations, {
            ...evaluationsQuery,
            judgingStatus: pick(["judgingStatus"]).judgingStatus,
            statusOfJudgment: pick(["statusOfJudgment", "verdict"]).statusOfJudgment ?? pick(["verdict"]).verdict,
          }),
          countViaList(listNotes, {
            ...notesQuery,
            visibility: pick(["visibility"]).visibility,
            visibleToApplicant: pick(["visibleToApplicant"]).visibleToApplicant,
            notifyApplicant: pick(["notifyApplicant"]).notifyApplicant,
          }),
          countViaList(listApplications, {
            ...applicationsQuery,
            status: pick(["status"]).status,
          }),
        ]);

        // أعداد لكل حالة لكل نوع في نفس الرد — تُستخدم في كروت الأرقام،
        // وبنفس فلاتر القوائم أعلاه حتى لا تخالف أرقام الكروت الجداول.
        const [eligibilityActive, eligibilityInactive] = await Promise.all([
          countViaList(listEligibility, { ...eligibilityQuery, active: "true" }),
          countViaList(listEligibility, { ...eligibilityQuery, active: "false" }),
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
        const notesJudge = await countViaList(listNotes, {
          ...notesQuery,
          visibility: "judge",
        });
        const applicationStatuses = [
          "draft", "pending", "under_review", "evaluated", "grievance", "grievance_editing", "finished",
        ];
        const applicationStateCounts = {};
        await Promise.all(
          applicationStatuses.map(async (status) => {
            applicationStateCounts[status] = await countViaList(listApplications, {
              ...applicationsQuery,
              status,
            });
          }),
        );
        byState = {
          eligibility: { total: eligibilityTotal, active: eligibilityActive, inactive: eligibilityInactive },
          evaluations: {
            total: evaluations,
            not_started: evalNotStarted,
            started: evalStarted,
            finished: evalFinished,
            pending: evalStarted + evalNotStarted,
          },
          notes: { total: notes, visible: notesVisible, hidden: notesHidden, judge: notesJudge },
          applications: { total: applications, ...applicationStateCounts },
        };
        // عدد الكيانات التي عليها تعديل فعلي في السجل (IDs متميزة) لكروت الهبوط.
        const distinctEditedIds = async (entityType) => {
          try {
            if (typeof AuditLog.distinct === "function") {
              const ids = await AuditLog.distinct("entityId", { entityType });
              if (Array.isArray(ids)) return ids;
            }
          } catch {
            // احتياطي: derive من صفوف السجل (نفس النتيجة، IDs متميزة).
          }
          const rows = await findLean(AuditLog, { entityType });
          return [...new Set((rows || []).map((row) => String(idOf(row.entityId))))].filter(
            Boolean,
          );
        };
        const [evaluationEditedIds, applicationEditedIds] = await Promise.all([
          distinctEditedIds("evaluation"),
          distinctEditedIds("application"),
        ]);
        byState.evaluations.edited = evaluationEditedIds.length;
        byState.applications.edited = applicationEditedIds.length;
        evaluationsEdited = evaluationEditedIds.length;
        applicationsEdited = applicationEditedIds.length;
      } catch (countErr) {
        if (countErr && countErr.payload) {
          return res.status(countErr.statusCode || 400).json(countErr.payload);
        }
        throw countErr;
      }

      return res.status(200).json({
        success: true,
        data: {
          eligibility: eligibilityTotal,
          evaluations,
          notes,
          applications,
          evaluationsEdited,
          applicationsEdited,
          byState,
        },
      });
    } catch (err) {
      return next(err);
    }
  };

  return {
    listEligibility,
    listEligibilityCandidates,
    getEligibility,
    createEligibility,
    updateEligibility,
    updateEligibilityParticipation,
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
