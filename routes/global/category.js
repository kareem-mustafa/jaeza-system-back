const express = require("express");
const auth = require("../../middleware/auth");
const { allowRoles } = require("../../middleware/roles");
const validate = require("../../middleware/validate");
const {
  generalLimiter,
  authLimiter,
  otpLimiter,
  writeLimiter,
} = require("../../middleware/rateLimiter");
const {
  addCategorySchema,
  updateCategorySchema,
} = require("../../validators/categoryValidators");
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
  allowRoles("admin"),
  writeLimiter,
  validate(addCategorySchema),
  addCategory,
);

router.put(
  "/:id",
  auth,
  allowRoles("admin"),
  writeLimiter,
  validate(updateCategorySchema),
  updateCategory,
);

router.delete("/:id", auth, allowRoles("admin"), writeLimiter, deleteCategory);

router.get("/", auth, getCategory);
router.get("/:id", auth, getCategoryById);
router.get("/type/:typeId", auth, getCategoryByTypeId);
module.exports = router;
