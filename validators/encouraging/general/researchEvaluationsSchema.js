// تحقق Zod لـالجائزة التشجيعية للقطاع العام: evaluationNotesSchema.
const { z } = require("zod");

 

 
const evaluationNotesSchema = z
  .record(z.string(), z.string().max(1000))
  .optional();

module.exports = {
  evaluationNotesSchema,
};
