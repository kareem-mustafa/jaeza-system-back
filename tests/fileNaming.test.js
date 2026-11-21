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
  draftNumber,
  labelFromStoredName,
  labelForField,
  resolveUniquePath,
  renameStoredFile,
  renameUploadedFiles,
  renameApplicationFiles,
  relativeUrl,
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
// buildReadableBaseName / draftNumber
// ---------------------------------------------------------------------------

describe('buildReadableBaseName', () => {
  test('المسودة: رقم بسيط من معرّف الطلب (بدون كلام زيادة)', () => {
    const name = buildReadableBaseName('ملف المجلة', null, 'abc123');
    assert.equal(name, `tmp-${draftNumber('abc123')}-ملف المجلة`);
    assert.match(name, /^tmp-\d{4}-.+/);
  });

  test('المسودة من غير معرّف: رقم افتراضي', () => {
    assert.equal(buildReadableBaseName('ملف المجلة'), 'tmp-0000-ملف المجلة');
  });

  test('بعد التقديم: يبدأ بالرقم المرجعي للطلب', () => {
    assert.equal(
      buildReadableBaseName('ملف المجلة', 'SPA-0001'),
      'SPA-0001-ملف المجلة'
    );
  });

  test('يظل عربيًّا (بلا تحويل إلى اللاتينية)', () => {
    const name = buildReadableBaseName('نشاط مجتمعي', 'SAP-0007');
    assert.match(name, ARABIC_CHARS);
    assert.ok(name.startsWith('SAP-0007-'), `الاسم لا يبدأ برقم الطلب: ${name}`);
  });

  test('يزيل الحروف الممنوعة في أسماء الملفات', () => {
    const name = buildReadableBaseName('ملف: المجلة/النهائي؟ "1"', 'SPA-0001');
    assert.doesNotMatch(name, FORBIDDEN_CHARS, `الاسم يتضمن حروفًا ممنوعة: ${name}`);
    assert.match(name, ARABIC_CHARS);
  });
});

describe('labelFromStoredName', () => {
  test('يستخرج التسمية من اسم مسودة قديم أو اسم بعد التقديم', () => {
    assert.equal(labelFromStoredName('tmp-6099-ملف المجلة.pdf'), 'ملف المجلة');
    assert.equal(labelFromStoredName('tmp-a1b2c3-ترجمة كتاب 1.pdf'), 'ترجمة كتاب 1');
    assert.equal(labelFromStoredName('SPA-0001-ملف المجلة-2.pdf'), 'ملف المجلة');
    assert.equal(
      labelFromStoredName(encodeURIComponent('tmp-6099-ترجمة كتاب 1.pdf')),
      'ترجمة كتاب 1'
    );
  });
});

// ---------------------------------------------------------------------------
// labelForField
// ---------------------------------------------------------------------------

describe('labelForField', () => {
  const CASES = [
    ['مرفق بحث بالمفتاح المسطّح', 'add0_journalFile', 'بحث 1 المجلة'],
    ['بند نشاط علمي (مؤلف علمي)', 'pdf__scientificActivity.publishedWorks', 'مؤلف علمي'],
    [
      'رقم العنصر جزء من التسمية',
      'pdf__scientificActivity.publishedWorks[2].pdf',
      'مؤلف علمي 3',
    ],
    [
      'ترجمة كتاب في التقديرية الإنسانية',
      'pdf__scientificActivity.academicActivities.bookTranslations[0].pdf',
      'ترجمة كتاب 1',
    ],
    [
      'صيغة proof من الواجهة',
      'scientificActivity.academicActivities.bookTranslations[1][proof]',
      'ترجمة كتاب 2',
    ],
    [
      'مرفق تقييم بحث دولي (يبدأ الفهرس من 0 والرقم المعروض من 1)',
      'internationalResearchEvaluation[2][attachments][invoice]',
      'بحث 3 invoice',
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

    assert.equal(path.basename(p), 'اسم-2.pdf');
    assert.ok(!fs.existsSync(p), 'يجب أن يكون المسار المُرجَع فارغًا');
  });

  test('يكمل العدّ إذا كان الاسم و -2 مأخوذين', async (t) => {
    const dir = makeTempDir(t);
    writeFile(dir, 'اسم.pdf');
    writeFile(dir, 'اسم-2.pdf');

    const p = await resolveUniquePath(dir, 'اسم', '.pdf');

    assert.equal(path.basename(p), 'اسم-3.pdf');
  });
});

// ---------------------------------------------------------------------------
// renameStoredFile
// ---------------------------------------------------------------------------

describe('renameStoredFile', () => {
  const OPTIONS = { label: 'ملف المجلة', applicationCode: 'SPA-0001' };
  const EXPECTED_BASE = 'SPA-0001-ملف المجلة';

  test('تنفّذ rename على القرص وترجع الاسم المرتبط بالطلب', async (t) => {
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

  test('إعادة التسمية مرة تانية لنفس الملف ما تضيفش لاحقة', async (t) => {
    const dir = makeUploadsSandbox(t);
    const original = writeFile(dir, 'original.pdf');

    const first = await renameStoredFile(original, OPTIONS);
    const second = await renameStoredFile(first.path, OPTIONS);

    assert.equal(second.fileName, first.fileName);
    assert.equal(second.path, first.path);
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
    assert.equal(result.fileName, `${EXPECTED_BASE}-2.pdf`);
    assert.equal(fs.readFileSync(firstPath, 'utf8'), 'a', 'يجب ألا يُلمس الملف الأول');
    assert.equal(fs.readFileSync(result.path, 'utf8'), 'b', 'يجب أن ينتقل محتوى الملف الثاني سليمًا');
    assert.ok(!fs.existsSync(second), 'يجب أن يُمسح الملف الأصلي من مكانه');
  });

  test('المسودة تاخد رقم بسيط من معرّف الطلب', async (t) => {
    const dir = makeUploadsSandbox(t);
    const original = writeFile(dir, 'original.pdf');

    const result = await renameStoredFile(original, {
      label: 'ملف المجلة',
      draftId: 'abc123',
    });

    assert.equal(result.fileName, `tmp-${draftNumber('abc123')}-ملف المجلة.pdf`);
  });
});

// ---------------------------------------------------------------------------
// renameUploadedFiles
// ---------------------------------------------------------------------------

describe('renameUploadedFiles', () => {
  test('يربط كل ملف بالطلب: رقم مؤقت في المسودة ورقم مرجعي بعد التقديم', async (t) => {
    const dir = makeUploadsSandbox(t);
    const makeFile = (name, fieldname) => ({
      fieldname,
      originalname: name,
      filename: name,
      path: writeFile(dir, name),
      mimetype: 'application/pdf',
    });
    const files = [
      makeFile('a.pdf', 'pdf__scientificActivity.academicActivities.bookTranslations[0].pdf'),
      makeFile('b.pdf', 'add0_journalFile'),
    ];

    await renameUploadedFiles(files, { applicationId: 'abc123' });
    assert.deepEqual(
      files.map((f) => f.filename),
      [
        `tmp-${draftNumber('abc123')}-ترجمة كتاب 1.pdf`,
        `tmp-${draftNumber('abc123')}-بحث 1 المجلة.pdf`,
      ]
    );

    await renameUploadedFiles(files, { applicationCode: 'SPA-0001', applicationId: 'abc123' });
    assert.deepEqual(
      files.map((f) => f.filename),
      ['SPA-0001-ترجمة كتاب 1.pdf', 'SPA-0001-بحث 1 المجلة.pdf']
    );
    assert.ok(files.every((f) => fs.existsSync(f.path)), 'الملفات لازم تفضل موجودة بعد إعادة التسمية');
  });
});

// ---------------------------------------------------------------------------
// renameApplicationFiles
// ---------------------------------------------------------------------------

describe('renameApplicationFiles', () => {
  test('يعيد تسمية الروابط المدمجة في المستند حتى لو ما كانش Attachment', async (t) => {
    const dir = makeUploadsSandbox(t);
    const original = writeFile(dir, 'tmp-6099-ترجمة كتاب 1.pdf', 'pdf');
    const oldUrl = relativeUrl(original);
    const application = {
      _id: 'abc123',
      scientificActivity: {
        academicActivities: {
          bookTranslations: [{ title: 'كتاب', pdf: oldUrl }],
        },
      },
    };

    const result = await renameApplicationFiles({
      application,
      applicationCode: 'SPA-0001',
      Attachment: null,
    });

    assert.equal(result.renamed, 1);
    assert.equal(
      application.scientificActivity.academicActivities.bookTranslations[0].pdf,
      relativeUrl(path.join(dir, 'SPA-0001-ترجمة كتاب 1.pdf'))
    );
    assert.ok(fs.existsSync(path.join(dir, 'SPA-0001-ترجمة كتاب 1.pdf')));
  });
});
