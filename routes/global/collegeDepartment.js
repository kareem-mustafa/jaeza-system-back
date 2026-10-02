const express = require("express");
const auth = require("../../middleware/auth");
const { allowRoles } = require("../../middleware/roles");
const validate = require("../../middleware/validate");
const {
  generalLimiter,
  writeLimiter,
} = require("../../middleware/rateLimiter");
const {
  addCollegeSchema,
  updateCollegeSchema,
  addDepartmentSchema,
  updateDepartmentSchema,
  collegeIdParamsSchema,
  departmentIdParamsSchema,
  collegeParamSchema,
} = require("../../validators/collegeDepartmentValidators");
const {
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
} = require("../../controller/global/collegeDepartment");

const WRITE_ROLES = ["admin", "supervisor"];

/* ================================================================== */
/* Colleges — /api/colleges                                              */
/* ================================================================== */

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
  validate(updateCollegeSchema),
  updateCollege,
);

collegeRouter.delete(
  "/:id",
  auth,
  allowRoles(...WRITE_ROLES),
  writeLimiter,
  validate(collegeIdParamsSchema),
  deleteCollege,
);

// static path قبل "/:id"
collegeRouter.get("/", auth, getColleges);
collegeRouter.get("/with-departments", auth, getCollegeDepartmentTree);
collegeRouter.get(
  "/:collegeId/departments",
  auth,
  validate(collegeParamSchema),
  getDepartmentsByCollege,
);
collegeRouter.get(
  "/:id",
  auth,
  validate(collegeIdParamsSchema),
  getCollegeById,
);

/* ================================================================== */
/* Departments — /api/departments                                       */
/* ================================================================== */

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
  validate(updateDepartmentSchema),
  updateDepartment,
);

departmentRouter.delete(
  "/:id",
  auth,
  allowRoles(...WRITE_ROLES),
  writeLimiter,
  validate(departmentIdParamsSchema),
  deleteDepartment,
);

departmentRouter.get("/", auth, getDepartments);
departmentRouter.get(
  "/:id",
  auth,
  validate(departmentIdParamsSchema),
  getDepartmentById,
);

module.exports = { collegeRouter, departmentRouter };