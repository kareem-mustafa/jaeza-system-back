// اختبارات قاعدة المحكّمين (3 نشطين + استبدال مسموح) + أوضاع الفحص.
//
// التشغيل: node --test tests/

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  getFormRules,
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
  assert.ok(judgeIds.hint.includes('محكّم واحد'), 'الهينت لازم يذكر "محكّم واحد"');
});

test('قاعدة تعيين المحكّمين: التفوق العام من 1 إلى 3 نشطين + استبدال مسموح', () => {
  const form = getFormRules().forms.judgeAssignment;
  assert.equal(form.activeJudgesCount, 3);
  assert.equal(form.replacementAllowed, true);

  const { judgeIds } = form.fields;
  assert.equal(judgeIds.minItems, 1);
  assert.equal(judgeIds.maxItems, 3);
  assert.ok(judgeIds.messages.range.includes('3'), 'رسالة النطاق لازم تذكر الرقم 3');
});

test('سبب الاستبدال: حقل موجود برسالة وهينت', () => {
  const { reason } = getFormRules().forms.judgeAssignment.fields;
  assert.ok(reason, 'لازم يكون فيه حقل لسبب الاستبدال');
  assert.ok(reason.messages.required, 'لازم يكون فيه رسالة "مطلوب"');
  assert.ok(reason.hint.includes('استبدال'), 'الهينت لازم يذكر الاستبدال');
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
    assert.ok(actual, `وضع الفحص "${mode}" مش موجود`);

    for (const [flag, expected] of Object.entries(flags)) {
      assert.equal(actual[flag], expected, `${mode}.${flag} لازم تكون ${expected}`);
    }
    assert.ok(actual.description, `وضع "${mode}" محتاج وصف`);
  }
});

// ---------------------------------------------------------------------------
// حالات المحكّم
// ---------------------------------------------------------------------------

test('حالات المحكّم: تسميات + ألوان + انتقالات من الباك', () => {
  const rules = getFormRules();

  for (const key of ['judgeProgress', 'judgmentStatus']) {
    const group = rules[key];
    assert.ok(group, `${key} مش موجود`);
    assert.ok(group.values.length > 0, `${key}.values فاضية`);
    assert.ok(group.labels, `${key}.labels ناقصة`);
    assert.ok(group.colors, `${key}.colors ناقصة`);
    assert.ok(group.transitions, `${key}.transitions ناقصة`);
  }
});

// جديد: بيفترض إن labels و colors object مفتاحه قيمة الحالة. لو شكلهم مختلف (مثلًا array) عدّل الفحص.
test('حالات المحكّم: كل حالة ليها تسمية ولون', () => {
  const rules = getFormRules();

  for (const key of ['judgeProgress', 'judgmentStatus']) {
    for (const value of rules[key].values) {
      assert.ok(rules[key].labels[value], `${key}: مفيش تسمية للحالة "${value}"`);
      assert.ok(rules[key].colors[value], `${key}: مفيش لون للحالة "${value}"`);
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
    'قائمة الأنشطة لازم تحتوي على النشاط الأب "مناصب إدارية"'
  );
  assert.ok(rules.administrativePositions.length > 0, 'قائمة المناصب الإدارية فاضية');

  const community = rules.forms.superiority.fields.scientificActivity.fields.communityActivities;
  const position = community.fields.administrativePosition;
  assert.ok(position, 'حقل المنصب الإداري مش موجود');
  assert.equal(position.requiredWhen.value, rules.administrativePositionParent);
  assert.equal(community.fields.pdf.alwaysVisible, true);
});