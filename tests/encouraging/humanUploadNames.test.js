process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

// رفع عدة ملفات بنفس الاسم في نفس الطلب يجب أن يُخزّن كل ملف باسم مسار فريد،
// وإلا يكتب أحدها فوق الآخر فيضيع الملف ويبقى في الطلب رابط لملف غير موجود.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const express = require("express");
const fs = require("fs");

const UPLOADERS = [
  { name: "المشترك", modulePath: "../../utils/multer", awardType: "scientificPublishing" },
  { name: "التشجيعية - إنساني", modulePath: "../../utils/encouraging/human/multer", awardType: "encouraging" },
  { name: "التشجيعية - علمي", modulePath: "../../utils/encouraging/general/multer", awardType: "encouraging" },
  { name: "التفوق - إنساني", modulePath: "../../utils/superiority/human/multer", awardType: "superiority" },
  { name: "التفوق - علمي", modulePath: "../../utils/superiority/general/multer", awardType: "superiority" },
  { name: "التقديرية - إنساني", modulePath: "../../utils/appreciation/human/multer", awardType: "appreciation" },
  { name: "التقديرية - علمي", modulePath: "../../utils/appreciation/general/multer", awardType: "appreciation" },
];

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const variant = (index) => Buffer.concat([png, Buffer.from(`variant-${index}`)]);

const startServer = (upload) => {
  const app = express();
  app.post("/:awardType/upload", upload.array("files"), (req, res) => {
    res.json(
      req.files.map((file) => ({
        path: file.path,
        filename: file.filename,
        exists: fs.existsSync(file.path),
        content: fs.readFileSync(file.path).toString("latin1"),
      })),
    );
  });
  return new Promise((resolve) => {
    const server = app.listen(0, () => resolve(server));
  });
};

for (const uploader of UPLOADERS) {
  test(`${uploader.name}: رفع صور بنفس الاسم في طلب واحد يحفظ كل صورة في مسار مستقل`, async () => {
    const { upload, baseUploadsDir } = require(uploader.modulePath);
    const server = await startServer(upload);
    const uploadedPaths = [];
    try {
      const { port } = server.address();
      const form = new FormData();
      for (let index = 0; index < 6; index += 1) {
        form.append(
          "files",
          new Blob([variant(index)], { type: "image/png" }),
          "Screenshot 2026-01-20 124239.png",
        );
      }

      const response = await fetch(`http://127.0.0.1:${port}/${uploader.awardType}/upload`, {
        method: "POST",
        body: form,
      });
      assert.equal(response.status, 200);
      const files = await response.json();
      uploadedPaths.push(...files.map((file) => file.path));

      assert.equal(files.length, 6);
      assert.equal(new Set(files.map((file) => file.filename)).size, 6);
      assert.equal(new Set(files.map((file) => file.path)).size, 6);
      files.forEach((file) => assert.equal(file.exists, true));

      // كل مسار لازم يحتوي محتوى الملف الذي أُرسل معه، لا محتوى ملف آخر.
      files.forEach((file, index) => {
        assert.ok(
          file.content.includes(`variant-${index}`),
          `الملف رقم ${index} يحتوي محتوى ملف آخر`,
        );
      });
    } finally {
      await new Promise((resolve) => server.close(resolve));
      for (const filePath of uploadedPaths) {
        if (filePath.startsWith(baseUploadsDir)) fs.rmSync(filePath, { force: true });
      }
    }
  });
}
