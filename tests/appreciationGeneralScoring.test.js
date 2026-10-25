// Tests for Appreciation / General scoring (utils/appreciation/general/appreciationSectorGrades.js)
//
// Run: node --test tests/
//
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const {
  calculateGrades,
} = require('../utils/appreciation/general/appreciationSectorGrades');
const { APPRECIATION_COMMUNITY_ACTIVITY_TITLES } = require('../utils/appreciation/general/communityActivities');
const { COMMUNITY_ACTIVITY_TITLES } = require('../utils/communityActivities');

// عنصر itemFlag نشط ومعاه إثبات (العدد اللي مش مبعوت = 1)
const flag = (count = 1, extra = {}) => ({ active: true, count, pdf: 'proof.pdf', ...extra });

const grade = (app) => calculateGrades(app).evaluation;
const scip = (app) => grade(app).scipScore;
const sa = (app) => grade(app).scientificActivity;
const ca = (app) => grade(app).communityActivity;

// ---------------------------------------------------------------------------
// A — النشر العلمي الدولي (Scopus, 40)
// ---------------------------------------------------------------------------
describe('A scipScore (40)', () => {
  test('H-index: 1 point per unit (h=7 -> 7)', () => {
    assert.equal(scip({ internationalPublishing: { hIndex: 7, image: 'scopus.png' } }).hindexScore, 7);
  });

  test('citations: 1 point per 100 full citations (350 -> 3)', () => {
    assert.equal(scip({ internationalPublishing: { citations: 350, image: 'scopus.png' } }).citationsScore, 3);
  });

  test('citations: 99 citations floor to 0 points', () => {
    assert.equal(scip({ internationalPublishing: { citations: 99, image: 'scopus.png' } }).citationsScore, 0);
  });

  test('H-index caps at 25 (h=60 -> 25)', () => {
    assert.equal(scip({ internationalPublishing: { hIndex: 60, image: 'scopus.png' } }).hindexScore, 25);
  });

  test('citations cap at 15 (3000 citations -> 15)', () => {
    assert.equal(scip({ internationalPublishing: { citations: 3000, image: 'scopus.png' } }).citationsScore, 15);
  });

  test('A total caps at 40 (h=60 + citations=3000 -> 25 + 15 = 40)', () => {
    assert.equal(scip({ internationalPublishing: { hIndex: 60, citations: 3000, image: 'scopus.png' } }).total, 40);
  });

  test('no Scopus proof -> hindex and citations score 0', () => {
    const s = scip({ internationalPublishing: { hIndex: 60, citations: 3000 } });
    assert.equal(s.hindexScore, 0);
    assert.equal(s.citationsScore, 0);
    assert.equal(s.total, 0);
  });
});

// ---------------------------------------------------------------------------
// B1 — الجوائز والمنح وبراءات الاختراع (5)
// ---------------------------------------------------------------------------
describe('B1 awards (5)', () => {
  test('global award = 2, global grants = 2, global patents = 2', () => {
    assert.equal(sa({ scientificActivity: { awardsGrantsPatents: { isGlobal: { award: flag() } } } }).awardsGrantsPatents, 2);
    assert.equal(sa({ scientificActivity: { awardsGrantsPatents: { isGlobal: { grants: flag() } } } }).awardsGrantsPatents, 2);
    assert.equal(sa({ scientificActivity: { awardsGrantsPatents: { isGlobal: { patents: flag() } } } }).awardsGrantsPatents, 2);
  });

  test('regional award = 1, regional grants = 1', () => {
    assert.equal(sa({ scientificActivity: { awardsGrantsPatents: { isRegional: { award: flag() } } } }).awardsGrantsPatents, 1);
    assert.equal(sa({ scientificActivity: { awardsGrantsPatents: { isRegional: { grants: flag() } } } }).awardsGrantsPatents, 1);
  });

  test('local award = 0.5', () => {
    assert.equal(sa({ scientificActivity: { awardsGrantsPatents: { isLocal: { award: flag() } } } }).awardsGrantsPatents, 0.5);
  });

  test('university awards have no field and never count (empty agp -> 0)', () => {
    assert.equal(sa({ scientificActivity: { awardsGrantsPatents: {} } }).awardsGrantsPatents, 0);
    assert.equal(sa({ scientificActivity: {} }).awardsGrantsPatents, 0);
  });

  test('item without proof -> 0', () => {
    const noProof = { active: true, count: 3 };
    assert.equal(sa({ scientificActivity: { awardsGrantsPatents: { isGlobal: { award: noProof } } } }).awardsGrantsPatents, 0);
  });

  test('inactive item -> 0', () => {
    assert.equal(sa({ scientificActivity: { awardsGrantsPatents: { isGlobal: { award: { active: false, count: 3, pdf: 'p.pdf' } } } } }).awardsGrantsPatents, 0);
  });

  test('caps at 5 (global award count 10 -> 20 raw -> 5)', () => {
    assert.equal(sa({ scientificActivity: { awardsGrantsPatents: { isGlobal: { award: flag(10) } } } }).awardsGrantsPatents, 5);
  });
});

// ---------------------------------------------------------------------------
// B2 — هيئات النشر الدولية والجمعيات العلمية (5)
// ---------------------------------------------------------------------------
describe('B2 scientific body membership (5)', () => {
  test('scopus/wos board = 1, specialized society = 1, local board = 0.5', () => {
    assert.equal(sa({ scientificActivity: { scientificBodyMembership: { isInternational: flag() } } }).scientificBodyMembership, 1);
    assert.equal(sa({ scientificActivity: { scientificBodyMembership: { isSpecial: flag() } } }).scientificBodyMembership, 1);
    assert.equal(sa({ scientificActivity: { scientificBodyMembership: { isLocal: flag() } } }).scientificBodyMembership, 0.5);
  });

  test('caps at 5 (international count 10 -> 5)', () => {
    assert.equal(sa({ scientificActivity: { scientificBodyMembership: { isInternational: flag(10) } } }).scientificBodyMembership, 5);
  });
});

// ---------------------------------------------------------------------------
// B3 — المؤتمرات وورش العمل (5)
// ---------------------------------------------------------------------------
describe('B3 conferences (5)', () => {
  test('international = 1, local = 0.5, organizing/chairing = 0.5', () => {
    assert.equal(sa({ scientificActivity: { conferenceParticipation: { isInternationalConference: flag() } } }).conferenceParticipation, 1);
    assert.equal(sa({ scientificActivity: { conferenceParticipation: { isLocalConference: flag() } } }).conferenceParticipation, 0.5);
    assert.equal(sa({ scientificActivity: { conferenceParticipation: { isParticipatingConference: flag() } } }).conferenceParticipation, 0.5);
  });

  test('arts exhibitions contribute 0 (not on the appreciation form)', () => {
    const app = {
      scientificActivity: {
        conferenceParticipation: {
          isInternationalArtsExhibition: flag(4),
          isLocalArtsExhibition: flag(4),
        },
      },
    };
    assert.equal(sa(app).conferenceParticipation, 0);
  });

  test('caps at 5 (international count 10 -> 5)', () => {
    assert.equal(sa({ scientificActivity: { conferenceParticipation: { isInternationalConference: flag(10) } } }).conferenceParticipation, 5);
  });
});

// ---------------------------------------------------------------------------
// B4 — الإشراف على الرسائل (5)
// ---------------------------------------------------------------------------
describe('B4 thesis supervision (5)', () => {
  test('floor(n/3): 2 theses -> 0, 3 -> 1, 7 -> 2', () => {
    assert.equal(sa({ scientificActivity: { thesisSupervision: { isSupervised: flag(2) } } }).thesisSupervision, 0);
    assert.equal(sa({ scientificActivity: { thesisSupervision: { isSupervised: flag(3) } } }).thesisSupervision, 1);
    assert.equal(sa({ scientificActivity: { thesisSupervision: { isSupervised: flag(7) } } }).thesisSupervision, 2);
  });

  test('caps at 5 (30 theses -> 10 points -> 5)', () => {
    assert.equal(sa({ scientificActivity: { thesisSupervision: { isSupervised: flag(30) } } }).thesisSupervision, 5);
  });
});

// ---------------------------------------------------------------------------
// B5 — المؤلفات العلمية (5)
// ---------------------------------------------------------------------------
describe('B5 published works (5)', () => {
  test('international book = 2, local = 1, chapter = 0.5, review = 0.5', () => {
    const withScope = (scope) => [{ scope, pdf: 'p.pdf' }];
    assert.equal(sa({ scientificActivity: { publishedWorks: withScope('international') } }).publishedWorks, 2);
    assert.equal(sa({ scientificActivity: { publishedWorks: withScope('local') } }).publishedWorks, 1);
    assert.equal(sa({ scientificActivity: { publishedWorks: withScope('chapter') } }).publishedWorks, 0.5);
    assert.equal(sa({ scientificActivity: { publishedWorks: withScope('review') } }).publishedWorks, 0.5);
  });

  test('work without proof -> 0', () => {
    assert.equal(sa({ scientificActivity: { publishedWorks: [{ scope: 'international' }] } }).publishedWorks, 0);
  });

  test('caps at 5 (4 international books = 8 raw -> 5)', () => {
    const works = Array.from({ length: 4 }, () => ({ scope: 'international', pdf: 'p.pdf' }));
    assert.equal(sa({ scientificActivity: { publishedWorks: works } }).publishedWorks, 5);
  });
});

// ---------------------------------------------------------------------------
// B6 — التحكيم (5)
// ---------------------------------------------------------------------------
describe('B6 refereeing (5)', () => {
  test('0.5 per scopus/wos journal, thesis, book', () => {
    assert.equal(sa({ scientificActivity: { reviewActivities: { isInternational: flag() } } }).reviewActivities, 0.5);
    assert.equal(sa({ scientificActivity: { reviewActivities: { isThesis: flag() } } }).reviewActivities, 0.5);
    assert.equal(sa({ scientificActivity: { reviewActivities: { isBook: flag() } } }).reviewActivities, 0.5);
  });

  test('0.5 per promotion committee review (isPromotionCommittee)', () => {
    assert.equal(sa({ scientificActivity: { reviewActivities: { isPromotionCommittee: flag() } } }).reviewActivities, 0.5);
  });

  test('caps at 5 (10 journal reviews = 5 raw -> 5)', () => {
    assert.equal(sa({ scientificActivity: { reviewActivities: { isInternational: flag(10) } } }).reviewActivities, 5);
  });
});

// ---------------------------------------------------------------------------
// B7 — المشروعات الممولة (10)
// ---------------------------------------------------------------------------
describe('B7 funded research (10)', () => {
  test('PI = 1.5, participant = 1, university = 0.5, lab/center = 2', () => {
    assert.equal(sa({ scientificActivity: { fundedResearch: { isMain: flag() } } }).fundedResearch, 1.5);
    assert.equal(sa({ scientificActivity: { fundedResearch: { isParticipant: flag() } } }).fundedResearch, 1);
    assert.equal(sa({ scientificActivity: { fundedResearch: { isUni: flag() } } }).fundedResearch, 0.5);
    assert.equal(sa({ scientificActivity: { fundedResearch: { isCenterOrLab: flag() } } }).fundedResearch, 2);
  });

  test('caps at 10 (PI count 10 = 15 raw -> 10)', () => {
    assert.equal(sa({ scientificActivity: { fundedResearch: { isMain: flag(10) } } }).fundedResearch, 10);
  });
});

// ---------------------------------------------------------------------------
// B total
// ---------------------------------------------------------------------------
describe('B total (40)', () => {
  test('all 7 items saturated -> B total = 5+5+5+5+5+5+10 = 40', () => {
    const app = {
      scientificActivity: {
        awardsGrantsPatents: { isGlobal: { award: flag(10) } },
        scientificBodyMembership: { isInternational: flag(10) },
        conferenceParticipation: { isInternationalConference: flag(10) },
        thesisSupervision: { isSupervised: flag(30) },
        publishedWorks: [
          { scope: 'international', pdf: 'p.pdf' },
          { scope: 'international', pdf: 'p.pdf' },
          { scope: 'international', pdf: 'p.pdf' },
        ],
        reviewActivities: { isInternational: flag(10) },
        fundedResearch: { isMain: flag(10) },
      },
    };
    assert.equal(sa(app).total, 40);
  });
});

// ---------------------------------------------------------------------------
// C1 — الأنشطة المجتمعية (15)
// ---------------------------------------------------------------------------
describe('C community activities (15)', () => {
  test('1 point per activity with proof (3 activities -> 3)', () => {
    const acts = Array.from({ length: 3 }, () => ({ title: ['القوافل'], pdf: 'c.pdf' }));
    assert.equal(ca({ scientificActivity: { communityActivities: acts } }).communityActivitySub, 3);
  });

  test('activity without proof -> 0', () => {
    const acts = [{ title: ['القوافل'] }, { title: ['المشاريع القومية'], pdf: 'c.pdf' }];
    assert.equal(ca({ scientificActivity: { communityActivities: acts } }).communityActivitySub, 1);
  });

  test('caps at 15 (20 activities with proof -> 15)', () => {
    const acts = Array.from({ length: 20 }, () => ({ title: ['القوافل'], pdf: 'c.pdf' }));
    assert.equal(ca({ scientificActivity: { communityActivities: acts } }).communityActivitySub, 15);
  });
});

// ---------------------------------------------------------------------------
// C2 — المناصب الإدارية (5)
// ---------------------------------------------------------------------------
describe('C administrative positions (5)', () => {
  const pos = (t) => [{ title: [t], pdf: 'pos.pdf' }];

  test('position with proof scores its points (dept head with pdf = 3)', () => {
    assert.equal(ca({ scientificActivity: { administrativePositions: pos('رئيس قسم') } }).administrativePositions, 3);
  });

  test('position without proof -> 0 (president without pdf)', () => {
    assert.equal(ca({ scientificActivity: { administrativePositions: [{ title: ['رئيس جامعة'] }] } }).administrativePositions, 0);
  });

  test('president = 5, vice president = 5, prestigious external = 5', () => {
    assert.equal(ca({ scientificActivity: { administrativePositions: pos('رئيس جامعة') } }).administrativePositions, 5);
    assert.equal(ca({ scientificActivity: { administrativePositions: pos('نائب رئيس جامعة') } }).administrativePositions, 5);
    assert.equal(ca({ scientificActivity: { administrativePositions: pos('مناصب مرموقة خارج الجامعة') } }).administrativePositions, 5);
  });

  test('dean = 4, vice dean = 4', () => {
    assert.equal(ca({ scientificActivity: { administrativePositions: pos('عميد كلية') } }).administrativePositions, 4);
    assert.equal(ca({ scientificActivity: { administrativePositions: pos('وكيل كلية') } }).administrativePositions, 4);
  });

  test('department head = 3, program director = 3', () => {
    assert.equal(ca({ scientificActivity: { administrativePositions: pos('رئيس قسم') } }).administrativePositions, 3);
    assert.equal(ca({ scientificActivity: { administrativePositions: pos('مدير برنامج أكاديمي') } }).administrativePositions, 3);
  });

  test('multiple titles in one entry sum per title (unknown + dept head -> 3)', () => {
    const positions = [{ title: ['منصب غير معروف', 'رئيس قسم'], pdf: 'pos.pdf' }];
    assert.equal(ca({ scientificActivity: { administrativePositions: positions } }).administrativePositions, 3);
  });

  test('multiple entries sum then cap at 5 (president 5 + dean 4 = 9 -> 5)', () => {
    const positions = [{ title: ['رئيس جامعة'], pdf: 'pos.pdf' }, { title: ['عميد كلية'], pdf: 'pos.pdf' }];
    assert.equal(ca({ scientificActivity: { administrativePositions: positions } }).administrativePositions, 5);
  });

  test('unknown title -> 0', () => {
    assert.equal(ca({ scientificActivity: { administrativePositions: [{ title: ['منصب غير معروف'], pdf: 'pos.pdf' }] } }).administrativePositions, 0);
  });
});

// ---------------------------------------------------------------------------
// C total
// ---------------------------------------------------------------------------
describe('C total (20)', () => {
  test('community 15 + positions 5 -> C total = 20', () => {
    const acts = Array.from({ length: 20 }, () => ({ title: ['القوافل'], pdf: 'c.pdf' }));
    const positions = [{ title: ['رئيس جامعة'], pdf: 'pos.pdf' }, { title: ['عميد كلية'], pdf: 'pos.pdf' }];
    assert.equal(ca({ scientificActivity: { communityActivities: acts, administrativePositions: positions } }).total, 20);
  });
});

// ---------------------------------------------------------------------------
// الدرجة النهائية
// ---------------------------------------------------------------------------
describe('finalScore', () => {
  test('finalScore = A + B + C (15 + 2 + 2 = 19)', () => {
    const app = {
      internationalPublishing: { hIndex: 10, citations: 500, image: 'scopus.png' },
      scientificActivity: {
        awardsGrantsPatents: { isGlobal: { award: flag() } },
        communityActivities: [{ title: ['القوافل'], pdf: 'c.pdf' }, { title: ['المشاريع القومية'], pdf: 'c.pdf' }],
      },
    };
    assert.equal(grade(app).finalScore, 19);
  });

  test('null application -> finalScore 0', () => {
    const e = grade(null);
    assert.equal(e.finalScore, 0);
    assert.equal(e.scipScore.total, 0);
    assert.equal(e.scientificActivity.total, 0);
    assert.equal(e.communityActivity.total, 0);
  });

  test('full saturation: A=40 + B=40 + C=20 -> finalScore = 100', () => {
    const app = {
      internationalPublishing: { hIndex: 60, citations: 3000, image: 'scopus.png' },
      scientificActivity: {
        awardsGrantsPatents: { isGlobal: { award: flag(10) } },
        scientificBodyMembership: { isInternational: flag(10) },
        conferenceParticipation: { isInternationalConference: flag(10) },
        thesisSupervision: { isSupervised: flag(30) },
        publishedWorks: [
          { scope: 'international', pdf: 'p.pdf' },
          { scope: 'international', pdf: 'p.pdf' },
          { scope: 'international', pdf: 'p.pdf' },
        ],
        reviewActivities: { isInternational: flag(10) },
        fundedResearch: { isMain: flag(10) },
        communityActivities: Array.from({ length: 20 }, () => ({ title: ['القوافل'], pdf: 'c.pdf' })),
        administrativePositions: [{ title: ['رئيس جامعة'], pdf: 'pos.pdf' }, { title: ['عميد كلية'], pdf: 'pos.pdf' }],
      },
    };
    const e = grade(app);
    assert.equal(e.scipScore.total, 40);
    assert.equal(e.scientificActivity.total, 40);
    assert.equal(e.communityActivity.total, 20);
    assert.equal(e.finalScore, 100);
  });
});

// ---------------------------------------------------------------------------
// قائمة عناوين الأنشطة الخاصة بالتقديرية
// ---------------------------------------------------------------------------
describe('APPRECIATION_COMMUNITY_ACTIVITY_TITLES', () => {
  test('contains every shared title except "مناصب إدارية" plus "مشاركة في أعمال إنشائية"', () => {
    for (const title of COMMUNITY_ACTIVITY_TITLES) {
      if (title === 'مناصب إدارية') {
        assert.ok(!APPRECIATION_COMMUNITY_ACTIVITY_TITLES.includes(title), 'مناصب إدارية must not be in appreciation list');
      } else {
        assert.ok(APPRECIATION_COMMUNITY_ACTIVITY_TITLES.includes(title), `missing: ${title}`);
      }
    }
    assert.ok(APPRECIATION_COMMUNITY_ACTIVITY_TITLES.includes('مشاركة في أعمال إنشائية'));
    assert.equal(APPRECIATION_COMMUNITY_ACTIVITY_TITLES.length, COMMUNITY_ACTIVITY_TITLES.length);
  });

  test('shared COMMUNITY_ACTIVITY_TITLES unchanged (no construction-work title leaked into it)', () => {
    assert.ok(!COMMUNITY_ACTIVITY_TITLES.includes('مشاركة في أعمال إنشائية'));
  });
});

// ---------------------------------------------------------------------------
// Consistency: ADMINISTRATIVE_POSITIONS vs ADMIN_POSITION_POINTS
// ---------------------------------------------------------------------------
describe('ADMINISTRATIVE_POSITIONS consistency', () => {
  const { ADMINISTRATIVE_POSITIONS } = require('../utils/communityActivities');
  const { ADMIN_POSITION_POINTS } = require('../utils/appreciation/general/appreciationSectorGrades');

  test('every ADMINISTRATIVE_POSITIONS value exists in ADMIN_POSITION_POINTS', () => {
    for (const pos of ADMINISTRATIVE_POSITIONS) {
      assert.ok(ADMIN_POSITION_POINTS.hasOwnProperty(pos), `missing points for: ${pos}`);
    }
  });

  test('every ADMIN_POSITION_POINTS key exists in ADMINISTRATIVE_POSITIONS', () => {
    for (const key of Object.keys(ADMIN_POSITION_POINTS)) {
      assert.ok(ADMINISTRATIVE_POSITIONS.includes(key), `missing enum value for: ${key}`);
    }
  });

  test('no difference between shared list and appreciation grades: lengths match', () => {
    assert.equal(ADMINISTRATIVE_POSITIONS.length, Object.keys(ADMIN_POSITION_POINTS).length);
  });
});
