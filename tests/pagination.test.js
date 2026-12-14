"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  parsePagination,
  paginationMeta,
  MAX_LIMIT,
} = require("../utils/pagination");

test("pagination is inactive when no page/limit params are sent", () => {
  assert.equal(parsePagination({}).active, false);
  assert.equal(parsePagination().active, false);
});

test("pagination parses page/limit and computes skip", () => {
  const result = parsePagination({ page: "3", limit: "10" });
  assert.deepEqual(result, { active: true, page: 3, limit: 10, skip: 20 });
});

test("pagination falls back to defaults for invalid values", () => {
  const result = parsePagination({ page: "abc", limit: "-5" });
  assert.equal(result.page, 1);
  assert.equal(result.limit, 20);
  assert.equal(result.skip, 0);
});

test("pagination caps limit at MAX_LIMIT", () => {
  assert.equal(parsePagination({ limit: "9999" }).limit, MAX_LIMIT);
  assert.equal(parsePagination({ page: "2", limit: "9999" }).skip, MAX_LIMIT);
});

test("paginationMeta computes pages and navigation flags", () => {
  assert.deepEqual(paginationMeta({ page: 2, limit: 10 }, 25), {
    page: 2,
    limit: 10,
    total: 25,
    totalPages: 3,
    hasNext: true,
    hasPrev: true,
  });
  assert.equal(paginationMeta({ page: 3, limit: 10 }, 25).hasNext, false);
  assert.equal(paginationMeta({ page: 1, limit: 10 }, 0).totalPages, 1);
});
