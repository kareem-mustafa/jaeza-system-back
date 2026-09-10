const express = require("express");
const auth = require("../../middleware/auth");
const { allowRoles } = require("../../middleware/roles");
const validate = require("../../middleware/validate");
const {
  generalLimiter,
  writeLimiter,
} = require("../../middleware/rateLimiter");
const {
  addPrizeSchema,
  updatePrizeSchema,
} = require("../../validators/prizeValidators");
const {
  addPrize,
  updatePrize,
  deletePrize,
  getPrize,
  getPrizeById,
  getPrizeByTitle,
} = require("../../controller/global/prize");

const router = express.Router();

router.use(generalLimiter);

// ---------- كتابة / أدمن فقط ----------
router.post(
  "/",
  auth,
  allowRoles("admin"),
  writeLimiter,
  validate(addPrizeSchema),
  addPrize,
);

router.put(
  "/:id",
  auth,
  allowRoles("admin"),
  writeLimiter,
  validate(updatePrizeSchema),
  updatePrize,
);

router.delete(
  "/:id",
  auth,
  allowRoles("admin"),
  writeLimiter,
  deletePrize,
);

// ---------- قراءة (محمي) ----------
// لازم /title/:title ييجي قبل /:id عشان Express ميلحوش كـ id
router.get("/", auth, getPrize);
router.get("/title/:title", auth, getPrizeByTitle);
router.get("/:id", auth, getPrizeById);

module.exports = router;