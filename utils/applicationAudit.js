const { createAuditWriter } = require("./auditWriter");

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

const buildRows = ({ applicationId, before, after, bodyKeys }) => {
  const paths = (after && after.schema && after.schema.paths) || {};
  const keys = new Set((bodyKeys || []).filter((key) => paths[key] && !SKIP.has(key)));
  keys.add("status");
  const rows = [];
  for (const field of keys) {
    if (!paths[field] || SKIP.has(field)) continue;
    const oldValue = plain(before ? before[field] : null);
    const newValue = plain(after ? after[field] : null);
    if (same(oldValue, newValue)) continue;
    rows.push({
      entityType: "application",
      entityId: applicationId,
      field,
      before: oldValue,
      after: newValue,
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
