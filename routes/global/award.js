// مسارات مشترك على /api/awards: POST /، PUT /:id، PATCH /:id/status، DELETE /:id، GET /، GET /stats، GET /category/:categoryId، GET /type/:typeId، وغيرها (9 مسارًا).
const express = require("express");
const auth = require("../../middleware/auth");
const { allowRoles } = require("../../middleware/auth");
const validate = require("../../middleware/validate");
const {
  generalLimiter,
  writeLimiter,
} = require("../../middleware/rateLimiter");
const {
  addAwardSchema,
  updateAwardSchema,
  updateAwardStatusSchema,
} = require("../../validators/catalogValidators");
const {
  addAward,
  updateAward,
  updateAwardStatus,
  deleteAward,
  getAward,
  getAwardById,
  getAwardByCategoryId,
  getAwardByTypeId,
  stats,
} = require("../../controller/global/award");

const router = express.Router();
router.use(generalLimiter);

router.post(
  "/",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  validate(addAwardSchema),
  addAward,
);

router.put(
  "/:id",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  validate(updateAwardSchema),
  updateAward,
);

router.patch(
  "/:id/status",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  validate(updateAwardStatusSchema),
  updateAwardStatus,
);

router.delete(
  "/:id",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  deleteAward,
);

router.get("/", auth, getAward);
router.get("/stats", auth, allowRoles("admin", "supervisor"), stats);
router.get("/category/:categoryId", auth, getAwardByCategoryId);
router.get("/type/:typeId", auth, getAwardByTypeId);
router.get("/:id", auth, getAwardById);

module.exports = router;
