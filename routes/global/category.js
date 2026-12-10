// مسارات مشترك على /api/categories: POST /، PUT /:id، DELETE /:id، GET /، GET /type/:typeId، GET /:id.
const express = require("express");
const auth = require("../../middleware/auth");
const { allowRoles } = require("../../middleware/auth");
const validate = require("../../middleware/validate");
const {
  generalLimiter,
  writeLimiter,
} = require("../../middleware/rateLimiter");
const {
  addCategorySchema,
  updateCategorySchema,
} = require("../../validators/catalogValidators");
const {
  addCategory,
  updateCategory,
  deleteCategory,
  getCategory,
  getCategoryById,
  getCategoryByTypeId,
} = require("../../controller/global/category");

const router = express.Router();
router.use(generalLimiter);

router.post(
  "/",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  validate(addCategorySchema),
  addCategory,
);

router.put(
  "/:id",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  validate(updateCategorySchema),
  updateCategory,
);

router.delete(
  "/:id",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  deleteCategory,
);

router.get("/", auth, getCategory);
router.get("/type/:typeId", auth, getCategoryByTypeId);
router.get("/:id", auth, getCategoryById);

module.exports = router;
