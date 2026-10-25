// Tests for Appreciation / General intake: application model + validators
// (models/appreciation/general/application.js, validators/appreciation/*)
//
// Run: node --test tests/
//
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const Application = require('../models/appreciation/general/application');
const {
  createAppreciationApplicationSchema,
} = require('../validators/appreciation/generalApplicationValidators');
const {
  createAppreciationEvaluationSchema,
} = require('../validators/appreciation/generalEvaluationValidators');

const AWARD_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';

// ---------------------------------------------------------------------------
// Model (mongoose validateSync — من غير DB)
// ---------------------------------------------------------------------------
describe('AppreciationApplicationGeneralSector model', () => {
  test('valid application with appreciation community title and proof-bearing position passes validateSync', () => {
    const doc = new Application({
      status: 'pending',
      scientificActivity: {
        communityActivities: [{ title: ['مشاركة في أعمال إنشائية'], pdf: 'c.pdf' }],
        administrativePositions: [{ title: ['رئيس جامعة'], pdf: 'pos.pdf' }],
      },
    });
    const err = doc.validateSync();
    assert.equal(err, undefined);
  });

  test('unknown community activity title fails mongoose enum validation', () => {
    const doc = new Application({
      scientificActivity: {
        communityActivities: [{ title: ['نوع غير موجود على الاستمارة'], pdf: 'c.pdf' }],
      },
    });
    const err = doc.validateSync();
    assert.ok(err);
    assert.ok(!!err.errors['scientificActivity.communityActivities.0.title.0']);
  });

  test('unknown administrative position title fails mongoose enum validation', () => {
    const doc = new Application({
      scientificActivity: {
        administrativePositions: [{ title: ['منصب غير موجود'], pdf: 'pos.pdf' }],
      },
    });
    const err = doc.validateSync();
    assert.ok(err);
    assert.ok(!!err.errors['scientificActivity.administrativePositions.0.title.0']);
  });

  test('isPromotionCommittee is part of reviewActivities and round-trips', () => {
    const doc = new Application({
      scientificActivity: {
        reviewActivities: { isPromotionCommittee: { active: true, count: 2, pdf: 'p.pdf' } },
      },
    });
    assert.equal(doc.validateSync(), undefined);
    const rt = doc.toObject().scientificActivity.reviewActivities.isPromotionCommittee;
    assert.equal(rt.active, true);
    assert.equal(rt.count, 2);
    assert.equal(rt.pdf, 'p.pdf');
  });

  test('internationalResearchEvaluation path is removed from the schema', () => {
    assert.equal(Application.schema.path('internationalResearchEvaluation'), undefined);
  });

  test('workflow structure present: statusHistory, judgeProgress, replacedJudges with shared status enum', () => {
    const doc = new Application({
      status: 'pending',
      statusHistory: [{ from: 'draft', to: 'pending' }],
      judgeProgress: [{ judgeId: 'bbbbbbbbbbbbbbbbbbbbbbbb', status: 'started', startedAt: new Date() }],
      replacedJudges: [{ judge: 'cccccccccccccccccccccccc', reason: 'اختبار' }],
    });
    assert.equal(doc.validateSync(), undefined);
  });

  test('status outside the shared enum fails validation', () => {
    const doc = new Application({ status: 'not-a-status' });
    const err = doc.validateSync();
    assert.ok(err);
    assert.ok(!!err.errors['status']);
  });
});

// ---------------------------------------------------------------------------
// Application validators (zod safeParse)
// ---------------------------------------------------------------------------
describe('createAppreciationApplicationSchema', () => {
  const baseBody = {
    awardId: AWARD_ID,
    scientificActivity: {
      communityActivities: [{ title: ['القوافل'], pdf: 'c.pdf' }],
      administrativePositions: [{ title: ['عميد كلية'], pdf: 'pos.pdf' }],
      reviewActivities: { isPromotionCommittee: { active: true, count: 1 } },
    },
  };

  test('valid pending payload with proofs on activities and positions passes', () => {
    const result = createAppreciationApplicationSchema.safeParse({ ...baseBody, status: 'pending' });
    assert.equal(result.success, true);
  });

  test('valid draft payload without proofs passes (proofs only required at submission)', () => {
    const body = {
      awardId: AWARD_ID,
      scientificActivity: {
        communityActivities: [{ title: ['القوافل'] }],
        administrativePositions: [{ title: ['عميد كلية'] }],
      },
    };
    const result = createAppreciationApplicationSchema.safeParse(body);
    assert.equal(result.success, true);
  });

  test('pending payload with community activity missing pdf fails (missing proof)', () => {
    const body = {
      awardId: AWARD_ID,
      status: 'pending',
      scientificActivity: {
        communityActivities: [{ title: ['القوافل'] }, { title: ['المشاريع القومية'], pdf: 'c.pdf' }],
      },
    };
    const result = createAppreciationApplicationSchema.safeParse(body);
    assert.equal(result.success, false);
    assert.ok(result.error.issues.some((i) => i.path.join('.').includes('communityActivities.0.pdf')));
  });

  test('positions without proof fail at submission (pending, no pdf)', () => {
    const body = {
      awardId: AWARD_ID,
      status: 'pending',
      scientificActivity: {
        administrativePositions: [{ title: ['رئيس جامعة'] }],
      },
    };
    const result = createAppreciationApplicationSchema.safeParse(body);
    assert.equal(result.success, false);
    assert.ok(result.error.issues.some((i) => i.path.join('.').includes('administrativePositions.0.pdf')));
  });

  test('unknown community activity title fails (not in appreciation list)', () => {
    const body = {
      awardId: AWARD_ID,
      scientificActivity: {
        communityActivities: [{ title: ['نشاط مش موجود'], pdf: 'c.pdf' }],
      },
    };
    const result = createAppreciationApplicationSchema.safeParse(body);
    assert.equal(result.success, false);
    assert.ok(result.error.issues.some((i) => i.path.join('.').includes('communityActivities.0.title')));
  });

  test('unknown administrative position title fails (not in positions list)', () => {
    const body = {
      awardId: AWARD_ID,
      scientificActivity: {
        administrativePositions: [{ title: ['منصب مش موجود'], pdf: 'pos.pdf' }],
      },
    };
    const result = createAppreciationApplicationSchema.safeParse(body);
    assert.equal(result.success, false);
    assert.ok(result.error.issues.some((i) => i.path.join('.').includes('administrativePositions.0.title')));
  });

  test('construction-work title "مشاركة في أعمال إنشائية" is accepted (appreciation-only title)', () => {
    const body = {
      awardId: AWARD_ID,
      scientificActivity: {
        communityActivities: [{ title: ['مشاركة في أعمال إنشائية'], pdf: 'c.pdf' }],
      },
    };
    const result = createAppreciationApplicationSchema.safeParse(body);
    assert.equal(result.success, true);
  });

  test('isPromotionCommittee is accepted inside reviewActivities', () => {
    const result = createAppreciationApplicationSchema.safeParse(baseBody);
    assert.equal(result.success, true);
    assert.deepEqual(
      result.data.scientificActivity.reviewActivities.isPromotionCommittee,
      { active: true, count: 1 },
    );
  });

  test('internationalResearchEvaluation is stripped (no research section on the appreciation form)', () => {
    const result = createAppreciationApplicationSchema.safeParse({
      ...baseBody,
      internationalResearchEvaluation: [{ journalTitle: 'X' }],
    });
    assert.equal(result.success, true);
    assert.equal('internationalResearchEvaluation' in result.data, false);
  });
});

// ---------------------------------------------------------------------------
// Evaluation validators (zod safeParse)
// ---------------------------------------------------------------------------
describe('createAppreciationEvaluationSchema', () => {
  const validEvaluation = {
    scipScore: { hindexScore: 20, citationsScore: 12 },
    scientificActivity: {
      awardsGrantsPatents: 4,
      scientificBodyMembership: 3,
      conferenceParticipation: 2,
      thesisSupervision: 1,
      publishedWorks: 5,
      reviewActivities: 2.5,
      fundedResearch: 8,
    },
    communityActivity: { communityActivitySub: 10, administrativePositions: 4 },
  };

  test('valid evaluation payload within all appreciation limits passes', () => {
    const result = createAppreciationEvaluationSchema.safeParse({ evaluation: validEvaluation });
    assert.equal(result.success, true);
  });

  test('hindexScore above 25 fails (A cap)', () => {
    const result = createAppreciationEvaluationSchema.safeParse({
      evaluation: { scipScore: { hindexScore: 26 } },
    });
    assert.equal(result.success, false);
  });

  test('citationsScore above 15 fails (A cap)', () => {
    const result = createAppreciationEvaluationSchema.safeParse({
      evaluation: { scipScore: { citationsScore: 16 } },
    });
    assert.equal(result.success, false);
  });

  test('fundedResearch above 10 fails (B7 cap)', () => {
    const result = createAppreciationEvaluationSchema.safeParse({
      evaluation: { scientificActivity: { fundedResearch: 11 } },
    });
    assert.equal(result.success, false);
  });

  test('any B item above 5 fails (items 1-6 cap)', () => {
    const result = createAppreciationEvaluationSchema.safeParse({
      evaluation: { scientificActivity: { publishedWorks: 5.5 } },
    });
    assert.equal(result.success, false);
  });

  test('communityActivitySub above 15 fails (C cap)', () => {
    const result = createAppreciationEvaluationSchema.safeParse({
      evaluation: { communityActivity: { communityActivitySub: 16 } },
    });
    assert.equal(result.success, false);
  });

  test('administrativePositions score above 5 fails (C cap)', () => {
    const result = createAppreciationEvaluationSchema.safeParse({
      evaluation: { communityActivity: { administrativePositions: 6 } },
    });
    assert.equal(result.success, false);
  });

  test('internationalResearchEvaluationScore is stripped (no research section)', () => {
    const result = createAppreciationEvaluationSchema.safeParse({
      evaluation: { ...validEvaluation, internationalResearchEvaluationScore: { total: 30 } },
    });
    assert.equal(result.success, true);
    assert.equal('internationalResearchEvaluationScore' in result.data.evaluation, false);
  });
});

// ---------------------------------------------------------------------------
// إزالة "مناصب إدارية" و administrativePosition من التقديرية
// ---------------------------------------------------------------------------
describe('Appreciation removes "مناصب إدارية" and administrativePosition', () => {
  test('APPRECIATION_COMMUNITY_ACTIVITY_TITLES does not contain "مناصب إدارية"', () => {
    const { APPRECIATION_COMMUNITY_ACTIVITY_TITLES } = require('../utils/appreciation/general/communityActivities');
    assert.ok(!APPRECIATION_COMMUNITY_ACTIVITY_TITLES.includes('مناصب إدارية'));
  });

  test('community entry schema does not contain administrativePosition', () => {
    const schema = require('../models/appreciation/general/communityActivityEntry');
    assert.equal(schema.path('administrativePosition'), undefined);
  });

  test('validator strips administrativePosition from community activity entry', () => {
    const result = createAppreciationApplicationSchema.safeParse({
      awardId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
      scientificActivity: {
        communityActivities: [{ title: ['القوافل'], pdf: 'c.pdf', administrativePosition: 'رئيس جامعة' }],
      },
    });
    assert.equal(result.success, true);
    assert.equal(result.data.scientificActivity.communityActivities[0].administrativePosition, undefined);
  });
});
