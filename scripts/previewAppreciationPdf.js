#!/usr/bin/env node
require('dotenv').config();
const mongoose = require('mongoose');
// تسجيل كل الموديلات اللي الـ PDF بيعملها populate (السيرفر بيسجلها عبر الراوتس):
// User → University/College/Department، وAward → Category/Prize (من قراءة الـ schemas)
require('../models/global/User');
require('../models/global/University');
require('../models/global/College');
require('../models/global/Department');
require('../models/global/Award');
require('../models/global/Prize');
require('../models/global/Category');
require('../models/appreciation/general/application');
require('../models/appreciation/general/evaluation');
const { calculateGrades } = require('../utils/appreciation/general/appreciationSectorGrades');
const { buildEvaluation } = require('../controller/appreciation/general/evaluation');
const { APPRECIATION_COMMUNITY_ACTIVITY_TITLES } = require('../utils/appreciation/general/communityActivities');
const fs = require('fs');

// حالة المحكّم الحقيقية (JUDGMENT_PENDING_STATUS) — مش داخل enum الموديل،
// فبيتم الحفظ من غير validateBeforeSave زي ما الـ controller المفروض يعمل
const PENDING_JUDGMENT_STATUS = 'قيد المراجعة';

function assertSafeDB() {
  if (process.env.NODE_ENV === 'production') throw new Error('production');
  if (!process.env.MONGO_URL) throw new Error('MONGO_URL missing');
  const url = new URL(process.env.MONGO_URL);
  const dbName = decodeURIComponent((url.pathname || '').replace(/^\//, '').split('/')[0] || '');
  if (!dbName || !(dbName.includes('test') || dbName.includes('dev') || dbName.includes('local'))) throw new Error('DB must contain test/dev/local: ' + dbName);
  console.log('DB name:', dbName);
  return dbName;
}

// عدد صفحات الـ PDF من نفس الـ buffer: /Count في شجرة الصفحات + عدّ /Type /Page
const pageCountOf = (buf) => {
  const s = buf.toString('latin1');
  const counts = [...s.matchAll(/\/Count\s+(\d+)/g)].map((m) => Number(m[1]));
  const typePages = (s.match(/\/Type[\s]*\/Page(?![s])/g) || []).length;
  return Math.max(0, ...counts, typePages);
};

const get = (obj, path) => path.split('.').reduce((v, k) => (v ?? {})[k], obj);

// ── مستند التقييم: من دالة الإنتاج calculateGrades(الطلب) — من غير أي قيمة يدوية ──
async function savePendingEvaluation(app, suggested) {
  const Evaluation = mongoose.models.AppreciationEvaluationGeneralSector;
  await Evaluation.deleteMany({ application: app._id });
  const doc = new Evaluation({
    awardId: app.awardId,
    applicantId: app.applicantId,
    judgmentId: String((app.judgmentIds || [])[0]),
    application: app._id,
    evaluation: buildEvaluation(suggested),
    statusOfJudgment: PENDING_JUDGMENT_STATUS,
  });
  await doc.save({ validateBeforeSave: false });
  return doc;
}

const makeMockRes = (name, pdfPath) => ({
  statusCode: 200,
  status(code) { this.statusCode = code; if (code >= 400) console.log(`[${name}] FAIL Captured status:`, code); return this; },
  json(b) { if (b?.message) console.log(`[${name}] FAIL Captured message:`, b.message); return this; },
  setHeader() { return this; },
  set() { return this; },
  end() { return this; },
  send(buf) {
    if (Buffer.isBuffer(buf)) {
      fs.writeFileSync(pdfPath, buf);
      const first5 = buf.slice(0, 5).toString();
      console.log(`[${name}] PDF path:`, pdfPath);
      console.log(`[${name}] PDF size bytes:`, buf.length);
      console.log(`[${name}] PDF first 5 bytes:`, JSON.stringify(first5), 'isPDF=', first5 === '%PDF-');
      console.log(`[${name}] PDF page count:`, pageCountOf(buf));
      this.pdfOk = true;
    }
    return this;
  },
});

// ── سيناريو LIMITS: كل المدخلات فوق الحدود عشان نتأكد إن القص عند الحدود الإقصاء شغال ──
async function ensureLimitsApp(baseApp) {
  const App = mongoose.models.AppreciationApplicationGeneralSector;
  await App.deleteMany({ referenceCode: { $regex: '^DEMO-APPRECIATION-LIMITS-' } });
  const flag = (count) => ({ active: true, count, pdf: 'limits-proof.pdf' });
  const doc = new App({
    referenceCode: `DEMO-APPRECIATION-LIMITS-${Date.now()}`,
    awardId: baseApp.awardId,
    applicantId: baseApp.applicantId,
    status: 'pending',
    statusHistory: [{ from: 'draft', to: 'pending', changedAt: new Date() }],
    internationalPublishing: { hIndex: 90, citations: 5000, image: 'scopus.png' },
    scientificActivity: {
      awardsGrantsPatents: {
        isGlobal: { active: true, award: flag(50), grants: flag(50), patents: flag(50) },
        isRegional: { active: true, award: flag(50), grants: flag(50) },
        isLocal: { active: true, award: flag(50) },
      },
      scientificBodyMembership: { isInternational: flag(50), isSpecial: flag(50), isLocal: flag(50) },
      conferenceParticipation: { isInternationalConference: flag(50), isLocalConference: flag(50), isParticipatingConference: flag(50) },
      thesisSupervision: { isSupervised: flag(50) },
      publishedWorks: [
        ...Array.from({ length: 50 }, () => ({ scope: 'international', pdf: 'w.pdf' })),
        ...Array.from({ length: 50 }, () => ({ scope: 'local', pdf: 'w.pdf' })),
        ...Array.from({ length: 50 }, () => ({ scope: 'chapter', pdf: 'w.pdf' })),
        ...Array.from({ length: 50 }, () => ({ scope: 'review', pdf: 'w.pdf' })),
      ],
      reviewActivities: { isInternational: flag(50), isThesis: flag(50), isBook: flag(50), isPromotionCommittee: flag(50) },
      fundedResearch: { isMain: flag(50), isParticipant: flag(50), isCenterOrLab: flag(50), isUni: flag(50) },
      communityActivities: Array.from({ length: 40 }, (_, i) => ({
        title: [APPRECIATION_COMMUNITY_ACTIVITY_TITLES[i % APPRECIATION_COMMUNITY_ACTIVITY_TITLES.length]],
        count: 1,
        pdf: 'community.pdf',
      })),
      administrativePositions: Array.from({ length: 3 }, () => ({ title: ['رئيس جامعة'], pdf: 'position.pdf' })),
    },
    judgmentIds: baseApp.judgmentIds,
  });
  await doc.save();
  return doc.toObject({ depopulate: true });
}

// الأرقام دي مكتوبة يدوي من أوزان الاستمارة الورقية — مش محسوبة من كود الإنتاج
const BASELINE_ROWS = [
  { item: 'H-index', inputs: 'hIndex=40 (scopus proof)', arith: 'min(40*1, 25)=25', exp: 25, path: 'scipScore.hindexScore' },
  { item: 'Citations', inputs: 'citations=1200', arith: 'min(floor(1200/100), 15)=12', exp: 12, path: 'scipScore.citationsScore' },
  { item: 'A total', inputs: '25 + 12', arith: 'min(25+12, 40)=37', exp: 37, path: 'scipScore.total' },
  { item: 'B1 awards', inputs: 'global award x1, regional award x1, local award x1', arith: 'min(2+1+0.5, 5)=3.5', exp: 3.5, path: 'scientificActivity.awardsGrantsPatents' },
  { item: 'B2 bodies', inputs: 'intl editorial x1, specialized society x1, local board x1', arith: 'min(1+1+0.5, 5)=2.5', exp: 2.5, path: 'scientificActivity.scientificBodyMembership' },
  { item: 'B3 conferences', inputs: 'intl conf x2, local conf x1, organizing x1', arith: 'min(1*2+0.5+0.5, 5)=3', exp: 3, path: 'scientificActivity.conferenceParticipation' },
  { item: 'B4 theses', inputs: 'supervised theses x7', arith: 'min(floor(7/3), 5)=2', exp: 2, path: 'scientificActivity.thesisSupervision' },
  { item: 'B5 books', inputs: 'intl book x1, local book x1, chapter x1, review x1', arith: 'min(2+1+1+0.5, 5)=4.5', exp: 4.5, path: 'scientificActivity.publishedWorks' },
  { item: 'B6 arbitration', inputs: 'intl journals x2, theses x3, books x1, promotion committees x2', arith: 'min(0.5*(2+3+1+2), 5)=4', exp: 4, path: 'scientificActivity.reviewActivities' },
  { item: 'B7 funded', inputs: 'lead x1, participant x2, university x1, lab/center x1', arith: 'min(1.5+1*2+0.5+2, 10)=6', exp: 6, path: 'scientificActivity.fundedResearch' },
  { item: 'B total', inputs: '3.5+2.5+3+2+4.5+4+6', arith: 'min(3.5+2.5+3+2+4.5+4+6, 40)=25.5', exp: 25.5, path: 'scientificActivity.total' },
  { item: 'C activities', inputs: '6 entries, each with proof', arith: 'min(1*6, 15)=6', exp: 6, path: 'communityActivity.communityActivitySub' },
  { item: 'C admin positions', inputs: 'university president (5) + faculty dean (4)', arith: 'min(5+4, 5)=5', exp: 5, path: 'communityActivity.administrativePositions' },
  { item: 'C total', inputs: '6 + 5', arith: 'min(6+5, 20)=11', exp: 11, path: 'communityActivity.total' },
  { item: 'Final', inputs: '37 + 25.5 + 11', arith: '37+25.5+11=73.5', exp: 73.5, path: 'finalScore' },
];

const LIMITS_ROWS = [
  { item: 'H-index', inputs: 'hIndex=90 (scopus proof)', arith: 'min(90*1, 25)=25', exp: 25, path: 'scipScore.hindexScore' },
  { item: 'Citations', inputs: 'citations=5000', arith: 'min(floor(5000/100), 15)=15', exp: 15, path: 'scipScore.citationsScore' },
  { item: 'A total', inputs: '25 + 15', arith: 'min(25+15, 40)=40', exp: 40, path: 'scipScore.total' },
  { item: 'B1 awards', inputs: 'global award/grant/patent x50 each, regional award/grant x50, local award x50', arith: 'min(2*150+100+25, 5)=min(425,5)=5', exp: 5, path: 'scientificActivity.awardsGrantsPatents' },
  { item: 'B2 bodies', inputs: 'intl editorial x50, specialized x50, local x50', arith: 'min(50+50+25, 5)=5', exp: 5, path: 'scientificActivity.scientificBodyMembership' },
  { item: 'B3 conferences', inputs: 'intl conf x50, local conf x50, organizing x50', arith: 'min(50+25+25, 5)=5', exp: 5, path: 'scientificActivity.conferenceParticipation' },
  { item: 'B4 theses', inputs: 'supervised theses x50', arith: 'min(floor(50/3), 5)=min(16,5)=5', exp: 5, path: 'scientificActivity.thesisSupervision' },
  { item: 'B5 books', inputs: 'intl book x50, local book x50, chapter x50, review x50', arith: 'min(50*2+50*1+50*1+50*0.5, 5)=min(225,5)=5', exp: 5, path: 'scientificActivity.publishedWorks' },
  { item: 'B6 arbitration', inputs: 'journals/theses/books/promotion committees x50 each', arith: 'min(0.5*(50*4), 5)=min(100,5)=5', exp: 5, path: 'scientificActivity.reviewActivities' },
  { item: 'B7 funded', inputs: 'lead x50, participant x50, university x50, lab/center x50', arith: 'min(1.5*50+50+25+100, 10)=min(250,10)=10', exp: 10, path: 'scientificActivity.fundedResearch' },
  { item: 'B total', inputs: '5+5+5+5+5+5+10', arith: 'min(5+5+5+5+5+5+10, 40)=40', exp: 40, path: 'scientificActivity.total' },
  { item: 'C activities', inputs: '40 entries with proof', arith: 'min(1*40, 15)=15', exp: 15, path: 'communityActivity.communityActivitySub' },
  { item: 'C admin positions', inputs: '3 x university president (5 each)', arith: 'min(5+5+5, 5)=5', exp: 5, path: 'communityActivity.administrativePositions' },
  { item: 'C total', inputs: '15 + 5', arith: 'min(15+5, 20)=20', exp: 20, path: 'communityActivity.total' },
  { item: 'Final', inputs: '40 + 40 + 20', arith: '40+40+20=100', exp: 100, path: 'finalScore' },
];

// سيناريو واحد: مستند تقييم بحالة "قيد المراجعة" → PDF الأول → جدول MATCH/MISMATCH بعده
async function runScenario({ name, app, rows, pdfPath }) {
  const { generateEvaluationReportPDF } = require('../utils/evaluationPdf');
  const suggested = calculateGrades(app).evaluation;
  const evaluationDoc = await savePendingEvaluation(app, suggested);
  console.log(`\n=== Scenario ${name} (${app.referenceCode}) ===`);

  // ── الـ PDF الأول — أي MISMATCH بعده مش بيمنعه ──
  const mockRes = makeMockRes(name, pdfPath);
  const judgeId = String((app.judgmentIds || [])[0]);
  try {
    await generateEvaluationReportPDF({ params: { applicationId: String(app._id) }, user: { _id: judgeId, role: 'judge', fullName: 'Judge' } }, mockRes, 'Appreciation');
  } catch (err) {
    console.log(`[${name}] PDF error:`, err?.message || err);
  }
  if (mockRes.statusCode >= 400 || !mockRes.pdfOk) {
    console.log(`[${name}] FAIL: PDF generation failed, status`, mockRes.statusCode, 'pdfOk=', !!mockRes.pdfOk);
    return { pdfFailed: true, mismatch: true };
  }
  console.log(`[${name}] PDF completed successfully`);

  // ── الجدول: INPUTS | EXPECTED (حساب يدوي) | SUGGESTED | STORED ──
  const storedDoc = await mongoose.models.AppreciationEvaluationGeneralSector.findById(evaluationDoc._id).lean();
  console.log(`[${name}] stored statusOfJudgment:`, storedDoc.statusOfJudgment);
  const stored = storedDoc.evaluation;
  let mismatch = false;
  for (const r of rows) {
    const sug = get(suggested, r.path);
    const sto = get(stored, r.path);
    const verdict = r.exp === sug && r.exp === sto ? 'MATCH' : 'MISMATCH';
    if (verdict === 'MISMATCH') mismatch = true;
    console.log(`[${name}] ${r.item} | INPUTS: ${r.inputs} | EXPECTED: ${r.arith} | SUGGESTED: ${sug} | STORED: ${sto} | ${verdict}`);
  }
  return { pdfFailed: false, mismatch };
}

async function main() {
  assertSafeDB();
  await mongoose.connect(process.env.MONGO_URL);
  const App = mongoose.models.AppreciationApplicationGeneralSector;
  // الطلب الأساسي من الـ seed (رقم فقط) — مش سيناريو LIMITS
  const baseApp = await App.findOne({ referenceCode: { $regex: '^DEMO-APPRECIATION-\\d+$' } }).sort({ createdAt: -1 }).lean();
  if (!baseApp) { console.error('No demo app'); await mongoose.disconnect(); process.exit(1); }

  const limitsApp = await ensureLimitsApp(baseApp);

  const results = [];
  results.push(await runScenario({ name: 'BASELINE', app: baseApp, rows: BASELINE_ROWS, pdfPath: 'generated-appreciation-judge.pdf' }));
  results.push(await runScenario({ name: 'LIMITS', app: limitsApp, rows: LIMITS_ROWS, pdfPath: 'generated-appreciation-judge-LIMITS.pdf' }));

  await mongoose.disconnect();
  if (results.some((r) => r.pdfFailed || r.mismatch)) {
    console.log('\nMISMATCH FOUND (tables above; PDFs were still generated first)');
    process.exit(1);
  }
  console.log('\nAll MATCH - stored evaluations consistent with paper-form weights');
}

main().catch(async (e) => { console.error('FATAL:', e.message || e); try { await mongoose.disconnect(); } catch {} process.exit(1); });

