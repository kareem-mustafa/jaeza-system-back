// Zod schemas للجامعات والكليات والأقسام: إضافة وتعديل، والـ id في الـ params أو الـ query.

const { z } = require("zod");
const { nonEmptyString, objectIdField } = require("./zodMessages");

/* العنوان مطلوب وبحد أقصى 200 حرف (نفس الحد لكل الجامعات والكليات والأقسام) */
const titleField = nonEmptyString("العنوان", "العنوان مطلوب", {
  max: 200,
  maxMsg: "العنوان طويل جداً، يجب ألا يزيد عن 200 حرف",
});

const universityIdField = objectIdField("معرّف الجامعة");
const collegeIdField = objectIdField("معرّف الكلية");
const departmentIdField = objectIdField("معرّف القسم");

const universityBodySchema = z.object({ title: titleField });
const addUniversitySchema = universityBodySchema;
const updateUniversitySchema = universityBodySchema;

const collegeBodySchema = z.object({
  university: universityIdField,
  title: titleField,
});
const addCollegeSchema = collegeBodySchema;
const updateCollegeSchema = collegeBodySchema;

const departmentBodySchema = z.object({
  college: collegeIdField,
  title: titleField,
});
const addDepartmentSchema = departmentBodySchema;
const updateDepartmentSchema = departmentBodySchema;

const universityIdParamsSchema = z.object({ id: universityIdField });
const collegeIdParamsSchema = z.object({ id: collegeIdField });
const departmentIdParamsSchema = z.object({ id: departmentIdField });

const collegeParamSchema = z.object({ collegeId: collegeIdField });

// فلترة اختيارية: ?universityId= للكليات و ?collegeId= للأقسام (القيم غير الصالحة بتتجاهل)
const collegesQuerySchema = z.object({
  universityId: universityIdField.optional().catch(undefined),
});
const departmentsQuerySchema = z.object({
  collegeId: collegeIdField.optional().catch(undefined),
});

module.exports = {
  addUniversitySchema,
  updateUniversitySchema,
  addCollegeSchema,
  updateCollegeSchema,
  addDepartmentSchema,
  updateDepartmentSchema,
  universityIdParamsSchema,
  collegeIdParamsSchema,
  departmentIdParamsSchema,
  collegeParamSchema,
  collegesQuerySchema,
  departmentsQuerySchema,
};
