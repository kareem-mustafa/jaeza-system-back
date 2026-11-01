// اختبار انحدار: updateApplication في قطاع العلوم الإنسانية لازم يعيد تسمية الملفات المرفقة.
//
// السبب الأصلي: الكونترولر كان بيستورد renameSuperiorityGeneralFiles (غير موجودة)
// من utils/applicationFileNaming، فأي حفظ لمسودة بها ملفات كان يرمي
// TypeError: renameSuperiorityGeneralFiles is not a function → 500.

const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const naming = require("../utils/applicationFileNaming");
const { baseUploadsDir } = require("../utils/multer");

// نركّب المراقب قبل تحميل الكونترولر، لأن الكونترولر بيفكّ التصدير وقت الـ require.
const realRenameUploadedFiles = naming.renameUploadedFiles;
let renameCalls = [];
let renamedSnapshot = [];

naming.renameUploadedFiles = async (files, options) => {
  await realRenameUploadedFiles(files, options);
  renameCalls.push({ files, options });
  renamedSnapshot = files.map((file) => ({
    fieldname: file.fieldname,
    path: file.path,
    filename: file.filename,
    existed: fs.existsSync(file.path),
  }));
};

const { updateApplication } = require("../controller/superiority/human/application");
const Application = require("../models/superiority/human/application");

const REAL_UPLOADS = path.resolve(baseUploadsDir);

function makeUploadsSandbox(t) {
  fs.mkdirSync(REAL_UPLOADS, { recursive: true });
  const dir = fs.mkdtempSync(path.join(REAL_UPLOADS, ".test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}

describe("human updateApplication يعيد تسمية الملفات المرفقة", () => {
  test("لا يرمي renameSuperiorityGeneralFiles ويعيد تسمية الملف على القرص", async (t) => {
    const dir = makeUploadsSandbox(t);
    const originalPath = path.join(dir, "original.pdf");
    fs.writeFileSync(originalPath, "pdf-bytes");

    const file = {
      fieldname: "add0_journalFile",
      originalname: "original.pdf",
      filename: "abcdef123456.pdf",
      path: originalPath,
      mimetype: "application/pdf",
      size: 9,
    };

    const application = new Application({
      status: "pending",
      internationalResearchEvaluation: [],
    });

    const res = {
      statusCode: null,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        return this;
      },
    };
    const errors = [];
    const req = {
      user: { _id: "admin-1", id: "admin-1", role: "admin" },
      body: { status: "pending" },
      files: [file],
      _existingApplication: application,
    };

    renameCalls = [];
    renamedSnapshot = [];

    await updateApplication(req, res, (err) => errors.push(err));

    assert.equal(errors.length, 0, `خطأ غير متوقع: ${errors[0]?.stack || errors[0]}`);
    assert.equal(renameCalls.length, 1, "renameUploadedFiles لازم تُنادى مرة واحدة");
    assert.equal(renameCalls[0].files, req.files, "لازم تمرير نفس ملفات الطلب");

    const snapshot = renamedSnapshot[0];
    assert.ok(snapshot, "لازم إعادة تسمية الملف");
    assert.notEqual(snapshot.path, originalPath, "مسار الملف لازم يتغير");
    assert.ok(snapshot.existed, "الملف بعد إعادة التسمية لازم يكون موجودًا");
    assert.ok(
      snapshot.filename.startsWith("tmp-"),
      `اسم الملف المؤقت غير متوقع: ${snapshot.filename}`
    );
    assert.ok(!fs.existsSync(originalPath), "المسار القديم لازم يختفي");

    // قبل الإصلاح كان الرد 500 من TypeError؛ الآن يكمل للتحقق ويرجع 400
    assert.equal(res.statusCode, 400, `رد غير متوقع: ${JSON.stringify(res.body)}`);
    assert.equal(res.body.code, "INCOMPLETE_PENDING");
  });
});
