#!/usr/bin/env node
/**
 * ترحيل قفل الخمس سنوات إلى applicanteligibilities (الشكل الجديد لكل ثلاثية).
 *
 * الاستخدام:
 *   node scripts/migrateEligibilityLocks.js                    # Dry-run (لا كتابة)
 *   node scripts/migrateEligibilityLocks.js --apply --backup   # كتابة فعلية بعد نسخة احتياطية
 *   node scripts/migrateEligibilityLocks.js --out=reports/x    # مسار تقرير JSON
 *
 * القواعد:
 *  - مستند له lastParticipationId: يأخذ (prizeId, sectorId) من مشاركته، وlastParticipationYear/nextEligibleYear
 *    من lastParticipationYear/nextEligibleYear، وorigin:'submission' — على نفس الـ_id.
 *  - مستند بلا مشاركة وبلا حجز: بلا معنى → يُحذف (ويُسجَّل في التقرير).
 *  - مستند بحجز بلا مشاركة: يُسجَّل «محتاج تحديد جائزة وقطاع» ولا يُلمس.
 *  - كل ExceptionLock نشطة تتحول/تندمج في مستند أهلية origin:'exception'؛
 *    عند وجود مستند للثلاثية نفسها يبقى الأحدث updatedAt بلا تغيير في مجاله الآخر.
 *  - أكثر من مستند نشط لنفس الثلاثية: الأحدث updatedAt يبقى نشطًا والباقي active:false.
 *  - بعد التحقق تُحذف كوليكشن exceptionlocks.
 *  - Idempotent: التشغيل الثاني لا يغيّر شيئًا.
 */

require("dotenv").config();
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const { RESTRICTION_YEARS } = require("../config/eligibility");

const idStr = (value) => {
  if (!value) return null;
  if (typeof value === "string") return value;
  return String(value._id || value.id || value);
};
const timeOf = (value) => {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : 0;
};
const trioOf = (doc) => ({
  userId: idStr(doc.userId ?? doc.applicant),
  prizeId: idStr(doc.prizeId ?? doc.prize),
  sectorId: idStr(doc.sectorId ?? doc.sector),
});
const trioKey = (trio) => `${trio.userId}|${trio.prizeId}|${trio.sectorId}`;

function buildPlan({
  eligibilityDocs = [],
  participationDocs = [],
  exceptionLockDocs = [],
  now = new Date(),
  idFactory = () => new mongoose.Types.ObjectId().toString(),
} = {}) {
  const participations = new Map(
    (participationDocs || []).map((row) => [idStr(row._id), row]),
  );
  const planned = new Map(); // _id -> final doc copy
  const opsById = new Map(); // _id -> operation (coalesced)
  const report = {
    migrated: [],
    normalized: [],
    createdFromExceptions: [],
    mergedFromExceptions: [],
    deletedMeaningless: [],
    needsManual: [],
    conflicts: [],
    skippedInactiveExceptionLocks: [],
    warnings: [],
  };

  const addUpdate = (id, set) => {
    const existing = opsById.get(id);
    if (existing && existing.type === "update") {
      existing.set = { ...existing.set, ...set };
      return existing;
    }
    if (existing && existing.type === "create") {
      existing.doc = { ...existing.doc, ...set };
      return existing;
    }
    const op = { type: "update", id, set: { ...set } };
    opsById.set(id, op);
    return op;
  };

  for (const raw of eligibilityDocs || []) {
    const doc = { ...raw, _id: idStr(raw._id) };
    const id = doc._id;
    const trio = trioOf(doc);
    const hasScope =
      trio.prizeId && trio.sectorId && doc.lastParticipationYear != null && doc.nextEligibleYear != null;

    if (hasScope) {
      const fixes = {};
      if (doc.nextEligibleYear == null) fixes.nextEligibleYear = doc.nextEligibleYear;
      if (doc.lastParticipationYear == null) fixes.lastParticipationYear = doc.lastParticipationYear;
      if (!doc.origin) fixes.origin = "submission";
      if (Object.keys(fixes).length > 0) {
        addUpdate(id, fixes);
        report.normalized.push({ id, ...trio, set: fixes });
      }
      planned.set(id, { ...doc, ...fixes });
      continue;
    }

    if (doc.lastParticipationId) {
      const participation = participations.get(idStr(doc.lastParticipationId));
      if (participation?.prizeId && participation?.sectorId) {
        const lastParticipationYear = doc.lastParticipationYear ?? participation.submissionYear;
        const nextEligibleYear =
          doc.nextEligibleYear ?? (lastParticipationYear != null ? Number(lastParticipationYear) + RESTRICTION_YEARS : null);
        const set = {
          prizeId: idStr(participation.prizeId),
          sectorId: idStr(participation.sectorId),
          lastParticipationYear,
          nextEligibleYear,
          lastParticipationYear: lastParticipationYear,
          nextEligibleYear: nextEligibleYear,
          origin: "submission",
          active: doc.active !== false,
        };
        addUpdate(id, set);
        planned.set(id, { ...doc, ...set });
        report.migrated.push({
          id,
          userId: trio.userId,
          prizeId: set.prizeId,
          sectorId: set.sectorId,
          lastParticipationYear,
          nextEligibleYear,
          fromParticipationId: idStr(doc.lastParticipationId),
        });
      } else {
        report.needsManual.push({
          id,
          userId: trio.userId,
          reason: "lastParticipationId بلا مشاركة مُعرّفة الجائزة والقطاع",
          lastParticipationId: idStr(doc.lastParticipationId),
        });
        planned.set(id, doc);
      }
      continue;
    }

    if (doc.bookedAt) {
      report.needsManual.push({
        id,
        userId: trio.userId,
        reason: "حجز بلا مشاركة — يحتاج تحديد الجائزة والقطاع يدويًا",
        bookedAt: doc.bookedAt,
      });
      planned.set(id, doc);
      continue;
    }

    opsById.set(id, { type: "delete", id });
    report.deletedMeaningless.push({ id, userId: trio.userId });
  }

  for (const rawLock of exceptionLockDocs || []) {
    const lock = { ...rawLock, _id: idStr(rawLock._id) };
    if (lock.active === false) {
      report.skippedInactiveExceptionLocks.push({ id: lock._id });
      continue;
    }
    const trio = trioOf(lock);
    if (!trio.userId || !trio.prizeId || !trio.sectorId || lock.lastParticipationYear == null || lock.nextEligibleYear == null) {
      report.needsManual.push({
        id: lock._id,
        source: "exceptionLock",
        ...trio,
        reason: "قفل استثنائي ناقص الثلاثية أو السنوات",
      });
      continue;
    }
    const key = trioKey(trio);
    const candidates = [...planned.values()].filter(
      (doc) => doc.active !== false && trioKey(trioOf(doc)) === key,
    );
    candidates.sort((a, b) => timeOf(b.updatedAt) - timeOf(a.updatedAt));
    const target = candidates[0] || null;
    const lockSet = {
      userId: trio.userId,
      prizeId: trio.prizeId,
      sectorId: trio.sectorId,
      lastParticipationYear: lock.lastParticipationYear,
      nextEligibleYear: lock.nextEligibleYear,
      lastParticipationYear: lock.lastParticipationYear,
      nextEligibleYear: lock.nextEligibleYear,
      origin: "exception",
      reason: lock.reason ?? null,
      active: true,
    };

    if (target) {
      if (timeOf(lock.updatedAt || lock.createdAt) < timeOf(target.updatedAt) && timeOf(target.updatedAt) > 0) {
        report.mergedFromExceptions.push({
          exceptionLockId: lock._id,
          eligibilityId: target._id,
          kept: "eligibility",
          ...trio,
        });
        continue;
      }
      addUpdate(target._id, lockSet);
      planned.set(target._id, { ...target, ...lockSet });
      report.mergedFromExceptions.push({
        exceptionLockId: lock._id,
        eligibilityId: target._id,
        kept: "exception",
        ...trio,
      });
      continue;
    }

    const collides = planned.has(lock._id) || opsById.has(lock._id);
    const newId = collides ? idFactory() : lock._id;
    const doc = {
      _id: newId,
      ...lockSet,
      lastParticipationId: null,
      bookedAt: null,
      bookingExpiresAt: null,
      createdBy: lock.createdBy ? idStr(lock.createdBy) : null,
      updatedBy: lock.updatedBy ? idStr(lock.updatedBy) : null,
      createdAt: lock.createdAt || now,
      updatedAt: lock.updatedAt || now,
    };
    opsById.set(newId, { type: "create", id: newId, doc });
    planned.set(newId, doc);
    report.createdFromExceptions.push({
      exceptionLockId: lock._id,
      eligibilityId: newId,
      ...trio,
      lastParticipationYear: lock.lastParticipationYear,
      nextEligibleYear: lock.nextEligibleYear,
    });
  }

  // تعارضات: أكثر من نشط لنفس الثلاثية — الأحدث updatedAt يبقى.
  const byTrio = new Map();
  for (const doc of planned.values()) {
    if (doc.active === false) continue;
    const trio = trioOf(doc);
    if (!trio.userId || !trio.prizeId || !trio.sectorId) continue;
    const key = trioKey(trio);
    if (!byTrio.has(key)) byTrio.set(key, []);
    byTrio.get(key).push(doc);
  }
  for (const [key, docs] of byTrio) {
    if (docs.length < 2) continue;
    const sorted = [...docs].sort(
      (a, b) => timeOf(b.updatedAt) - timeOf(a.updatedAt) || String(b._id).localeCompare(String(a._id)),
    );
    const [kept, ...rest] = sorted;
    for (const doc of rest) {
      addUpdate(doc._id, { active: false });
      planned.set(doc._id, { ...doc, active: false });
    }
    report.conflicts.push({
      trio: key,
      keptId: kept._id,
      deactivatedIds: rest.map((doc) => doc._id),
    });
  }

  const operations = [...opsById.values()];
  report.counts = {
    eligibilityScanned: (eligibilityDocs || []).length,
    exceptionLocksScanned: (exceptionLockDocs || []).length,
    operations: operations.length,
    updates: operations.filter((op) => op.type === "update").length,
    creates: operations.filter((op) => op.type === "create").length,
    deletes: operations.filter((op) => op.type === "delete").length,
    migrated: report.migrated.length,
    createdFromExceptions: report.createdFromExceptions.length,
    mergedFromExceptions: report.mergedFromExceptions.length,
    deletedMeaningless: report.deletedMeaningless.length,
    needsManual: report.needsManual.length,
    conflicts: report.conflicts.length,
  };
  return { operations, plannedDocs: [...planned.values()], report };
}

async function applyPlan(adapter, plan, { dropExceptionLocks = true } = {}) {
  for (const op of plan.operations) {
    if (op.type === "update") await adapter.updateEligibility(op.id, op.set);
    else if (op.type === "create") await adapter.createEligibility(op.doc);
    else if (op.type === "delete") await adapter.deleteEligibility(op.id);
  }
  if (dropExceptionLocks) await adapter.dropExceptionLocks();
  return { applied: plan.operations.length, droppedExceptionLocks: Boolean(dropExceptionLocks) };
}

const DATE_FIELDS = new Set(["bookedAt", "bookingExpiresAt", "createdAt", "updatedAt"]);
const ID_FIELDS = new Set(["_id", "userId", "prizeId", "sectorId", "lastParticipationId", "createdBy", "updatedBy"]);
const convertForWrite = (obj) => {
  const out = {};
  for (const [key, value] of Object.entries(obj || {})) {
    if (value === undefined) continue;
    if (value === null) {
      out[key] = null;
    } else if (ID_FIELDS.has(key) && mongoose.isValidObjectId(String(value))) {
      out[key] = new mongoose.Types.ObjectId(String(value));
    } else if (DATE_FIELDS.has(key) && !(value instanceof Date)) {
      const date = new Date(value);
      out[key] = Number.isNaN(date.getTime()) ? value : date;
    } else {
      out[key] = value;
    }
  }
  return out;
};

const createMongooseAdapter = (db) => {
  const eligibility = db.collection("applicanteligibilities");
  const exceptions = db.collection("exceptionlocks");
  return {
    updateEligibility: async (id, set) => {
      await eligibility.updateOne(
        { _id: new mongoose.Types.ObjectId(id) },
        { $set: { ...convertForWrite(set), updatedAt: new Date() } },
      );
    },
    createEligibility: async (doc) => {
      await eligibility.insertOne(convertForWrite(doc));
    },
    deleteEligibility: async (id) => {
      await eligibility.deleteOne({ _id: new mongoose.Types.ObjectId(id) });
    },
    dropExceptionLocks: async () => {
      try {
        await exceptions.drop();
      } catch (err) {
        if (err?.codeName !== "NamespaceNotFound" && err?.code !== 26) throw err;
      }
    },
  };
};

const readCollection = async (db, name) => {
  try {
    return await db.collection(name).find({}).toArray();
  } catch (err) {
    if (err?.codeName === "NamespaceNotFound" || err?.code === 26) return [];
    throw err;
  }
};

const main = async () => {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const outArg = args.find((arg) => arg.startsWith("--out="));
  const stamp = Date.now();
  const outBase = outArg
    ? outArg.slice("--out=".length)
    : path.join("reports", `migrate-eligibility-locks-${stamp}`);

  if (apply && process.env.NODE_ENV === "production" && !args.includes("--i-understand-production")) {
    console.error(
      "تم إيقاف السكربت لأنه يعمل على بيئة إنتاج. راجع التقرير أولًا (Dry-run)، ثم أضف --i-understand-production عند الاعتماد.",
    );
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGO_URL || process.env.MONGODB_URI, { autoIndex: false });
  const db = mongoose.connection.db;
  const eligibilityCollection = db.collection("applicanteligibilities");
  const report = {
    generatedAt: new Date().toISOString(),
    mode: apply ? "apply" : "dry-run",
    backup: null,
    droppedExceptionLocks: false,
    verifiedSecondPlanOperations: null,
    plan: null,
  };

  try {
    const snapshot = async () => ({
      eligibilityDocs: await readCollection(db, "applicanteligibilities"),
      participationDocs: await readCollection(db, "applicationparticipations"),
      exceptionLockDocs: await readCollection(db, "exceptionlocks"),
    });

    let { eligibilityDocs, participationDocs, exceptionLockDocs } = await snapshot();
    let plan = buildPlan({ eligibilityDocs, participationDocs, exceptionLockDocs });

    if (apply) {
      const backupStamp = new Date().toISOString().replace(/[:.]/g, "-");
      const backupBase = path.join("reports", `eligibility-backup-${backupStamp}`);
      fs.mkdirSync(path.dirname(backupBase), { recursive: true });
      fs.writeFileSync(
        `${backupBase}-applicanteligibilities.json`,
        JSON.stringify(eligibilityDocs, null, 2),
        "utf8",
      );
      fs.writeFileSync(
        `${backupBase}-exceptionlocks.json`,
        JSON.stringify(exceptionLockDocs, null, 2),
        "utf8",
      );
      report.backup = {
        applicanteligibilities: `${backupBase}-applicanteligibilities.json`,
        exceptionlocks: `${backupBase}-exceptionlocks.json`,
      };

      // فهرس userId الفريد القديم يمنع أكثر من مستند لنفس المستخدم — يُحذف قبل الكتابة.
      try {
        const indexes = await eligibilityCollection.indexes();
        for (const index of indexes) {
          const keys = Object.keys(index.key || {});
          if (keys.length === 1 && keys[0] === "userId" && index.unique) {
            await eligibilityCollection.dropIndex(index.name);
            report.plan = report.plan || {};
            (report.plan.warnings ||= []).push(`dropped legacy unique index ${index.name}`);
          }
        }
      } catch (err) {
        (report.plan = report.plan || { warnings: [] }).warnings ||= [];
        report.plan.warnings.push(`legacy index check: ${err?.message}`);
      }

      const adapter = createMongooseAdapter(db);
      await applyPlan(adapter, plan, { dropExceptionLocks: false });

      // تحقق: خطة ثانية على الحالة الجديدة يجب ألا تحتوي أي عملية.
      const after = await snapshot();
      const secondPlan = buildPlan(after);
      report.verifiedSecondPlanOperations = secondPlan.operations.length;
      if (secondPlan.operations.length > 0) {
        report.plan = report.plan || { warnings: [] };
        (report.plan.warnings ||= []).push(
          `second plan still has ${secondPlan.operations.length} operations`,
        );
        // لا نحذف exceptionlocks قبل التحقق.
        throw new Error("التحقق بعد الترحيل فشل: ما زالت هناك عمليات متبقية — لم تُحذف exceptionlocks");
      }

      try {
        await eligibilityCollection.createIndex(
          { userId: 1, prizeId: 1, sectorId: 1, nextEligibleYear: 1 },
          { unique: true },
        );
        await eligibilityCollection.createIndex(
          { userId: 1, prizeId: 1, sectorId: 1 },
          { unique: true, partialFilterExpression: { active: true } },
        );
        await eligibilityCollection.createIndex({ userId: 1, active: 1, nextEligibleYear: -1 });
      } catch (err) {
        report.plan = report.plan || { warnings: [] };
        (report.plan.warnings ||= []).push(`index creation: ${err?.message}`);
      }

      await adapter.dropExceptionLocks();
      report.droppedExceptionLocks = true;
      plan = buildPlan({ eligibilityDocs, participationDocs, exceptionLockDocs });
    }

    const priorWarnings = report.plan?.warnings || [];
    report.plan = plan.report;
    if (priorWarnings.length > 0) {
      report.plan.warnings = [...(report.plan.warnings || []), ...priorWarnings];
    }
    report.operations = plan.operations;

    fs.mkdirSync(path.dirname(outBase), { recursive: true });
    fs.writeFileSync(`${outBase}.json`, JSON.stringify(report, null, 2), "utf8");
    console.log(JSON.stringify({
      mode: report.mode,
      counts: report.plan.counts,
      needsManual: report.plan.needsManual.length,
      conflicts: report.plan.conflicts.length,
      droppedExceptionLocks: report.droppedExceptionLocks,
      verifiedSecondPlanOperations: report.verifiedSecondPlanOperations,
      backup: report.backup,
      report: `${outBase}.json`,
    }, null, 2));
  } finally {
    await mongoose.disconnect();
  }
};

if (require.main === module) {
  main().catch((err) => {
    console.error("فشل سكربت ترحيل الأهلية:", err?.message);
    process.exit(1);
  });
}

module.exports = { buildPlan, applyPlan, createMongooseAdapter };
