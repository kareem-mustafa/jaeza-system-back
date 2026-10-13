// Zod schemas للجامعات والكليات والأقسام: إضافة وتعديل، والـ id في الـ params أو الـ query.

const { z } = require("zod");
const { nonEmptyString, objectIdField } = require("./zodMessages");

/* ================================================================== */
/* الحقول                                                               */
/* ================================================================== */

/* العنوان مطلوب وبحد أقصى 200 حرف (نفس الحد لكل الجامعات والكليات والأقسام) */
const titleField = nonEmptyString("العنوان", "العنوان مطلوب", {
  max: 200,
  maxMsg: "العنوان طويل جداً، يجب ألا يزيد عن 200 حرف",
});

const universityIdField = objectIdField("معرّف الجامعة");
const collegeIdField = objectIdField("معرّف الكلية");
const departmentIdField = objectIdField("معرّف القسم");

/* ================================================================== */
/* الجامعات                                                             */
/* ================================================================== */

const universityBodySchema = z.object({ title: titleField });

const addUniversitySchema = universityBodySchema;
const updateUniversitySchema = universityBodySchema;

/* ================================================================== */
/* الكليات                                                              */
/* ================================================================== */

const collegeBodySchema = z.object({
  university: universityIdField,
  title: titleField,
});

const addCollegeSchema = collegeBodySchema;
const updateCollegeSchema = collegeBodySchema;

/* ================================================================== */
/* الأقسام                                                              */
/* ================================================================== */

const departmentBodySchema = z.object({
  college: collegeIdField,
  title: titleField,
});

const addDepartmentSchema = departmentBodySchema;
const updateDepartmentSchema = departmentBodySchema;

/* ================================================================== */
/* الـ id في الـ params / الـ query                                     */
/* ================================================================== */

const universityIdParamsSchema = z.object({ id: universityIdField });
const collegeIdParamsSchema = z.object({ id: collegeIdField });
const departmentIdParamsSchema = z.object({ id: departmentIdField });

/* ?collegeId= و ?universityId= (للفلترة) أو /:collegeId في المسار */
const collegeParamSchema = z.object({ collegeId: collegeIdField });
const universityParamSchema = z.object({ universityId: universityIdField });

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
  universityParamSchema,
};