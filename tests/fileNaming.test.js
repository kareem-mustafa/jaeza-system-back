// اختبارات تسمية الملفات العربية (utils/applicationFileNaming).
//
// التشغيل: node --test tests/
//
// ملاحظة: اختبارات إعادة التسمية تعمل داخل مجلد الرفع الفعلي (baseUploadsDir)
// لأن الدالة تحسب الرابط النسبي منه. نُنشئ مجلدًا مؤقتًا باسم عشوائي لكل اختبار
// ونمسحه في t.after حتى لو فشل الاختبار، فلا تبقى ملفات زائدة في الرفع.

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  buildReadableBaseName,
  labelForField,
  resolveUniquePath,
  renameStoredFile,
} = require('../utils/applicationFileNaming');
const { baseUploadsDir } = require('../utils/multer');

const REAL_UPLOADS = path.resolve(baseUploadsDir);
const ARABIC_CHARS = /[\u0600-\u06FF]/;
const FORBIDDEN_CHARS = /[\\/:*?"<>|]/;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** يمسح المجلد بعد الاختبار (حتى لو فشل). خيار maxRetries لأن ويندوز يحتجز الملفات أحيانًا. */
function cleanupAfter(t, dir) {
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
}

/** مجلد مؤقت داخل مجلد الرفع، يُمسح تلقائيًا بعد الاختبار. */
function makeUploadsSandbox(t) {
  fs.mkdirSync(REAL_UPLOADS, { recursive: true });
  const dir = fs.mkdtempSync(path.join(REAL_UPLOADS, '.test-'));
  cleanupAfter(t, dir);
  return dir;
}

/** مجلد مؤقت في temp النظام، يُمسح تلقائيًا بعد الاختبار. */
function makeTempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jaeza-test-'));
  cleanupAfter(t, dir);
  return dir;
}

/** يكتب ملفًا داخل dir ويرجع مساره الكامل. */
function writeFile(dir, name, content = 'x') {
  const filePath = path.join(dir, name);
  fs.writeFileSync(filePath, content);
  return filePath;
}

// ---------------------------------------------------------------------------
// buildReadableBaseName
// ---------------------------------------------------------------------------

describe('buildReadableBaseName', () => {
  test('من غير رقم طلب', () => {
    assert.equal(buildReadableBaseName('ملف المجلة'), 'الملف الخاص بـ ملف المجلة');
  });

  test('مع رقم الطلب', () => {
    assert.equal(
      buildReadableBaseName('ملف المجلة', 'SPA-0001'),
      'الملف الخاص بـ ملف المجلة للطلب رقم SPA-0001'
    );
  });

  test('يظل عربيًّا (بلا تحويل إلى اللاتينية)', () => {
    const name = buildReadableBaseName('نشاط مجتمعي', 'SAP-0007');
    assert.match(name, ARABIC_CHARS);
    assert.ok(name.includes('للطلب رقم SAP-0007'), `الاسم لا يتضمن رقم الطلب: ${name}`);
  });

  test('يزيل الحروف الممنوعة في أسماء الملفات', () => {
    const name = buildReadableBaseName('ملف: المجلة/النهائي؟ "1"', 'SPA-0001');
    assert.doesNotMatch(name, FORBIDDEN_CHARS, `الاسم يتضمن حروفًا ممنوعة: ${name}`);
    assert.match(name, ARABIC_CHARS);
  });
});

// ---------------------------------------------------------------------------
// labelForField
// ---------------------------------------------------------------------------

describe('labelForField', () => {
  const CASES = [
    ['مرفق بحث بالمفتاح المسطّح', 'add0_journalFile', 'ملف بحث رقم 1 - ملف المجلة'],
    ['بند نشاط علمي (مؤلف علمي)', 'pdf__scientificActivity.publishedWorks', 'مؤلف علمي'],
    [
      'مرفق تقييم بحث دولي (يبدأ الفهرس من 0 والرقم المعروض من 1)',
      'internationalResearchEvaluation[2][attachments][invoice]',
      'ملف بحث رقم 3 - invoice',
    ],
  ];

  for (const [title, field, expected] of CASES) {
    test(title, () => {
      assert.equal(labelForField(field), expected);
    });
  }
});

// ---------------------------------------------------------------------------
// resolveUniquePath
// ---------------------------------------------------------------------------

describe('resolveUniquePath', () => {
  test('يرجع المسار نفسه إذا كان متاحًا', async (t) => {
    const dir = makeTempDir(t);
    const p = await resolveUniquePath(dir, 'اسم', '.pdf');

    assert.equal(path.basename(p), 'اسم.pdf');
    assert.ok(!fs.existsSync(p), 'يجب أن يكون المسار المُرجَع فارغًا');
  });

  test('يضيف لاحقة قصيرة إذا كان الاسم مأخوذًا', async (t) => {
    const dir = makeTempDir(t);
    writeFile(dir, 'اسم.pdf');

    const p = await resolveUniquePath(dir, 'اسم', '.pdf');

    assert.equal(path.basename(p), 'اسم_1.pdf');
    assert.ok(!fs.existsSync(p), 'يجب أن يكون المسار المُرجَع فارغًا');
  });

  // جديد: يفترض أن اللاحقة تزيد (_1 ثم _2). إذا نفّذ التنفيذ شيئًا آخر فعدِّل القيمة المتوقعة.
  test('يكمل العدّ إذا كان الاسم و _1 مأخوذين', async (t) => {
    const dir = makeTempDir(t);
    writeFile(dir, 'اسم.pdf');
    writeFile(dir, 'اسم_1.pdf');

    const p = await resolveUniquePath(dir, 'اسم', '.pdf');

    assert.equal(path.basename(p), 'اسم_2.pdf');
  });
});

// ---------------------------------------------------------------------------
// renameStoredFile
// ---------------------------------------------------------------------------

describe('renameStoredFile', () => {
  const OPTIONS = { label: 'ملف المجلة', applicationCode: 'SPA-0001' };
  const EXPECTED_BASE = 'الملف الخاص بـ ملف المجلة للطلب رقم SPA-0001';

  test('تنفّذ rename على القرص وترجع الاسم العربي', async (t) => {
    const dir = makeUploadsSandbox(t);
    const original = writeFile(dir, 'original.pdf', 'test');

    const result = await renameStoredFile(original, OPTIONS);

    assert.ok(result, 'يجب أن تُرجِع نتيجة');
    assert.equal(result.fileName, `${EXPECTED_BASE}.pdf`);
    assert.ok(fs.existsSync(result.path), 'يجب أن يكون الملف الجديد موجودًا');
    assert.ok(!fs.existsSync(original), 'يجب أن يُمسح الملف القديم من مكانه');
    assert.equal(fs.readFileSync(result.path, 'utf8'), 'test', 'يجب ألا يتغير المحتوى');
    assert.ok(result.url.startsWith('/uploads/'), `يجب أن يبدأ الرابط بـ /uploads/: ${result.url}`);
  });

  test('يظل الملف في المجلد نفسه (rename وليس نقلًا)', async (t) => {
    const dir = makeUploadsSandbox(t);
    const original = writeFile(dir, 'original.pdf');

    const result = await renameStoredFile(original, OPTIONS);

    assert.equal(path.dirname(path.resolve(result.path)), dir);
  });

  test('الرابط معمول له encoding مرة واحدة بس ويفتح الاسم العربي', async (t) => {
    const dir = makeUploadsSandbox(t);
    const original = writeFile(dir, 'original.pdf');

    const { url, fileName } = await renameStoredFile(original, OPTIONS);

    assert.doesNotMatch(url, /\s/, 'الرابط يتضمن مسافات دون encoding');
    assert.ok(!url.includes('%25'), 'طُبِّق encoding على الرابط مرتين');
    assert.ok(
      url.endsWith(encodeURIComponent(fileName)),
      'يجب أن يكون آخر جزء في الرابط الاسم بعد encodeURIComponent'
    );
    assert.equal(
      decodeURIComponent(url).split('/').pop(),
      fileName,
      'يجب أن يرجع فك الـencoding الاسم العربي تمامًا'
    );
  });

  test('عند وجود تعارض تُضاف لاحقة قصيرة فقط', async (t) => {
    const dir = makeUploadsSandbox(t);
    const firstPath = writeFile(dir, `${EXPECTED_BASE}.pdf`, 'a');
    const second = writeFile(dir, 'second.pdf', 'b');

    const result = await renameStoredFile(second, OPTIONS);

    assert.ok(result, 'يجب أن تُرجِع نتيجة');
    assert.equal(result.fileName, `${EXPECTED_BASE}_1.pdf`);
    assert.equal(fs.readFileSync(firstPath, 'utf8'), 'a', 'يجب ألا يُلمس الملف الأول');
    assert.equal(fs.readFileSync(result.path, 'utf8'), 'b', 'يجب أن ينتقل محتوى الملف الثاني سليمًا');
    assert.ok(!fs.existsSync(second), 'يجب أن يُمسح الملف الأصلي من مكانه');
  });
});