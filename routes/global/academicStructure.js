const express = require("express");
const auth = require("../../middleware/auth");
const { allowRoles } = require("../../middleware/auth");
const validate = require("../../middleware/validate");
const {
  generalLimiter,
  writeLimiter,
} = require("../../middleware/rateLimiter");
const {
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
} = require("../../validators/academicStructureValidators");
const {
  addUniversity,
  updateUniversity,
  deleteUniversity,
  getUniversities,
  getUniversityById,
  getAcademicStructureTree,
  addCollege,
  updateCollege,
  deleteCollege,
  getColleges,
  getCollegeById,
  getCollegeDepartmentTree,
  addDepartment,
  updateDepartment,
  deleteDepartment,
  getDepartments,
  getDepartmentById,
  getDepartmentsByCollege,
} = require("../../controller/global/academicStructure");

const WRITE_ROLES = ["admin", "supervisor"];

const universityRouter = express.Router();
universityRouter.use(generalLimiter);

universityRouter.post(
  "/",
  auth,
  allowRoles(...WRITE_ROLES),
  writeLimiter,
  validate(addUniversitySchema),
  addUniversity,
);

universityRouter.put(
  "/:id",
  auth,
  allowRoles(...WRITE_ROLES),
  writeLimiter,
  validate(universityIdParamsSchema, "params"),
  validate(updateUniversitySchema),
  updateUniversity,
);

universityRouter.delete(
  "/:id",
  auth,
  allowRoles(...WRITE_ROLES),
  writeLimiter,
  validate(universityIdParamsSchema, "params"),
  deleteUniversity,
);

universityRouter.get("/tree", auth, getAcademicStructureTree);
universityRouter.get("/", auth, getUniversities);
universityRouter.get(
  "/:id",
  auth,
  validate(universityIdParamsSchema, "params"),
  getUniversityById,
);

const collegeRouter = express.Router();
collegeRouter.use(generalLimiter);

collegeRouter.post(
  "/",
  auth,
  allowRoles(...WRITE_ROLES),
  writeLimiter,
  validate(addCollegeSchema),
  addCollege,
);

collegeRouter.put(
  "/:id",
  auth,
  allowRoles(...WRITE_ROLES),
  writeLimiter,
  validate(collegeIdParamsSchema, "params"),
  validate(updateCollegeSchema),
  updateCollege,
);

collegeRouter.delete(
  "/:id",
  auth,
  allowRoles(...WRITE_ROLES),
  writeLimiter,
  validate(collegeIdParamsSchema, "params"),
  deleteCollege,
);

collegeRouter.get("/", auth, validate(collegesQuerySchema, "query"), getColleges);
collegeRouter.get("/with-departments", getCollegeDepartmentTree);
collegeRouter.get(
  "/:collegeId/departments",
  auth,
  validate(collegeParamSchema, "params"),
  getDepartmentsByCollege,
);
collegeRouter.get(
  "/:id",
  auth,
  validate(collegeIdParamsSchema, "params"),
  getCollegeById,
);

const departmentRouter = express.Router();
departmentRouter.use(generalLimiter);

departmentRouter.post(
  "/",
  auth,
  allowRoles(...WRITE_ROLES),
  writeLimiter,
  validate(addDepartmentSchema),
  addDepartment,
);

departmentRouter.put(
  "/:id",
  auth,
  allowRoles(...WRITE_ROLES),
  writeLimiter,
  validate(departmentIdParamsSchema, "params"),
  validate(updateDepartmentSchema),
  updateDepartment,
);

departmentRouter.delete(
  "/:id",
  auth,
  allowRoles(...WRITE_ROLES),
  writeLimiter,
  validate(departmentIdParamsSchema, "params"),
  deleteDepartment,
);

departmentRouter.get(
  "/",
  auth,
  validate(departmentsQuerySchema, "query"),
  getDepartments,
);
departmentRouter.get(
  "/:id",
  auth,
  validate(departmentIdParamsSchema, "params"),
  getDepartmentById,
);

module.exports = { universityRouter, collegeRouter, departmentRouter };