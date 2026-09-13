const NUMBER_FIELDS = new Set(["impactFactor", "valueNumber"]);

const BOOLEAN_FIELDS = new Set(["isDrafted", "active", "isPaidByApplicant"]);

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

  if (typeof value !== "string") return value;

  if (BOOLEAN_FIELDS.has(key)) {
    if (value === "true" || value === "1") return true;
    if (value === "false" || value === "0") return false;
    return value;
  }

  if (NUMBER_FIELDS.has(key)) {
    if (value.trim() === "") return value;
    const number = Number(value);
    return Number.isNaN(number) ? value : number;
  }

  return value;
};

const setNestedValue = (obj, path, value) => {
  const parts = path.replace(/\]/g, "").split("[");
  let current = obj;

  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    const nextPart = parts[i + 1];
    const isNextIndex = /^\d+$/.test(nextPart);

    if (current[part] === undefined || current[part] === null) {
      current[part] = isNextIndex ? [] : {};
    }
    current = current[part];
  }

  current[parts[parts.length - 1]] = value;
};

const parseFormDataBody = (req, res, next) => {
  try {
    const rawBody = req.body && typeof req.body === "object" ? req.body : {};
    const result = {};

    for (const [key, value] of Object.entries(rawBody)) {
      if (key.includes("[")) {
        const fieldNameMatch = key.match(/\[([^\]]+)\]$/);
        const fieldName = fieldNameMatch ? fieldNameMatch[1] : key;
        setNestedValue(result, key, coerceValue(fieldName, value));
      } else {
        result[key] = coerceValue(key, value);
      }
    }

    req.body = result;
    next();
  } catch (error) {
    next(error);
  }
};

module.exports = parseFormDataBody;