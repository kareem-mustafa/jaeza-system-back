// Tests for Human evaluation controller (controller/superiority/human/evaluation.js)
//
// Run: node --test tests/
//
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const { calculateHumanScores, buildEvaluation } = require('../controller/superiority/human/evaluation');

// ---------------------------------------------------------------------------
// calculateHumanScores
// ---------------------------------------------------------------------------
describe('calculateHumanScores', () => {
  test('null input returns empty object', () => {
    assert.deepEqual(calculateHumanScores(null), {});
  });

  test('empty application returns scores with zero fields', () => {
    const scores = calculateHumanScores({});
    assert.ok(scores.scientificActivity);
    assert.equal(scores.scientificActivity.awardsGrantsPatents, 0);
  });

  test('application with scientificActivity returns scores', () => {
    const application = {
      scientificActivity: {
        awardsGrantsPatents: {
          isGlobal: { award: { count: 1 }, grants: { count: 1 } },
          isRegional: { award: { count: 1 } },
          isLocal: { award: { count: 1 } },
        },
        thesisSupervision: { isSupervised: { count: 2 } },
        scientificBodyMembership: { isInternational: { count: 1 }, isSpecial: { count: 1 }, isLocal: { count: 1 } },
        conferenceParticipation: { isInternationalConference: { count: 1 } },
        combinedGroupScore: 3,
        publicationsScore: 1,
        reviewActivitiesScore: 1,
        translationWorksScore: 1,
        fundedResearchScore: 1,
        fundedResearchProjects: 1,
        communityActivities: [
          { title: ['مدير وحدة الجودة بالكلية'], count: 1 },
          { title: ['رئيس معيار'], count: 1 },
          { title: ['عضو بأحد المعايير'], count: 1 },
          { title: ['القوافل'], count: 1 },
          { title: ['برامج ذات مردود مجتمعي'], count: 1 },
          { title: ['الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني'], count: 1 },
          { title: ['مشاركة في أعمال إنشائية'], count: 1 },
          { title: ['المشاريع القومية'], count: 1 },
          { title: ['المشاركة في إعداد وتنفيذ البرامج الدراسية'], count: 1 },
          { title: ['أنشطة طلابية ومجتمعية'], count: 1 },
        ],
        administrativePositions: [
          { title: ['رئيس جامعة'] },
          { title: ['عميد كلية'] },
          { title: ['رئيس قسم'] },
        ],
      },
    };
    const scores = calculateHumanScores(application);
    assert.ok(scores);
    assert.ok(scores.scientificActivity);
    assert.ok(scores.scientificActivity.awardsGrantsPatents);
    assert.ok(scores.scientificActivity.thesisSupervision);
    assert.ok(scores.scientificActivity.scientificBodyMembership);
    assert.ok(scores.scientificActivity.conferenceParticipation);
    assert.ok(scores.scientificActivity.combinedGroupScore !== undefined);
    assert.ok('publicationsScore' in scores.scientificActivity);
    assert.ok('reviewActivitiesScore' in scores.scientificActivity);
    assert.ok('translationWorksScore' in scores.scientificActivity);
    assert.ok('fundedResearchScore' in scores.scientificActivity);
    assert.ok('qualityActivities' in scores.scientificActivity);
    assert.ok('administrativePositions' in scores.scientificActivity);
  });
});

// ---------------------------------------------------------------------------
// buildEvaluation
// ---------------------------------------------------------------------------
describe('buildEvaluation', () => {
  test('null input throws TypeError', () => {
    assert.throws(() => buildEvaluation(null), TypeError);
  });

  test('empty object returns evaluation with zeros and all keys', () => {
    const result = buildEvaluation({});
    assert.equal(result.councilApprovedResearchScore, 0);
    assert.equal(result.finalScore, 0);
    assert.equal(result.scientificActivityTotal, 0);
    assert.ok(result.scientificActivity);
  });
});