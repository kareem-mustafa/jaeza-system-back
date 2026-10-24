// اختبارات تسمية الملفات العربية (utils/applicationFileNaming).
//
// التشغيل: node --test tests/
//
// ملاحظة: اختبارات إعادة التسمية بتشتغل جوه مجلد الرفع الفعلي (baseUploadsDir)
// لأن الدالة بتحسب الرابط النسبي منه. بنعمل مجلد مؤقت بإسم عشوائي لكل اختبار
// وبنمسحه في t.after حتى لو الاختبار فشل، فمفيش ملفات بتفضل في الرفع.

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

/** بيمسح المجلد بعد الاختبار (حتى لو فشل). maxRetries عشان ويندوز بيقفل الملفات أحيانًا. */
function cleanupAfter(t, dir) {
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
}

/** مجلد مؤقت جوه مجلد الرفع، بيتمسح تلقائيًا بعد الاختبار. */
function makeUploadsSandbox(t) {
  fs.mkdirSync(REAL_UPLOADS, { recursive: true });
  const dir = fs.mkdtempSync(path.join(REAL_UPLOADS, '.test-'));
  cleanupAfter(t, dir);
  return dir;
}

/** مجلد مؤقت في temp النظام، بيتمسح تلقائيًا بعد الاختبار. */
function makeTempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jaeza-test-'));
  cleanupAfter(t, dir);
  return dir;
}

/** بيكتب ملف جوه dir ويرجّع مساره الكامل. */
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

  test('بيفضل عربي (مفيش تحويل لـ latin)', () => {
    const name = buildReadableBaseName('نشاط مجتمعي', 'SAP-0007');
    assert.match(name, ARABIC_CHARS);
    assert.ok(name.includes('للطلب رقم SAP-0007'), `الاسم مفيهوش رقم الطلب: ${name}`);
  });

  test('بيشيل الحروف الممنوعة في أسماء الملفات', () => {
    const name = buildReadableBaseName('ملف: المجلة/النهائي؟ "1"', 'SPA-0001');
    assert.doesNotMatch(name, FORBIDDEN_CHARS, `الاسم فيه حروف ممنوعة: ${name}`);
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
      'مرفق تقييم بحث دولي (الفهرس بيبدأ من 0 والرقم المعروض من 1)',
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
  test('بيرجّع المسار نفسه لو متاح', async (t) => {
    const dir = makeTempDir(t);
    const p = await resolveUniquePath(dir, 'اسم', '.pdf');

    assert.equal(path.basename(p), 'اسم.pdf');
    assert.ok(!fs.existsSync(p), 'المسار المرجَّع لازم يكون فاضي');
  });

  test('بيضيف لاحقة قصيرة لو الاسم مأخوذ', async (t) => {
    const dir = makeTempDir(t);
    writeFile(dir, 'اسم.pdf');

    const p = await resolveUniquePath(dir, 'اسم', '.pdf');

    assert.equal(path.basename(p), 'اسم_1.pdf');
    assert.ok(!fs.existsSync(p), 'المسار المرجَّع لازم يكون فاضي');
  });

  // جديد: بيفترض إن اللاحقة بتزيد (_1 ثم _2). لو التنفيذ بيعمل حاجة تانية عدّل القيمة المتوقعة.
  test('بيكمّل العدّ لو الاسم و _1 مأخوذين', async (t) => {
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

  test('بتعمل rename على الـdisk وبترجّع الاسم العربي', async (t) => {
    const dir = makeUploadsSandbox(t);
    const original = writeFile(dir, 'original.pdf', 'test');

    const result = await renameStoredFile(original, OPTIONS);

    assert.ok(result, 'لازم ترجّع نتيجة');
    assert.equal(result.fileName, `${EXPECTED_BASE}.pdf`);
    assert.ok(fs.existsSync(result.path), 'الملف الجديد لازم يكون موجود');
    assert.ok(!fs.existsSync(original), 'الملف القديم لازم يتمسح من مكانه');
    assert.equal(fs.readFileSync(result.path, 'utf8'), 'test', 'المحتوى لازم ميتغيرش');
    assert.ok(result.url.startsWith('/uploads/'), `الرابط لازم يبدأ بـ /uploads/: ${result.url}`);
  });

  test('الملف بيفضل في نفس المجلد (rename مش نقل)', async (t) => {
    const dir = makeUploadsSandbox(t);
    const original = writeFile(dir, 'original.pdf');

    const result = await renameStoredFile(original, OPTIONS);

    assert.equal(path.dirname(path.resolve(result.path)), dir);
  });

  test('الرابط معمول له encoding مرة واحدة بس ويفتح الاسم العربي', async (t) => {
    const dir = makeUploadsSandbox(t);
    const original = writeFile(dir, 'original.pdf');

    const { url, fileName } = await renameStoredFile(original, OPTIONS);

    assert.doesNotMatch(url, /\s/, 'الرابط فيه مسافات من غير encoding');
    assert.ok(!url.includes('%25'), 'الرابط معمول له encoding مرتين');
    assert.ok(
      url.endsWith(encodeURIComponent(fileName)),
      'آخر جزء في الرابط لازم يكون الاسم بعد encodeURIComponent'
    );
    assert.equal(
      decodeURIComponent(url).split('/').pop(),
      fileName,
      'فك الـencoding لازم يرجّع الاسم العربي بالظبط'
    );
  });

  test('لو فيه تعارض بيتضاف لاحقة قصيرة بس', async (t) => {
    const dir = makeUploadsSandbox(t);
    const firstPath = writeFile(dir, `${EXPECTED_BASE}.pdf`, 'a');
    const second = writeFile(dir, 'second.pdf', 'b');

    const result = await renameStoredFile(second, OPTIONS);

    assert.ok(result, 'لازم ترجّع نتيجة');
    assert.equal(result.fileName, `${EXPECTED_BASE}_1.pdf`);
    assert.equal(fs.readFileSync(firstPath, 'utf8'), 'a', 'الملف الأول ميتلمسش');
    assert.equal(fs.readFileSync(result.path, 'utf8'), 'b', 'محتوى الملف التاني لازم يتنقل سليم');
    assert.ok(!fs.existsSync(second), 'الملف الأصلي لازم يتمسح من مكانه');
  });
});