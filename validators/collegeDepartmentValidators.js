const { z } = require("zod");
const { nonEmptyString, objectIdField } = require("./zodMessages");

/* ================================================================== */
/* Field schemas                                                        */
/* ================================================================== */

/** عنوان الكلية/القسم: نص مطلوب غير فاضي. */
const titleField = nonEmptyString("العنوان", "العنوان مطلوب");

/** معرّف الكلية (ObjectId) — 24 خانة hex. */
const collegeIdField = objectIdField("معرّف الكلية");

/** معرّف القسم (ObjectId) — 24 خانة hex. */
const departmentIdField = objectIdField("معرّف القسم");

/* ================================================================== */
/* Colleges                                                             */
/* ================================================================== */

const addCollegeSchema = z.object({
  title: titleField,
});

const updateCollegeSchema = addCollegeSchema;

/* ================================================================== */
/* Departments                                                          */
/* ================================================================== */

const departmentShape = {
  college: collegeIdField,
  title: titleField,
};

const addDepartmentSchema = z.object(departmentShape);
const updateDepartmentSchema = z.object(departmentShape);

/* ================================================================== */
/* Params                                                               */
/* ================================================================== */

const collegeIdParamsSchema = z.object({ id: collegeIdField });
const departmentIdParamsSchema = z.object({ id: departmentIdField });
const collegeParamSchema = z.object({ collegeId: collegeIdField });

module.exports = {
  addCollegeSchema,
  updateCollegeSchema,
  addDepartmentSchema,
  updateDepartmentSchema,
  collegeIdParamsSchema,
  departmentIdParamsSchema,
  collegeParamSchema,
};