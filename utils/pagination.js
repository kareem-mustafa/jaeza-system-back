"use strict";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

const toPositiveInt = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const parsePagination = (query = {}) => {
  const active = query.page !== undefined || query.limit !== undefined;
  const page = toPositiveInt(query.page, DEFAULT_PAGE);
  const limit = Math.min(
    toPositiveInt(query.limit, DEFAULT_LIMIT),
    MAX_LIMIT,
  );
  return { active, page, limit, skip: (page - 1) * limit };
};

const applyPagination = (query, { active, skip, limit }) => {
  if (!active) return query;
  return query.skip(skip).limit(limit);
};

const paginationMeta = ({ page, limit }, total) => ({
  page,
  limit,
  total,
  totalPages: Math.max(1, Math.ceil(total / limit)),
  hasNext: page * limit < total,
  hasPrev: page > 1,
});

module.exports = {
  DEFAULT_LIMIT,
  MAX_LIMIT,
  parsePagination,
  applyPagination,
  paginationMeta,
};
