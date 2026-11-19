// Middleware بيحوّل بيانات الفورم (multipart) من مفاتيح زي items[0][title] لـ objects ومصفوفات حقيقية،
// وبيحوّل الأرقام والـ booleans من نص، وبيحمي من الأسماء الخطرة والطلبات الضخمة.

const NUMBER_FIELDS = new Set(["impactFactor", "valueNumber", "count", "hIndex", "citations", "publishYear"]);
const BOOLEAN_FIELDS = new Set([
  "isDrafted", "active", "isPaidByApplicant", "isSpecialized",
  "isScopusIndexed", "isFirstAuthor", "isCorrespondingAuthor",
]);
const ARRAY_FIELDS = new Set(["researcherRoles", "researchAuthors"]);
// أسماء ممنوعة (حماية من prototype pollution)
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const MAX_KEYS = 1000;
const MAX_DEPTH = 10;
const MAX_ARRAY_INDEX = 200;

const NUMBER_REGEX = /^-?\d+(\.\d+)?$/;
const INDEX_REGEX = /^\d+$/;
const KEY_REGEX = /^([^[\]]+)((?:\[[^[\]]+\])*)$/; // name[a][0][b]
const KEY_PART_REGEX = /\[([^[\]]+)\]/g;

const MSG = {
  FORBIDDEN_KEY: (key) => `اسم الحقل غير مسموح: "${key}".`,
  INVALID_KEY: (key) => `صيغة اسم الحقل غير صحيحة: "${key}".`,
  CONFLICT: (key) => `تعارض في الحقول المرسلة: "${key}".`,
  TOO_DEEP: "عمق البيانات المرسلة أكبر من المسموح.",
  TOO_MANY_KEYS: "عدد الحقول المرسلة أكبر من المسموح.",
  TOO_MANY_ITEMS: "عدد عناصر القائمة أكبر من المسموح.",
  INDEX_TOO_LARGE: `رقم العنصر أكبر من المسموح (${MAX_ARRAY_INDEX}).`,
};

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const isIndex = (part) => INDEX_REGEX.test(part);

const badRequest = (message) => {
  const error = new Error(message);
  error.statusCode = 400;
  error.status = 400;
  error.isOperational = true;
  throw error;
};

const assertSafeKey = (key) => {
  if (FORBIDDEN_KEYS.has(key)) badRequest(MSG.FORBIDDEN_KEY(key));
};

// ───────── تحويل القيم ─────────

const coerceBoolean = (value) => {
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  return value;
};

// نص فاضي → undefined، وأي قيمة مش رقم صالح بتفضل نص عشان الـ validator يرفضها
const coerceNumber = (value) => {
  const trimmed = value.trim();
  if (trimmed === "") return undefined;
  if (!NUMBER_REGEX.test(trimmed)) return value;

  const number = Number(trimmed);
  return Number.isFinite(number) ? number : value;
};

const coerceValue = (key, value, depth = 0) => {
  if (depth > MAX_DEPTH) badRequest(MSG.TOO_DEEP);

  if (Array.isArray(value)) {
    if (value.length > MAX_ARRAY_INDEX + 1) badRequest(MSG.TOO_MANY_ITEMS);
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
  if (ARRAY_FIELDS.has(key) && value.trim() === "") return [];
  if (BOOLEAN_FIELDS.has(key)) return coerceBoolean(value);
  if (NUMBER_FIELDS.has(key)) return coerceNumber(value);
  return value;
};

// ───────── المفاتيح المتداخلة ─────────

// "items[0][title]" → ["items", "0", "title"]
const parseKeyPath = (key) => {
  const match = KEY_REGEX.exec(key);
  if (!match) badRequest(MSG.INVALID_KEY(key));

  const parts = [match[1], ...Array.from(match[2].matchAll(KEY_PART_REGEX), (m) => m[1])];
  if (parts.length > MAX_DEPTH) badRequest(MSG.TOO_DEEP);

  parts.forEach((part, i) => {
    assertSafeKey(part);
    if (i > 0 && isIndex(part) && Number(part) > MAX_ARRAY_INDEX) badRequest(MSG.INDEX_TOO_LARGE);
  });

  return parts;
};

// بيكتب القيمة في المسار، وبيرفض أي تعارض (مثلاً a=1 مع a[b]=2)
const setNestedValue = (obj, parts, value, originalKey) => {
  let current = obj;
  const last = parts.length - 1;

  for (let i = 0; i < last; i += 1) {
    const part = parts[i];
    const nextIsIndex = isIndex(parts[i + 1]);

    if (hasOwn(current, part)) {
      const existing = current[part];
      const isWrongShape =
        existing === null || typeof existing !== "object" || Array.isArray(existing) !== nextIsIndex;
      if (isWrongShape) badRequest(MSG.CONFLICT(originalKey));
    } else {
      current[part] = nextIsIndex ? [] : {};
    }
    current = current[part];
  }

  if (hasOwn(current, parts[last])) badRequest(MSG.CONFLICT(originalKey));
  current[parts[last]] = value;
};

// ───────── الـ middleware ─────────

const assignEntry = (result, key, value) => {
  if (key.includes("[")) {
    const parts = parseKeyPath(key);
    // نوع التحويل بيتحدد باسم آخر جزء (مثلاً items[0][count] → count)
    setNestedValue(result, parts, coerceValue(parts[parts.length - 1], value), key);
    return;
  }

  assertSafeKey(key);
  if (hasOwn(result, key)) badRequest(MSG.CONFLICT(key));
  result[key] = coerceValue(key, value);
};

const parseFormDataBody = (req, _res, next) => {
  try {
    if (!req.is("multipart/form-data")) return next();

    const rawBody = req.body && typeof req.body === "object" ? req.body : {};
    const entries = Object.entries(rawBody);
    if (entries.length > MAX_KEYS) badRequest(MSG.TOO_MANY_KEYS);

    const result = {};
    for (const [key, value] of entries) assignEntry(result, key, value);

    req.body = result;
    next();
  } catch (error) {
    next(error);
  }
};

module.exports = parseFormDataBody;