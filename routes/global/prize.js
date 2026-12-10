// مسارات مشترك على /api/prizes: POST /، PUT /:id، DELETE /:id، GET /، GET /title/:title، GET /:id.
const express = require("express");
const auth = require("../../middleware/auth");
const { allowRoles } = require("../../middleware/auth");
const validate = require("../../middleware/validate");
const {
  generalLimiter,
  writeLimiter,
} = require("../../middleware/rateLimiter");
const {
  addPrizeSchema,
  updatePrizeSchema,
} = require("../../validators/catalogValidators");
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

router.post(
  "/",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  validate(addPrizeSchema),
  addPrize,
);

router.put(
  "/:id",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  validate(updatePrizeSchema),
  updatePrize,
);

router.delete(
  "/:id",
  auth,
  allowRoles("admin", "supervisor"),
  writeLimiter,
  deletePrize,
);

router.get("/", auth, getPrize);
router.get("/title/:title", auth, getPrizeByTitle);
router.get("/:id", auth, getPrizeById);

module.exports = router;