const { z } = require("zod");
const { nonEmptyString, objectIdField } = require("./zodMessages");

const titleField = nonEmptyString("العنوان", "العنوان مطلوب");
const universityIdField = objectIdField("معرّف الجامعة");
const collegeIdField = objectIdField("معرّف الكلية");
const departmentIdField = objectIdField("معرّف القسم");

const addUniversitySchema = z.object({
  title: titleField,
});

const updateUniversitySchema = z.object({
  title: titleField,
});

const addCollegeSchema = z.object({
  university: universityIdField,
  title: titleField,
});

const updateCollegeSchema = z.object({
  university: universityIdField,
  title: titleField,
});

const addDepartmentSchema = z.object({
  college: collegeIdField,
  title: titleField,
});

const updateDepartmentSchema = z.object({
  college: collegeIdField,
  title: titleField,
});

const universityIdParamsSchema = z.object({ id: universityIdField });
const collegeIdParamsSchema = z.object({ id: collegeIdField });
const departmentIdParamsSchema = z.object({ id: departmentIdField });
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