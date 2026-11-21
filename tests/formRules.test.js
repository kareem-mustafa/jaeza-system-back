// اختبارات قاعدة المحكّمين (3 نشطين + استبدال مسموح) + أوضاع الفحص.
//
// التشغيل: node --test tests/

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  getFormRules,
  hintForField,
  VALIDATION_MODES,
  JUDGES_COUNT,
  SCIENTIFIC_PUBLISHING_JUDGES_COUNT,
} = require('../config/formRules');

// ---------------------------------------------------------------------------
// عدد المحكّمين
// ---------------------------------------------------------------------------

test('عدد المحكّمين: النشر العلمي 1، والتفوق العام 3', () => {
  assert.equal(SCIENTIFIC_PUBLISHING_JUDGES_COUNT, 1);
  assert.equal(JUDGES_COUNT, 3);

  const rules = getFormRules();
  assert.equal(rules.scientificPublishingJudgesCount, 1);
  assert.equal(rules.judgesCount, 3);
});

test('قاعدة تعيين المحكّمين: النشر العلمي محكّم واحد ثابت (من غير استبدال)', () => {
  const form = getFormRules().forms.scientificPublishingJudgeAssignment;
  assert.equal(form.activeJudgesCount, 1);
  assert.equal(form.replacementAllowed, false);

  const { judgeIds } = form.fields;
  assert.equal(judgeIds.minItems, 1);
  assert.equal(judgeIds.maxItems, 1);
  assert.ok(judgeIds.hint.includes('محكّم واحد'), 'يجب أن يذكر التلميح "محكّم واحد"');
});

test('قاعدة تعيين المحكّمين: التفوق العام من 1 إلى 3 نشطين + استبدال مسموح', () => {
  const form = getFormRules().forms.judgeAssignment;
  assert.equal(form.activeJudgesCount, 3);
  assert.equal(form.replacementAllowed, true);

  const { judgeIds } = form.fields;
  assert.equal(judgeIds.minItems, 1);
  assert.equal(judgeIds.maxItems, 3);
  assert.ok(judgeIds.messages.range.includes('3'), 'يجب أن تذكر رسالة النطاق الرقم 3');
});

test('سبب الاستبدال: حقل موجود برسالة وتلميح', () => {
  const { reason } = getFormRules().forms.judgeAssignment.fields;
  assert.ok(reason, 'يجب أن يوجد حقل لسبب الاستبدال');
  assert.ok(reason.messages.required, 'يجب أن توجد رسالة "مطلوب"');
  assert.ok(reason.hint.includes('استبدال'), 'يجب أن يذكر التلميح الاستبدال');
});

// ---------------------------------------------------------------------------
// أوضاع الفحص
// ---------------------------------------------------------------------------

test('أوضاع الفحص: مسودة (صيغ بس) وتقديم (كل القواعد)', () => {
  const EXPECTED = {
    draft: { requireRequiredFields: false, enforceFormats: true, requireFiles: false },
    submit: { requireRequiredFields: true, enforceFormats: true, requireFiles: true },
  };

  for (const [mode, flags] of Object.entries(EXPECTED)) {
    const actual = VALIDATION_MODES[mode];
    assert.ok(actual, `وضع الفحص "${mode}" غير موجود`);

    for (const [flag, expected] of Object.entries(flags)) {
      assert.equal(actual[flag], expected, `${mode}.${flag} يجب أن تكون ${expected}`);
    }
    assert.ok(actual.description, `وضع "${mode}" يحتاج وصفًا`);
  }
});

// ---------------------------------------------------------------------------
// حالات المحكّم
// ---------------------------------------------------------------------------

test('حالات المحكّم: تسميات + ألوان + انتقالات من الباك', () => {
  const rules = getFormRules();

  for (const key of ['judgeProgress', 'judgmentStatus']) {
    const group = rules[key];
    assert.ok(group, `${key} غير موجود`);
    assert.ok(group.values.length > 0, `${key}.values فارغة`);
    assert.ok(group.labels, `${key}.labels ناقصة`);
    assert.ok(group.colors, `${key}.colors ناقصة`);
    assert.ok(group.transitions, `${key}.transitions ناقصة`);
  }
});

// جديد: يفترض أن labels و colors كائنان مفتاحُهما قيمة الحالة. إذا اختلف شكلهما (مثلًا array) فعدِّل الفحص.
test('حالات المحكّم: لكل حالة تسمية ولون', () => {
  const rules = getFormRules();

  for (const key of ['judgeProgress', 'judgmentStatus']) {
    for (const value of rules[key].values) {
      assert.ok(rules[key].labels[value], `${key}: لا توجد تسمية للحالة "${value}"`);
      assert.ok(rules[key].colors[value], `${key}: لا يوجد لون للحالة "${value}"`);
    }
  }
});

// ---------------------------------------------------------------------------
// الأنشطة المجتمعية
// ---------------------------------------------------------------------------

test('الأنشطة المجتمعية: قائمة المناصب + قاعدة «مناصب إدارية» + ملف دايمًا ظاهر', () => {
  const rules = getFormRules();
  assert.ok(
    rules.communityActivityTitles.includes(rules.administrativePositionParent),
    'يجب أن تحتوي قائمة الأنشطة على النشاط الأب "مناصب إدارية"'
  );
  assert.ok(rules.administrativePositions.length > 0, 'قائمة المناصب الإدارية فارغة');

  const community = rules.forms.superiority.fields.scientificActivity.fields.communityActivities;
  const position = community.fields.administrativePosition;
  assert.ok(position, 'حقل المنصب الإداري غير موجود');
  assert.equal(position.requiredWhen.value, rules.administrativePositionParent);
  assert.equal(community.fields.pdf.alwaysVisible, true);
});

// ---------------------------------------------------------------------------
// حقول قطاع العلوم الإنسانية (Human V2) — لا تتسرّب إلى التفوق العام أو النشر العلمي
// ---------------------------------------------------------------------------

const HUMAN_ONLY_RESEARCH_FIELDS = [
  'internationalResearchEvaluation.*.isSpecialized',
  'internationalResearchEvaluation.*.councilRatingBand',
  'internationalResearchEvaluation.*.quartile',
  'internationalResearchEvaluation.*.researcherRole',
];

test('superiority و scientificPublishing لا تحتويان حقول Human V2 الأربعة', () => {
  const forms = getFormRules().forms;

  for (const key of ['superiority', 'scientificPublishing']) {
    for (const field of HUMAN_ONLY_RESEARCH_FIELDS) {
      assert.equal(
        forms[key].fields[field],
        undefined,
        `${key} يجب ألا تعرّف الحقل ${field}`
      );
    }
  }
});

test('superiorityHuman تحتوي حقول Human V2 الأربعة وكلها requiredOnSubmit', () => {
  const fields = getFormRules().forms.superiorityHuman.fields;

  for (const field of HUMAN_ONLY_RESEARCH_FIELDS) {
    assert.ok(fields[field], `superiorityHuman يجب أن تعرّف الحقل ${field}`);
    assert.equal(
      fields[field].requiredOnSubmit,
      true,
      `${field} يجب أن يكون requiredOnSubmit`
    );
  }
});

test('تقديرية العلوم الإنسانية: حقل ترجمة الكتب موجود بإثباته', () => {
  const forms = getFormRules().forms;
  assert.ok(forms.appreciationHuman, 'يجب أن توجد استمارة التقديرية الإنسانية');

  const academic = forms.appreciationHuman.fields.scientificActivity.fields.academicActivities;
  const bookTranslations = academic.fields.bookTranslations;
  assert.ok(bookTranslations, 'حقل تحقيق وترجمة الكتب غير موجود');
  assert.equal(bookTranslations.maxItems, 100);
  assert.deepEqual(Object.keys(bookTranslations.fields), ['title', 'pdf', 'image']);
  assert.equal(bookTranslations.fields.title.type, 'text');
  assert.equal(bookTranslations.fields.pdf.type, 'file');
  assert.equal(bookTranslations.fields.image.type, 'file');
});

test('تلميح حقل داخل مصفوفة يستخدم المسار بدون رقم العنصر', () => {
  const hint = hintForField('scientificActivity.academicActivities.bookTranslations.0.title');
  assert.equal(hint, 'يُرجى إدخال عنوان الكتاب المترجم.');
});

test('superiorityHuman نسخة من superiority مع فروق حقول Human V2 فقط', () => {
  const forms = getFormRules().forms;
  const base = forms.superiority;
  const human = forms.superiorityHuman;

  assert.equal(human.key, 'superiorityHuman');
  assert.equal(human.title, base.title);
  assert.equal(human.maxEntries, base.maxEntries);

  const humanOnly = new Set(HUMAN_ONLY_RESEARCH_FIELDS);
  const baseKeys = Object.keys(base.fields).sort();
  const humanKeys = Object.keys(human.fields)
    .filter((key) => !humanOnly.has(key))
    .sort();

  assert.deepEqual(humanKeys, baseKeys, 'مفاتيح الحقول يجب أن تتطابق');
  for (const key of baseKeys) {
    assert.deepEqual(
      human.fields[key],
      base.fields[key],
      `الحقل ${key} يجب أن يطابق نسخته في superiority`
    );
  }
});