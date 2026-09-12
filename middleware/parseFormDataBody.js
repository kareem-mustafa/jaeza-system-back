const qs = require("qs");

const NUMBER_FIELDS = new Set([
  "impactFactor",
  "valueNumber",
]);

const BOOLEAN_FIELDS = new Set([
  "isDrafted",
  "active",
  "isPaidByApplicant",
]);

const coerceValue = (key, value) => {
  if (Array.isArray(value)) {
    return value.map((item) => coerceValue(key, item));
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([childKey, childValue]) => [
        childKey,
        coerceValue(childKey, childValue),
      ]),
    );
  }

  if (typeof value !== "string") {
    return value;
  }

  // Boolean
  if (BOOLEAN_FIELDS.has(key)) {
    if (value === "true" || value === "1") return true;
    if (value === "false" || value === "0") return false;

    return value;
  }

  // Number
  if (NUMBER_FIELDS.has(key)) {
    if (value.trim() === "") return value;

    const number = Number(value);

    return Number.isNaN(number) ? value : number;
  }

  // باقي الـ fields تفضل String
  return value;
};

const parseFormDataBody = (req, res, next) => {
  try {
    const parsed = qs.parse(req.body);

    req.body = Object.fromEntries(
      Object.entries(parsed).map(([key, value]) => [
        key,
        coerceValue(key, value),
      ]),
    );

    next();
  } catch (error) {
    next(error);
  }
};

module.exports = parseFormDataBody;