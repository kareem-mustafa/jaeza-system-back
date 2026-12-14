const { createAuditWriter } = require("./auditWriter");
const { auditFieldLabel } = require("./auditFieldLabels");

const writeAudit = createAuditWriter();

/** حقول مش داخلة في السجل: تقنية أو مشتقة من غيرها. */
const SKIP = new Set(["_id", "__v", "createdAt", "updatedAt", "statusHistory"]);

const plain = (value) => {
  if (value === undefined || value === null) return null;
  if (typeof value.toObject === "function") return value.toObject();
  return value;
};

const takeSnapshot = (doc) => {
  const raw = doc && typeof doc.toObject === "function" ? doc.toObject() : doc || {};
  return { ...raw };
};

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const isPlainObject = (value) =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  !(value instanceof Date) &&
  typeof value.toObject !== "function";

const isPlainLike = (value) => {
  const v = plain(value);
  return v !== null && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date);
};

const collectDiffRows = ({ applicationId, field, fieldLabelBase, beforeValue, afterValue, rows, depth = 0 }) => {
  const oldValue = plain(beforeValue);
  const newValue = plain(afterValue);
  if (same(oldValue, newValue)) return;

  // Flatten nested plain objects so each changed leaf is stored with its own field + value.
  if (depth < 2 && isPlainLike(oldValue) && isPlainLike(newValue)) {
    const oldObj = oldValue || {};
    const newObj = newValue || {};
    const keys = new Set([...Object.keys(oldObj), ...Object.keys(newObj)]);
    let emitted = 0;
    for (const key of keys) {
      if (SKIP.has(key) || key === "_id") continue;
      const beforeHas = Object.prototype.hasOwnProperty.call(oldObj, key);
      const afterHas = Object.prototype.hasOwnProperty.call(newObj, key);
      if (!beforeHas && !afterHas) continue;
      const childField = `${field}.${key}`;
      const childLabel =
        auditFieldLabel(childField) ||
        (fieldLabelBase ? `${fieldLabelBase} - ${auditFieldLabel(key) || key}` : auditFieldLabel(key) || key);
      const beforeCount = rows.length;
      collectDiffRows({
        applicationId,
        field: childField,
        fieldLabelBase: childLabel,
        beforeValue: beforeHas ? oldObj[key] : null,
        afterValue: afterHas ? newObj[key] : null,
        rows,
        depth: depth + 1,
      });
      if (rows.length > beforeCount) emitted += rows.length - beforeCount;
    }
    if (emitted > 0) return;
    // If object changed but no leaf diffs emitted (e.g. only skipped keys), fall through to store whole object.
  }

  rows.push({
    entityType: "application",
    entityId: applicationId,
    field,
    fieldLabel: fieldLabelBase || auditFieldLabel(field),
    before: oldValue,
    after: newValue,
  });
};

const buildRows = ({ applicationId, before, after, bodyKeys }) => {
  const paths = (after && after.schema && after.schema.paths) || {};
  const keys = new Set((bodyKeys || []).filter((key) => paths[key] && !SKIP.has(key)));
  keys.add("status");
  const rows = [];
  for (const field of keys) {
    if (!paths[field] || SKIP.has(field)) continue;
    collectDiffRows({
      applicationId,
      field,
      fieldLabelBase: auditFieldLabel(field),
      beforeValue: before ? before[field] : null,
      afterValue: after ? after[field] : null,
      rows,
      depth: 0,
    });
  }
  return rows;
};

const auditApplicationUpdate = async (
  req,
  { applicationId, before, after, bodyKeys, reason },
  writer = writeAudit,
) => {
  const rows = buildRows({ applicationId, before, after, bodyKeys });
  if (rows.length === 0) return [];
  if (reason) rows.forEach((row) => { row.reason = reason; });
  return writer(req, rows);
};

module.exports = { takeSnapshot, buildRows, auditApplicationUpdate };
