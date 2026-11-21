// عقد ثابت: أي اسم يُفكّ من require لموديول داخل utils/ لازم يكون معرّفًا فعلًا في
// module.exports، وإلا يصبح undefined وقت التشغيل (وهو سبب
// TypeError: renameSuperiorityGeneralFiles is not a function).

const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const CONTROLLER_ROOT = path.join(__dirname, "..", "controller", "superiority");

const DESTRUCTURED_REQUIRE =
  /const\s*\{([\s\S]*?)\}\s*=\s*require\(\s*["']([^"']+)["']\s*\)/g;

const findApplicationControllers = (root) =>
  fs
    .readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(root, entry.name, "application.js"))
    .filter((file) => fs.existsSync(file));

const destructuredNames = (body) =>
  body
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => part.split(":")[0].trim())
    .filter((name) => /^[A-Za-z_$][\w$]*$/.test(name));

describe("controller/superiority/*/application.js: كل اسم من utils معرّف فعلًا", () => {
  const controllers = findApplicationControllers(CONTROLLER_ROOT);

  test("تم العثور على الكونترولرات", () => {
    assert.ok(controllers.length >= 2, `الكونترولرات الموجودة: ${controllers.join(", ")}`);
  });

  for (const file of controllers) {
    test(path.relative(CONTROLLER_ROOT, file), () => {
      const source = fs.readFileSync(file, "utf8");
      const missing = [];
      let checked = 0;

      for (const match of source.matchAll(DESTRUCTURED_REQUIRE)) {
        const [, body, specifier] = match;
        // جسم فكّ التعبير لا بد أن يكون قائمة أسماء فقط؛ أي تصريح/دالة داخل الجسم
        // يعني مطابقة عابرة (زي const { a } = await fn({...})) — نتجاهلها.
        if (/\bconst\s|\bawait\b|\bfunction\b|=>/.test(body)) continue;
        if (!/(^|\/)utils\//.test(specifier)) continue;

        const modulePath = require.resolve(path.resolve(path.dirname(file), specifier));
        const exported = require(modulePath);

        for (const name of destructuredNames(body)) {
          checked += 1;
          if (!exported || exported[name] === undefined) {
            missing.push(`${name} من ${specifier}`);
          }
        }
      }

      assert.ok(checked > 0, "لم يتم العثور على أي require من utils");
      assert.deepEqual(missing, [], `أسماء غير معرّفة: ${missing.join(" | ")}`);
    });
  }
});
