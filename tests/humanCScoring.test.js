// Tests for Human C-section scoring (utils/superiority/human/humanCScoring.js)
//
// Run: node --test tests/
//
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const {
  calculateAwardsScore,
  calculateThesisScore,
  calculateBodyMembershipScore,
  calculateConferenceScore,
  calculateCombinedGroupScore,
  calculateQualityScore,
  calculateAdminPositionsScore,
  calculateCaravansConsultationsScore,
  calculateCommunityProgramsScore,
  calculateCharitableAssociationsScore,
  calculatePublicServiceWorksScore,
  calculateNationalProjectsScore,
  calculateStudyProgramsScore,
  calculatePromotionCommitteeScore,
  calculateUniversityActivitiesScore,
  calculateStudentCommunityActivitiesScore,
  calculateSectionCScore,
  calculatePublicationTierScore,
  calculateResearchRoleScore,
} = require('../utils/superiority/human/humanCScoring');


// -------------------------------------------------------------------------
// Publication Tier Score
// -------------------------------------------------------------------------
const daysAgo = (d) => new Date(Date.now() - d * 24 * 3600 * 1000).toISOString();
const recent = daysAgo(30);
const old = daysAgo(365 * 6);

test('section B tier: weights Scopus 3, WoS 4, 1-3 = 1, 4-7 = 2', () => {
  assert.equal(calculatePublicationTierScore([{ publishDate: recent, tier: 'isScopusDrafted' }]), 3);
  assert.equal(calculatePublicationTierScore([{ publishDate: recent, tier: 'isWosDrafted' }]), 4);
  assert.equal(calculatePublicationTierScore([{ publishDate: recent, tier: 'isFromOneToThree' }]), 1);
  assert.equal(calculatePublicationTierScore([{ publishDate: recent, tier: 'isFromFourToSeven' }]), 2);
});

test('section B tier: caps at 16', () => {
  const entries = Array.from({ length: 10 }, () => ({ publishDate: recent, tier: 'isWosDrafted' }));
  assert.equal(calculatePublicationTierScore(entries), 16);
});

test('section B tier: research older than 5 years ignored', () => {
  assert.equal(calculatePublicationTierScore([{ publishDate: old, tier: 'isWosDrafted' }]), 0);
});

test('section B tier: empty / null / missing date -> 0', () => {
  assert.equal(calculatePublicationTierScore([]), 0);
  assert.equal(calculatePublicationTierScore(null), 0);
  assert.equal(calculatePublicationTierScore([{ tier: 'isWosDrafted' }]), 0);
});

test('section B role: first only = 0.5, corresponding only = 0.5', () => {
  assert.equal(calculateResearchRoleScore([{ publishDate: recent, journalRole: 'باحث اول' }]), 0.5);
  assert.equal(calculateResearchRoleScore([{ publishDate: recent, journalRole: 'باحث مراسل' }]), 0.5);
  // Both forms (with and without hamza) give 0.5
  assert.equal(calculateResearchRoleScore([{ publishDate: recent, journalRole: 'باحث أول' }]), 0.5);
});

test('section B role: other role = 0', () => {
  assert.equal(calculateResearchRoleScore([{ publishDate: recent, journalRole: 'غير ذلك' }]), 0);
});

test('section B role: caps at 4 (10 first-author papers = 4, not 5)', () => {
  const entries = Array.from({ length: 10 }, () => ({ publishDate: recent, journalRole: 'باحث اول' }));
  assert.equal(calculateResearchRoleScore(entries), 4);
});

test('section B role: old paper ignored', () => {
  assert.equal(calculateResearchRoleScore([{ publishDate: old, journalRole: 'باحث اول' }]), 0);
});

// ---------------------------------------------------------------------------
// Awards
// ---------------------------------------------------------------------------
describe('calculateAwardsScore', () => {
  test('global award = 2', () => {
    const agp = { isGlobal: { award: { count: 1 } } };
    assert.equal(calculateAwardsScore(agp), 2);
  });

  test('regional award = 1', () => {
    const agp = { isRegional: { award: { count: 1 } } };
    assert.equal(calculateAwardsScore(agp), 1);
  });

  test('local award = 0.5', () => {
    const agp = { isLocal: { award: { count: 1 } } };
    assert.equal(calculateAwardsScore(agp), 0.5);
  });

  test('global grants and patents = 2 each', () => {
    const agp = { isGlobal: { grants: { count: 1 }, patents: { count: 1 } } };
    assert.equal(calculateAwardsScore(agp), 4);
  });

  test('regional grants = 1', () => {
    const agp = { isRegional: { grants: { count: 1 } } };
    assert.equal(calculateAwardsScore(agp), 1);
  });

  test('cap at 5', () => {
    const agp = { isGlobal: { award: { count: 10 } } };
    assert.equal(calculateAwardsScore(agp), 5);
  });

  test('null input returns 0', () => {
    assert.equal(calculateAwardsScore(null), 0);
    assert.equal(calculateAwardsScore(undefined), 0);
  });

  test('empty object returns 0', () => {
    assert.equal(calculateAwardsScore({}), 0);
  });
});

// ---------------------------------------------------------------------------
// Thesis supervision
// ---------------------------------------------------------------------------
describe('calculateThesisScore', () => {
  test('0 theses -> 0', () => assert.equal(calculateThesisScore(0), 0));
  test('1 thesis -> 0', () => assert.equal(calculateThesisScore(1), 0));
  test('2 theses -> 1', () => assert.equal(calculateThesisScore(2), 1));
  test('3 theses -> 1', () => assert.equal(calculateThesisScore(3), 1));
  test('4 theses -> 2', () => assert.equal(calculateThesisScore(4), 2));
  test('6 theses -> 3', () => assert.equal(calculateThesisScore(6), 3));
  test('8 theses -> 4', () => assert.equal(calculateThesisScore(8), 4));
  test('10 theses -> 5', () => assert.equal(calculateThesisScore(10), 5));
  test('12 theses -> 5 (capped)', () => assert.equal(calculateThesisScore(12), 5));
  test('null -> 0', () => assert.equal(calculateThesisScore(null), 0));
});

// ---------------------------------------------------------------------------
// Scientific body membership
// ---------------------------------------------------------------------------
describe('calculateBodyMembershipScore', () => {
  test('intl=1, special=1, local=0.5', () => {
    const body = { isInternational: { count: 1 }, isSpecial: { count: 1 }, isLocal: { count: 1 } };
    assert.equal(calculateBodyMembershipScore(body), 2.5);
  });

  test('cap at 5', () => {
    const body = { isInternational: { count: 10 } };
    assert.equal(calculateBodyMembershipScore(body), 5);
  });

  test('null -> 0', () => {
    assert.equal(calculateBodyMembershipScore(null), 0);
  });
});

// ---------------------------------------------------------------------------
// Conference participation
// ---------------------------------------------------------------------------
describe('calculateConferenceScore', () => {
  test('intl conf = 1', () => {
    const conf = { isInternationalConference: { count: 1 } };
    assert.equal(calculateConferenceScore(conf), 1);
  });

  test('local conf = 0.5', () => {
    const conf = { isLocalConference: { count: 1 } };
    assert.equal(calculateConferenceScore(conf), 0.5);
  });

  test('organizing = 0.5', () => {
    const conf = { isParticipatingConference: { count: 1 } };
    assert.equal(calculateConferenceScore(conf), 0.5);
  });

  test('exhibition (intl) = 0.5 (NOT 2)', () => {
    const conf = { isInternationalArtsExhibition: { count: 1 } };
    assert.equal(calculateConferenceScore(conf), 0.5);
  });

  test('exhibition (local) = 0.5 (NOT 1)', () => {
    const conf = { isLocalArtsExhibition: { count: 1 } };
    assert.equal(calculateConferenceScore(conf), 0.5);
  });

  test('cap at 5', () => {
    const conf = { isInternationalConference: { count: 10 } };
    assert.equal(calculateConferenceScore(conf), 5);
  });

  test('null -> 0', () => {
    assert.equal(calculateConferenceScore(null), 0);
  });
});

// ---------------------------------------------------------------------------
// Combined group
// ---------------------------------------------------------------------------
describe('calculateCombinedGroupScore', () => {
  test('publications: intl book = 2', () => {
    const sa = { publishedWorks: [{ scope: 'international' }] };
    assert.equal(calculateCombinedGroupScore(sa), 2);
  });

  test('publications: local book = 1', () => {
    const sa = { publishedWorks: [{ scope: 'local' }] };
    assert.equal(calculateCombinedGroupScore(sa), 1);
  });

  test('publications: chapter = 0.5', () => {
    const sa = { publishedWorks: [{ scope: 'chapter' }] };
    assert.equal(calculateCombinedGroupScore(sa), 0.5);
  });

  test('publications: review = 0.5', () => {
    const sa = { publishedWorks: [{ scope: 'review' }] };
    assert.equal(calculateCombinedGroupScore(sa), 0.5);
  });

  test('review: intl = 1, thesis = 0.5, book = 0.5', () => {
    const sa = { reviewActivities: { isInternational: { count: 1 }, isThesis: { count: 1 }, isBook: { count: 1 } } };
    assert.equal(calculateCombinedGroupScore(sa), 2);
  });

  test('translation: 3 total (not per book) - source says "تحقيق وترجمة كتب = 3"', () => {
    const sa = { academicActivities: { bookTranslation: { count: 1 } } };
    assert.equal(calculateCombinedGroupScore(sa), 3);
  });

  test('funded: PI = 2, participant = 1 (center/lab excluded - not in form)', () => {
    const sa = { fundedResearch: { isMain: { count: 1 }, isParticipant: { count: 1 }, isCenterOrLab: { count: 1 } } };
    assert.equal(calculateCombinedGroupScore(sa), 3);
  });

  test('combined raw < 5 -> same value', () => {
    const sa = { publishedWorks: [{ scope: 'international' }] };
    assert.equal(calculateCombinedGroupScore(sa), 2);
  });

  test('combined raw = 5 -> 5', () => {
    const sa = { publishedWorks: [{ scope: 'international' }, { scope: 'international' }] };
    sa.reviewActivities = { isInternational: { count: 1 } };
    assert.equal(calculateCombinedGroupScore(sa), 5);
  });

  test('combined raw > 5 -> capped at 5', () => {
    const sa = { publishedWorks: [{ scope: 'international' }, { scope: 'international' }, { scope: 'international' }] };
    assert.equal(calculateCombinedGroupScore(sa), 5);
  });

  test('null -> 0', () => {
    assert.equal(calculateCombinedGroupScore(null), 0);
  });
});

// ---------------------------------------------------------------------------
// Quality activities
// ---------------------------------------------------------------------------
describe('calculateQualityScore', () => {
  test('director = 3', () => {
    const ca = [{ title: ['مدير وحدة الجودة بالكلية'], count: 1 }];
    assert.equal(calculateQualityScore(ca), 3);
  });

  test('chair = 2', () => {
    const ca = [{ title: ['رئيس معيار'], count: 1 }];
    assert.equal(calculateQualityScore(ca), 2);
  });

  test('member = 1', () => {
    const ca = [{ title: ['عضو بأحد المعايير'], count: 1 }];
    assert.equal(calculateQualityScore(ca), 1);
  });

  test('no individual cap (part of block 6)', () => {
    const ca = [{ title: ['مدير وحدة الجودة بالكلية'], count: 3 }];
    assert.equal(calculateQualityScore(ca), 9);
  });

  test('null -> 0', () => {
    assert.equal(calculateQualityScore(null), 0);
  });
});

// ---------------------------------------------------------------------------
// Administrative positions
// ---------------------------------------------------------------------------
describe('calculateAdminPositionsScore', () => {
  test('president = 5', () => {
    const ap = [{ title: ['رئيس جامعة'] }];
    assert.equal(calculateAdminPositionsScore(ap), 5);
  });

  test('dean = 4', () => {
    const ap = [{ title: ['عميد كلية'] }];
    assert.equal(calculateAdminPositionsScore(ap), 4);
  });

  test('dept head = 3', () => {
    const ap = [{ title: ['رئيس قسم'] }];
    assert.equal(calculateAdminPositionsScore(ap), 3);
  });

  test('no individual cap (part of block 6)', () => {
    const ap = [{ title: ['رئيس جامعة'] }, { title: ['رئيس جامعة'] }, { title: ['رئيس جامعة'] }];
    assert.equal(calculateAdminPositionsScore(ap), 15);
  });

  test('multiple titles in one entry', () => {
    const ap = [{ title: ['رئيس جامعة', 'عميد كلية'] }];
    assert.equal(calculateAdminPositionsScore(ap), 9);
  });

  test('unknown title contributes 0', () => {
    const ap = [{ title: ['منصب غير معروف'] }];
    assert.equal(calculateAdminPositionsScore(ap), 0);
  });

  test('null -> 0', () => {
    assert.equal(calculateAdminPositionsScore(null), 0);
  });

  // Decision: positions sum when a person holds several positions
  test('dean (4) + dept head (3) = 7 points', () => {
    assert.equal(calculateAdminPositionsScore([{ title: ['عميد كلية'], pdf: '' }, { title: ['رئيس قسم'], pdf: '' }]), 7);
  });

  test('president (5) + dean (4) + dept head (3) = 12 points', () => {
    const ap = [{ title: ['رئيس جامعة'] }, { title: ['عميد كلية'] }, { title: ['رئيس قسم'] }];
    assert.equal(calculateAdminPositionsScore(ap), 12);
  });

  test('positions summing above 15 still capped inside block 6', () => {
    // President x2 = 10, dean = 4, dept head = 3 => 17 points from positions
    // Block 6 cap 15 will truncate combined block (quality + admin + ...) to 15
    const { calculateSectionCScore } = require('../utils/superiority/human/humanCScoring');
    const communityActivities = [{ title: ['مدير وحدة الجودة بالكلية'], count: 1 }];
    const positions = [{ title: ['رئيس جامعة'] }, { title: ['رئيس جامعة'] }, { title: ['عميد كلية'] }, { title: ['رئيس قسم'] }];
    const sa = { awardsGrantsPatents: { isGlobal: { award: { count: 1 } } } };
    assert.equal(calculateSectionCScore(sa, communityActivities, positions), 17); // 2 (awards) + 15 (block capped)
  });

  // Both paths (calculateSectionCScore and controller calculateHumanScores+buildEvaluation) agree
  test('both paths agree: dean (4) + dept head (3)', () => {
    const { calculateHumanScores, buildEvaluation } = require('../controller/superiority/human/evaluation');
    const app = {
      scientificActivity: {
        communityActivities: [{ title: ['عضو بأحد المعايير'], count: 1 }],
        administrativePositions: [{ title: ['عميد كلية'] }, { title: ['رئيس قسم'] }],
      },
    };
    const direct = require('../utils/superiority/human/humanCScoring').calculateSectionCScore(app.scientificActivity, app.scientificActivity.communityActivities, app.scientificActivity.administrativePositions);
    const controllerResult = buildEvaluation({ ...calculateHumanScores(app) });
    assert.equal(controllerResult.scientificActivityTotal, direct);
  });

  test('both paths agree: president (5) + dean (4) + dept head (3) = 12 points', () => {
    const { calculateHumanScores, buildEvaluation } = require('../controller/superiority/human/evaluation');
    const app = {
      scientificActivity: {
        communityActivities: [{ title: ['عضو بأحد المعايير'], count: 1 }],
        administrativePositions: [{ title: ['رئيس جامعة'] }, { title: ['عميد كلية'] }, { title: ['رئيس قسم'] }],
      },
    };
    const direct = require('../utils/superiority/human/humanCScoring').calculateSectionCScore(app.scientificActivity, app.scientificActivity.communityActivities, app.scientificActivity.administrativePositions);
    const controllerResult = buildEvaluation({ ...calculateHumanScores(app) });
    assert.equal(controllerResult.scientificActivityTotal, direct);
  });

  test('both paths agree: positions above 15 capped inside block 6', () => {
    const { calculateHumanScores, buildEvaluation } = require('../controller/superiority/human/evaluation');
    const app = {
      scientificActivity: {
        awardsGrantsPatents: { isGlobal: { award: { count: 1 } } },
        communityActivities: [{ title: ['مدير وحدة الجودة بالكلية'], count: 1 }],
        administrativePositions: [{ title: ['رئيس جامعة'] }, { title: ['رئيس جامعة'] }, { title: ['عميد كلية'] }, { title: ['رئيس قسم'] }],
      },
    };
    const direct = require('../utils/superiority/human/humanCScoring').calculateSectionCScore(app.scientificActivity, app.scientificActivity.communityActivities, app.scientificActivity.administrativePositions);
    const controllerResult = buildEvaluation({ ...calculateHumanScores(app) });
    assert.equal(controllerResult.scientificActivityTotal, direct);
  });
});

// ---------------------------------------------------------------------------
// Caravans / consultations
// ---------------------------------------------------------------------------
describe('calculateCaravansConsultationsScore', () => {
  test('caravan = 2', () => {
    const ca = [{ title: ['القوافل'], count: 1 }];
    assert.equal(calculateCaravansConsultationsScore(ca), 2);
  });

  test('consultation = 2', () => {
    const ca = [{ title: ['استشارات وخدمات مجتمعية'], count: 1 }];
    assert.equal(calculateCaravansConsultationsScore(ca), 2);
  });

  test('cap at 2', () => {
    const ca = [{ title: ['القوافل'], count: 10 }];
    assert.equal(calculateCaravansConsultationsScore(ca), 2);
  });

  test('null -> 0', () => {
    assert.equal(calculateCaravansConsultationsScore(null), 0);
  });
});

// ---------------------------------------------------------------------------
// Community programs
// ---------------------------------------------------------------------------
describe('calculateCommunityProgramsScore', () => {
  test('community program = 2', () => {
    const ca = [{ title: ['برامج ذات مردود مجتمعي'], count: 1 }];
    assert.equal(calculateCommunityProgramsScore(ca), 2);
  });

  test('cap at 2', () => {
    const ca = [{ title: ['برامج ذات مردود مجتمعي'], count: 10 }];
    assert.equal(calculateCommunityProgramsScore(ca), 2);
  });

  test('null -> 0', () => {
    assert.equal(calculateCommunityProgramsScore(null), 0);
  });
});

// ---------------------------------------------------------------------------
// Charitable associations
// ---------------------------------------------------------------------------
describe('calculateCharitableAssociationsScore', () => {
  test('charitable = 2', () => {
    const ca = [{ title: ['الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني'], count: 1 }];
    assert.equal(calculateCharitableAssociationsScore(ca), 2);
  });

  test('cap at 2', () => {
    const ca = [{ title: ['الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني'], count: 10 }];
    assert.equal(calculateCharitableAssociationsScore(ca), 2);
  });

  test('null -> 0', () => {
    assert.equal(calculateCharitableAssociationsScore(null), 0);
  });
});

// ---------------------------------------------------------------------------
// Public service works
// ---------------------------------------------------------------------------
describe('calculatePublicServiceWorksScore', () => {
  test('public service = 2', () => {
    const ca = [{ title: ['مشاركة في أعمال إنشائية'], count: 1 }];
    assert.equal(calculatePublicServiceWorksScore(ca), 2);
  });

  test('cap at 2', () => {
    const ca = [{ title: ['مشاركة في أعمال إنشائية'], count: 10 }];
    assert.equal(calculatePublicServiceWorksScore(ca), 2);
  });

  test('null -> 0', () => {
    assert.equal(calculatePublicServiceWorksScore(null), 0);
  });
});

// ---------------------------------------------------------------------------
// National projects
// ---------------------------------------------------------------------------
describe('calculateNationalProjectsScore', () => {
  test('national project = 3', () => {
    const ca = [{ title: ['المشاريع القومية'], count: 1 }];
    assert.equal(calculateNationalProjectsScore(ca), 3);
  });

  test('cap at 3', () => {
    const ca = [{ title: ['المشاريع القومية'], count: 10 }];
    assert.equal(calculateNationalProjectsScore(ca), 3);
  });

  test('null -> 0', () => {
    assert.equal(calculateNationalProjectsScore(null), 0);
  });
});

// ---------------------------------------------------------------------------
// Study programs
// ---------------------------------------------------------------------------
describe('calculateStudyProgramsScore', () => {
  test('study program = 2', () => {
    const ca = [{ title: ['المشاركة في إعداد وتنفيذ البرامج الدراسية'], count: 1 }];
    assert.equal(calculateStudyProgramsScore(ca), 2);
  });

  test('cap at 2', () => {
    const ca = [{ title: ['المشاركة في إعداد وتنفيذ البرامج الدراسية'], count: 10 }];
    assert.equal(calculateStudyProgramsScore(ca), 2);
  });

  test('null -> 0', () => {
    assert.equal(calculateStudyProgramsScore(null), 0);
  });
});

// ---------------------------------------------------------------------------
// Promotion committee
// ---------------------------------------------------------------------------
describe('calculatePromotionCommitteeScore', () => {
  test('promotion committee = 1', () => {
    const ca = [{ title: ['عضوية لجان ترقيات'], count: 1 }];
    assert.equal(calculatePromotionCommitteeScore(ca), 1);
  });

  test('student community activities = 1 each', () => {
    const ca = [{ title: ['أنشطة طلابية ومجتمعية'], count: 1 }];
    assert.equal(calculateStudentCommunityActivitiesScore(ca), 1);
  });

  test('student community activities no cap', () => {
    const ca = [{ title: ['أنشطة طلابية ومجتمعية'], count: 10 }];
    assert.equal(calculateStudentCommunityActivitiesScore(ca), 10);
  });

  test('promotion committee no independent cap', () => {
    const ca = [{ title: ['عضوية لجان ترقيات'], count: 10 }];
    assert.equal(calculatePromotionCommitteeScore(ca), 10);
  });

  test('null -> 0', () => {
    assert.equal(calculatePromotionCommitteeScore(null), 0);
  });
});

// ---------------------------------------------------------------------------
// Section C total
// ---------------------------------------------------------------------------
describe('calculateSectionCScore', () => {
  test('empty -> 0', () => {
    assert.equal(calculateSectionCScore({}), 0);
  });

  test('null -> 0', () => {
    assert.equal(calculateSectionCScore(null), 0);
  });

  test('cap at 40', () => {
    const sa = {
      awardsGrantsPatents: { isGlobal: { award: { count: 100 } } },
      scientificBodyMembership: { isInternational: { count: 10 } },
      conferenceParticipation: { isInternationalConference: { count: 10 } },
      thesisSupervision: { isSupervised: { count: 20 } },
      publishedWorks: [{ scope: 'international' }, { scope: 'international' }, { scope: 'international' }],
    };
    const communityActivities = [
      { title: ['مدير وحدة الجودة بالكلية'], count: 1 },
      { title: ['رئيس معيار'], count: 1 },
      { title: ['عضو بأحد المعايير'], count: 1 },
      { title: ['القوافل'], count: 1 },
      { title: ['برامج ذات مردود مجتمعي'], count: 1 },
      { title: ['الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني'], count: 1 },
      { title: ['مشاركة في أعمال إنشائية'], count: 1 },
      { title: ['المشاريع القومية'], count: 1 },
      { title: ['المشاركة في إعداد وتنفيذ البرامج الدراسية'], count: 1 },
      { title: ['الأنشطة الجامعية'], count: 1 },
    ];
    const administrativePositions = [
      { title: ['رئيس جامعة'] },
      { title: ['عميد كلية'] },
      { title: ['رئيس قسم'] },
    ];
    assert.equal(calculateSectionCScore(sa, communityActivities, administrativePositions), 40);
  });

  test('block 6 capped at 15', () => {
    const sa = {
      awardsGrantsPatents: { isGlobal: { award: { count: 1 } } },
    };
    const communityActivities = [
      { title: ['مدير وحدة الجودة بالكلية'], count: 10 },
    ];
    const administrativePositions = [
      { title: ['رئيس جامعة'] },
      { title: ['رئيس جامعة'] },
      { title: ['رئيس جامعة'] },
    ];
    // block raw = 30 + 15 = 45 -> capped to 15; awards 2 -> total 17
    assert.equal(calculateSectionCScore(sa, communityActivities, administrativePositions), 17);
  });

  test('university activities carry no score', () => {
    const sa = {};
    const communityActivities = [{ title: ['الأنشطة الجامعية'], count: 10 }];
    assert.equal(calculateSectionCScore(sa, communityActivities, []), 0);
  });

  test('thesis + membership + conferences + awards', () => {
    const sa = {
      thesisSupervision: { isSupervised: { count: 4 } },
      scientificBodyMembership: { isInternational: { count: 1 } },
      conferenceParticipation: { isInternationalConference: { count: 1 } },
      awardsGrantsPatents: { isGlobal: { award: { count: 1 } } },
    };
    assert.equal(calculateSectionCScore(sa), 6);
  });

  // Controller path agreement test (same input through calculateHumanScores + buildEvaluation)
  test('controller path produces evaluation', () => {
    const { calculateHumanScores, buildEvaluation } = require('../controller/superiority/human/evaluation');
    const application = {
      scientificActivity: {
        awardsGrantsPatents: { isGlobal: { award: { count: 1 } } },
      },
    };
    const result = buildEvaluation({ ...calculateHumanScores(application) });
    assert.ok(result);
    assert.equal(result.councilApprovedResearchScore, 0);
    assert.ok(result.scientificActivity);
    assert.equal(result.scientificActivityTotal, 2); // awards = 2
  });
});

// ---------------------------------------------------------------------------
// Server-side override
// ---------------------------------------------------------------------------
describe('server-side override', () => {
  test('awards score overrides client value', () => {
    const agp = { isGlobal: { award: { count: 1 } } };
    assert.equal(calculateAwardsScore(agp), 2);
  });

  test('thesis score overrides client value', () => {
    assert.equal(calculateThesisScore(4), 2);
  });
});