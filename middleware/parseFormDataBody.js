// Middleware بيحوّل بيانات الفورم (multipart) من مفاتيح زي items[0][title] لـ objects ومصفوفات حقيقية،
// وبيحوّل الأرقام والـ booleans من نص، وبيحمي من الأسماء الخطرة والطلبات الضخمة.
const NUMBER_FIELDS = new Set([
  "impactFactor",
  "valueNumber",
  "count",
  "hIndex",
  "citations",
  "publishYear",
]);
const BOOLEAN_FIELDS = new Set(["isDrafted", "active", "isPaidByApplicant"]);

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const MAX_KEYS = 1000;
const MAX_DEPTH = 10;
const MAX_ARRAY_INDEX = 200;

const NUMBER_REGEX = /^-?\d+(\.\d+)?$/;
const KEY_REGEX = /^([^[\]]+)((?:\[[^[\]]+\])*)$/;

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const isIndex = (part) => /^\d+$/.test(part);

const fail = (message) => {
  const error = new Error(message);
  error.statusCode = 400;
  error.status = 400;
  error.isOperational = true;
  throw error;
};

const assertSafeKey = (key) => {
  if (FORBIDDEN_KEYS.has(key)) {
    fail(`اسم الحقل غير مسموح: "${key}"`);
  }
};

const coerceValue = (key, value, depth = 0) => {
  if (depth > MAX_DEPTH) fail("عمق البيانات المرسلة أكبر من المسموح");

  if (Array.isArray(value)) {
    if (value.length > MAX_ARRAY_INDEX + 1) {
      fail("عدد عناصر القائمة أكبر من المسموح");
    }
    return value.map((item) => coerceValue(key, item, depth + 1));
  }

  if (value !== null && typeof value === "object") {
    const out = {};
    for (const [childKey, childValue] of Object.entries(value)) {
      assertSafeKey(childKey);
      out[childKey] = coerceValue(childKey, childValue, depth + 1);
    }
    return out;
  }

  if (typeof value !== "string") return value;

  if (BOOLEAN_FIELDS.has(key)) {
    if (value === "true" || value === "1") return true;
    if (value === "false" || value === "0") return false;
    return value;
  }

  if (NUMBER_FIELDS.has(key)) {
    const trimmed = value.trim();
    if (trimmed === "") return undefined;
    if (!NUMBER_REGEX.test(trimmed)) return value;
    const number = Number(trimmed);
    return Number.isFinite(number) ? number : value;
  }

  return value;
};

const parseKeyPath = (key) => {
  const match = key.match(KEY_REGEX);
  if (!match) fail(`صيغة اسم الحقل غير صحيحة: "${key}"`);

  const parts = [match[1]];
  for (const m of match[2].matchAll(/\[([^[\]]+)\]/g)) {
    parts.push(m[1]);
  }

  if (parts.length > MAX_DEPTH) fail("عمق البيانات المرسلة أكبر من المسموح");

  parts.forEach((part, i) => {
    assertSafeKey(part);
    if (i > 0 && isIndex(part) && Number(part) > MAX_ARRAY_INDEX) {
      fail(`رقم العنصر أكبر من المسموح (${MAX_ARRAY_INDEX})`);
    }
  });

  return parts;
};

const setNestedValue = (obj, parts, value, originalKey) => {
  let current = obj;
  const last = parts.length - 1;

  for (let i = 0; i < last; i++) {
    const part = parts[i];
    const nextIsIndex = isIndex(parts[i + 1]);

    if (hasOwn(current, part)) {
      const existing = current[part];
      if (
        existing === null ||
        typeof existing !== "object" ||
        Array.isArray(existing) !== nextIsIndex
      ) {
        fail(`تعارض في الحقول المرسلة: "${originalKey}"`);
      }
    } else {
      current[part] = nextIsIndex ? [] : {};
    }

    current = current[part];
  }

  const lastPart = parts[last];
  if (hasOwn(current, lastPart)) {
    fail(`تعارض في الحقول المرسلة: "${originalKey}"`);
  }

  current[lastPart] = value;
};

const parseFormDataBody = (req, _res, next) => {
  try {
    if (!req.is("multipart/form-data")) return next();

    const rawBody = req.body && typeof req.body === "object" ? req.body : {};
    const entries = Object.entries(rawBody);

    if (entries.length > MAX_KEYS) fail("عدد الحقول المرسلة أكبر من المسموح");

    const result = {};

    for (const [key, value] of entries) {
      if (key.includes("[")) {
        const parts = parseKeyPath(key);
        const fieldName = parts[parts.length - 1];
        setNestedValue(result, parts, coerceValue(fieldName, value), key);
      } else {
        assertSafeKey(key);
        if (hasOwn(result, key)) {
          fail(`تعارض في الحقول المرسلة: "${key}"`);
        }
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
