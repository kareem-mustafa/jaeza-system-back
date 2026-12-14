const AuditLogModel = require("../models/global/AuditLog");
const { auditFieldLabel } = require("./auditFieldLabels");

const sanitizeReason = (value) =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, 2000) : null;

const valueForAudit = (value) => {
  if (value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === "object" && value._id) return String(value._id);
  return value;
};

const actorOf = (req) => ({
  actor: req.user && (req.user._id || req.user.id),
  actorRole: req.user && req.user.role,
});

// الاسم يُخزَّن مع الداتا: اسم صريح من الكاتب، ثم اسم من السياق، ثم خريطة الحقول،
// وأخيراً اسم الحقل الخام — ما فيش صف بدون اسم.
const fieldLabelOf = (row) => {
  if (typeof row.fieldLabel === "string" && row.fieldLabel.trim()) return row.fieldLabel.trim();
  if (typeof row.label === "string" && row.label.trim()) return row.label.trim();
  return auditFieldLabel(row.field);
};

const createAuditWriter = ({ now = () => new Date(), AuditLog = AuditLogModel } = {}) => {
  const writeAudit = async (req, rows) => {
    if (!rows || rows.length === 0) return [];
    const { actor, actorRole } = actorOf(req);
    const at = now();
    const docs = rows.map((row) => ({
      entityType: row.entityType,
      entityId: row.entityId,
      field: row.field,
      fieldLabel: fieldLabelOf(row),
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
  return writeAudit;
};

module.exports = { createAuditWriter, sanitizeReason, valueForAudit, actorOf, fieldLabelOf };
