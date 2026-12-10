process.env.JWT_SECRET ||= "test-secret";

/**
 * استبدال ملف عربي في خانة واحدة:
 *  - الرفعة الجديدة تاخد الاسم النهائي نفسه (بدون لاحقة -2) وتكتب فوق القديم.
 *  - المستند والمرفق يشاوروا على الاسم الموجود فعلًا على القرص.
 *  - يفضل ملف واحد للخانة، فلا ملف يتيم.
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  labelForField,
  buildReadableBaseName,
  renameUploadedFiles,
  restoreCleanFileNames,
  replaceUrlsInApplication,
} = require("../utils/appreciation/human/files");
const { baseUploadsDir } = require("../utils/appreciation/human/multer");
const { diskPathToUrl } = require("../utils/appreciation/human/files");

const REAL_UPLOADS = path.resolve(baseUploadsDir);
const FIELD = "scientificActivity[communityActivities][0][proof]";
const APPLICATION_ID = "app-1";

const makeWorkDir = (t) => {
  const dir = fs.mkdtempSync(path.join(REAL_UPLOADS, "replace-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
};

const makeFile = (dir, name, body) => {
  const filePath = path.join(dir, name);
  fs.writeFileSync(filePath, body);
  return filePath;
};

test("replace: the new file takes the clean name and the old one is gone", async (t) => {
  const dir = makeWorkDir(t);
  const label = labelForField(FIELD);
  const cleanName = `${buildReadableBaseName(label, undefined, APPLICATION_ID)}.pdf`;

  const oldPath = makeFile(dir, cleanName, "old");
  const oldUrl = diskPathToUrl(oldPath);

  const uploaded = {
    path: makeFile(dir, "TEST_ARABIC_إثبات نشاط.pdf", "new"),
    fieldname: FIELD,
    originalname: "TEST_ARABIC إثبات نشاط.pdf",
    filename: "TEST_ARABIC_إثبات نشاط.pdf",
  };

  await renameUploadedFiles([uploaded], { applicationId: APPLICATION_ID });

  // الاسم النهائي اتحدد وقت الرفع، والملف الجديد كتب فوق القديم بنفس الاسم
  assert.equal(path.basename(uploaded.path), cleanName);
  assert.equal(fs.readFileSync(oldPath, "utf8"), "new", "the old content must be gone");

  const application = {
    scientificActivity: { communityActivities: [{ file: diskPathToUrl(uploaded.path) }] },
  };
  const storedUrl = application.scientificActivity.communityActivities[0].file;

  assert.equal(storedUrl, oldUrl, "the document must hold the final URL");

  // خطوة الاسم النظيف بعد الحفظ ما لازم تلاقي حاجة تعملها
  const map = await restoreCleanFileNames({
    files: [uploaded],
    applicationId: APPLICATION_ID,
    freedUrls: [oldUrl],
  });
  assert.equal(map.size, 0, "no rename must be needed after the save");

  replaceUrlsInApplication(application, new Map([[storedUrl, storedUrl]]));

  const finalPath = path.join(REAL_UPLOADS, decodeURIComponent(storedUrl.replace(/^\/?uploads\//, "")));
  assert.equal(fs.existsSync(finalPath), true, "the URL must point at a real file");
  assert.equal(path.basename(finalPath), cleanName);

  const all = fs.readdirSync(dir);
  assert.deepEqual(all, [cleanName], "one file for one field, no orphan");
});

test("replace: the same name is reused without a suffix", async (t) => {
  const dir = makeWorkDir(t);
  const cleanName = `${buildReadableBaseName(labelForField(FIELD), undefined, APPLICATION_ID)}.pdf`;
  const filePath = makeFile(dir, cleanName, "old");

  const uploaded = { path: filePath, fieldname: FIELD, originalname: "TEST_ARABIC.pdf", filename: cleanName };

  const map = await restoreCleanFileNames({
    files: [uploaded],
    applicationId: APPLICATION_ID,
    freedUrls: [],
  });

  assert.equal(map.size, 0, "nothing to rename when the name is already clean");
  assert.deepEqual(fs.readdirSync(dir), [cleanName]);
});

test("replaceUrlsInApplication rewrites nested URLs", () => {
  const doc = { scientificActivity: { communityActivities: [{ file: "/uploads/a-2.pdf" }] } };
  replaceUrlsInApplication(doc, new Map([["/uploads/a-2.pdf", "/uploads/a.pdf"]]));
  assert.equal(doc.scientificActivity.communityActivities[0].file, "/uploads/a.pdf");
});
