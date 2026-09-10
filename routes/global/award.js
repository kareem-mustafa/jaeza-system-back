const express = require("express");
const auth = require("../../middleware/auth");
const { allowRoles } = require("../../middleware/roles");
const validate = require("../../middleware/validate");
const { generalLimiter, writeLimiter } = require("../../middleware/rateLimiter");
const {
  addAwardSchema,
  updateAwardSchema,
  updateAwardStatusSchema,
} = require("../../validators/awardValidators");
const {
  addAward,
  updateAward,
  updateAwardStatus,
  deleteAward,
  getAward,
  getAwardById,
  getAwardByCategoryId,
  getAwardByTypeId,
} = require("../../controller/global/award");

const router = express.Router();
router.use(generalLimiter);

// ---------- كتابة / أدمن فقط ----------
router.post(
  "/",
  auth,
  allowRoles("admin"),
  writeLimiter,
  validate(addAwardSchema),
  addAward,
);

router.put(
  "/:id",
  auth,
  allowRoles("admin"),
  writeLimiter,
  validate(updateAwardSchema),
  updateAward,
);

// endpoint منفصل مخصص لتغيير الحالة بس (الـ flow)
router.patch(
  "/:id/status",
  auth,
  allowRoles("admin"),
  writeLimiter,
  validate(updateAwardStatusSchema),
  updateAwardStatus,
);

router.delete("/:id", auth, allowRoles("admin"), writeLimiter, deleteAward);

// ---------- قراءة (محمي) ----------
// لازم /category/:categoryId و /type/:typeId ييجوا قبل /:id عشان Express ميلحوش كـ id
router.get("/", auth, getAward);
router.get("/category/:categoryId", auth, getAwardByCategoryId);
router.get("/type/:typeId", auth, getAwardByTypeId);
router.get("/:id", auth, getAwardById);

module.exports = router;