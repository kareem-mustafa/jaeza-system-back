// تحقق Zod لـالجائزة التقديرية للقطاع العام: evaluationNotesSchema.
const { z } = require("zod");

 
const evaluationNotesSchema = z
  .record(z.string(), z.string().max(1000))
  .optional();

module.exports = {
  evaluationNotesSchema,
};
