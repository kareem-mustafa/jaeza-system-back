const { Types } = require("mongoose");

const text = (value, max) => String(value == null ? "" : value).trim().slice(0, max);

/**
 * ينظّف صفوف تقييم المحكّم لكل بحث (اختيارية) قبل الحفظ.
 * لا يغيّر أي إجماليات محسوبة؛ الإجماليات تظل من إعدادات كل جائزة.
 */
const sanitizeResearchEvaluations = (rows) => {
  if (!Array.isArray(rows) || rows.length === 0) return undefined;
  return rows.slice(0, 100).map((row) => {
    const score = Number(row?.score);
    return {
      researchId: Types.ObjectId.isValid(row?.researchId) ? row.researchId : undefined,
      role: text(row?.role, 100),
      quartile: text(row?.quartile, 20),
      councilRating: text(row?.councilRating, 20),
      isSpecialized:
        typeof row?.isSpecialized === "boolean" ? row.isSpecialized : null,
      score: Number.isFinite(score) ? Math.max(0, Math.min(score, 50)) : 0,
      note: text(row?.note, 2000),
    };
  });
};

module.exports = { sanitizeResearchEvaluations };
