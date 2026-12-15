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

test('سبب استبدال المحكّم: لا يوجد حقل له في قاعدة تعيين المحكّمين', () => {
  const { reason } = getFormRules().forms.judgeAssignment.fields;
  assert.equal(reason, undefined);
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

test('المناصب الإدارية: قائمة مستقلة بلا نشاط أب', () => {
  const rules = getFormRules();
  assert.equal(
    rules.communityActivityTitles.includes(rules.administrativePositionParent),
    false,
    'النشاط الأب "مناصب إدارية" لم يبق في قائمة الأنشطة'
  );
  assert.ok(rules.administrativePositions.length > 0, 'قائمة المناصب الإدارية فارغة');

  const scientificActivity = rules.forms.superiority.fields.scientificActivity.fields;
  assert.equal(
    scientificActivity.communityActivities.fields.administrativePosition,
    undefined,
    'حقل المنصب لازم يختفي من عنصر النشاط'
  );

  const positions = scientificActivity.administrativePositions;
  assert.ok(positions.fields.title, 'حقل عنوان المنصب غير موجود');
  assert.deepEqual(positions.fields.title.allowedValues, rules.administrativePositions);
  assert.ok(positions.fields.file, 'حقل ملف المنصب غير موجود');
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

test('superiority و scientificPublishing لا تحتويان حقول الإنسانية الخاصة', () => {
  const forms = getFormRules().forms;

  for (const field of [
    'internationalResearchEvaluation.*.isSpecialized',
    'internationalResearchEvaluation.*.councilRatingBand',
  ]) {
    assert.equal(
      forms.superiority.fields[field],
      undefined,
      `superiority يجب ألا تعرّف الحقل ${field}`
    );
  }
  for (const field of HUMAN_ONLY_RESEARCH_FIELDS) {
    assert.equal(
      forms.scientificPublishing.fields[field],
      undefined,
      `scientificPublishing يجب ألا تعرّف الحقل ${field}`
    );
  }
  assert.ok(forms.superiority.fields['internationalResearchEvaluation.*.quartile']);
  assert.ok(forms.superiority.fields['internationalResearchEvaluation.*.researcherRole']);
  assert.ok(forms.superiority.fields['internationalResearchEvaluation.*.isWosIndexed']);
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
  assert.deepEqual(Object.keys(bookTranslations.fields), ['title', 'file']);
  assert.equal(bookTranslations.fields.title.type, 'text');
  assert.equal(bookTranslations.fields.file.type, 'file');
});

test('تلميح حقل داخل مصفوفة يستخدم المسار بدون رقم العنصر', () => {
  const hint = hintForField('scientificActivity.academicActivities.bookTranslations.0.title');
  assert.equal(hint, 'يُرجى إدخال عنوان الكتاب المترجم.');
});

test('superiorityHuman: لا نشر دولي، ولها فروقها الخاصة عن superiority', () => {
  const forms = getFormRules().forms;
  const base = forms.superiority;
  const human = forms.superiorityHuman;

  assert.equal(human.key, 'superiorityHuman');
  assert.equal(human.title, base.title);
  // الاستمارة الجديدة للتفوق الإنساني: 5 أبحاث دولية كحد أقصى،
  // و4 أبحاث مجلس أعلى كحد أقصى.
  assert.equal(human.maxEntries, 5);
  assert.equal(human.fields.internationalResearchEvaluation.maxItems, 5);
  assert.equal(human.fields.councilApprovedResearch.maxItems, 4);

  // الاستمارة الجديدة للتفوق العلمي: 5 أبحاث دولية كحد أقصى.
  assert.equal(base.maxEntries, 5);
  assert.equal(base.fields.internationalResearchEvaluation.maxItems, 5);
  assert.equal(human.fields.internationalPublishing, undefined);

  const basePub = base.fields.internationalPublishing.fields;
  assert.equal(basePub.hIndex.type, 'number');
  assert.equal(basePub.hIndex.max, undefined);
  assert.equal(basePub.citations.max, undefined);
  assert.ok(basePub.file);
  assert.equal(JSON.stringify(base.fields).includes('"image"'), false, 'general بلا حقل صورة');

  const humanSA = human.fields.scientificActivity.fields;
  assert.ok(humanSA.academicActivities.fields.bookTranslations);
  assert.ok(humanSA.conferenceParticipation.fields.isOrganizing);
  assert.ok(humanSA.conferenceParticipation.fields.isInternationalArtsExhibition);
  assert.ok(humanSA.fundedResearch.fields.isUni);

  const baseSA = base.fields.scientificActivity.fields;
  assert.ok(baseSA.conferenceParticipation.fields.isOrganizing);
  assert.equal(baseSA.conferenceParticipation.fields.isParticipatingConference, undefined);
  assert.equal(baseSA.fundedResearch.fields.isUni, undefined);
});