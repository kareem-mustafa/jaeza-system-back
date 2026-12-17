const { z } = require("zod");

/**
 * درجات الحقول كما يدخلها المحكّم: صف لكل حقل (كل بحث، كل دور، كل جائزة،
 * كل براءة، كل بند نشاط). الخادم يقصّ كل صف عند حد الحقل ثم يجمع.
 */
const fieldScoreSchema = z.object({
  section: z.string().trim().max(80).optional(),
  item: z.string().trim().min(1),
  fieldKey: z.string().trim().max(80).optional(),
  entryId: z.string().trim().max(80).optional(),
  label: z.string().trim().max(500).optional(),
  score: z.number({ error: "يُرجى إدخال درجة الحقل كرقم." }).min(0, {
    error: "يُرجى ألا تقل درجة الحقل عن 0.",
  }),
  note: z.string().trim().max(2000).optional(),
});

const fieldScoresSchema = z
  .array(fieldScoreSchema, { error: "يُرجى إرسال درجات الحقول كقائمة." })
  .max(500, { error: "عدد الحقول أكبر من المسموح." })
  .optional();

module.exports = fieldScoresSchema;
module.exports.fieldScoreSchema = fieldScoreSchema;
