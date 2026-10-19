const express = require("express");
const auth = require("../../middleware/auth");
const validate = require("../../middleware/validate");
const {
  generalLimiter,
  writeLimiter,
} = require("../../middleware/rateLimiter");
const {
  authorSchema,
  updateAuthorSchema,
  authorIdParamsSchema,
  listAuthorsQuerySchema,
} = require("../../validators/catalogValidators");
const {
  createAuthor,
  getMyAuthors,
  getAuthor,
  updateAuthor,
  deleteAuthor,
} = require("../../controller/global/authors");

const router = express.Router();

router.use(generalLimiter);

router.post("/", auth, writeLimiter, validate(authorSchema), createAuthor);

router.get("/", auth, validate(listAuthorsQuerySchema, "query"), getMyAuthors);

router.get("/:id", auth, validate(authorIdParamsSchema, "params"), getAuthor);

router.put(
  "/:id",
  auth,
  writeLimiter,
  validate(authorIdParamsSchema, "params"),
  validate(updateAuthorSchema),
  updateAuthor,
);

router.delete(
  "/:id",
  auth,
  writeLimiter,
  validate(authorIdParamsSchema, "params"),
  deleteAuthor,
);

module.exports = router;
