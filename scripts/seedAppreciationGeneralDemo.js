#!/usr/bin/env node
// scripts/seedAppreciationGeneralDemo.js
// Seeds the test DB (jaeza-system-test) with one appreciation/general demo.
// Aborts if DB name does not contain "test".

require('dotenv').config();

const mongoose = require('mongoose');
const Application = require('../models/appreciation/general/application');
const Award = require('../models/global/Award');
const User = require('../models/global/User');
const { calculateGrades } = require('../utils/appreciation/general/appreciationSectorGrades');

function assertSafeDatabase() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('رفض التشغيل: NODE_ENV=production');
  }
  if (!process.env.MONGO_URL) {
    throw new Error('MONGO_URL غير محدد');
  }
  const url = new URL(process.env.MONGO_URL);
  const dbName = decodeURIComponent((url.pathname || '').replace(/^\//, '').split('/')[0] || '');
  if (!dbName) throw new Error('اسم قاعدة البيانات غير موجود في MONGO_URL');
  if (!/(test|dev|local)/i.test(dbName)) throw new Error(`رفض التشغيل: اسم قاعدة البيانات "${dbName}" لا يحتوي test/dev/local`);
  return dbName;
}

const seed = async () => {
  assertSafeDatabase();
  await mongoose.connect(process.env.MONGO_URL);
  const dbName = mongoose.connection.name || mongoose.connection.db?.databaseName || '';
  console.log('DB name:', dbName);
  if (!dbName.includes('test')) {
    console.error('ABORT: database name does not contain "test".', dbName);
    await mongoose.disconnect();
    process.exit(1);
  }

  // Idempotent cleanup
  await Application.deleteMany({ referenceCode: { $regex: '^DEMO-APPRECIATION-' } });
  await Award.deleteMany({ description: 'DEMO-APPRECIATION-AWARD' });
  await User.deleteMany({ email: { $in: ['demo.appreciation.applicant@svu.edu.eg', 'demo.appreciation.judge@svu.edu.eg'] } });

  const applicant = await User.create({
    email: 'demo.appreciation.applicant@svu.edu.eg',
    password: 'DemoPass123!',
    fullName: 'أحمد التقديري',
    role: 'applicant',
    scientificDegree: 'استاذ',
    NID: '12345678901234',
    isActive: true,
    isVerified: true,
  });
  const judge = await User.create({
    email: 'demo.appreciation.judge@svu.edu.eg',
    password: 'DemoPass123!',
    fullName: 'محكم التقديري',
    role: 'judge',
    scientificDegree: 'استاذ',
    NID: '98765432109876',
    isActive: true,
    isVerified: true,
  });

  const Prize = require('../models/global/Prize');
  const Category = require('../models/global/Category');
  let award = await Award.findOne({ title: 'جائزة الجامعة التقديرية', description: 'DEMO-APPRECIATION-AWARD' });
  if (!award) {
    const prize = await Prize.findOne({ title: 'جائزة الجامعة التقديرية' }) || await Prize.create({ title: 'جائزة الجامعة التقديرية' });
    const category = await Category.findOne({ title: 'العلوم والبحث العلمى التطبيقى' }) || await Category.create({ title: 'العلوم والبحث العلمى التطبيقى', type: prize._id });
    award = await Award.create({ title: 'جائزة الجامعة التقديرية', type: prize._id, category: category._id, description: 'DEMO-APPRECIATION-AWARD', startDate: new Date('2026-01-01'), endDate: new Date('2027-01-01'), status: 'open', isActive: true });
    console.log('Created demo award:', award._id, award.title);
  }

  const app = new Application({
    referenceCode: `DEMO-APPRECIATION-${Date.now()}`,
    awardId: award._id,
    applicantId: applicant._id,
    status: 'pending',
    statusHistory: [{ from: 'draft', to: 'pending', changedBy: applicant._id, changedAt: new Date() }],
    internationalPublishing: { hIndex: 40, citations: 1200, image: 'scopus.png' },
    scientificActivity: {
      awardsGrantsPatents: { isGlobal: { award: { active: true, count: 1, pdf: 'global-award.pdf' } }, isRegional: { award: { active: true, count: 1, pdf: 'regional-award.pdf' } }, isLocal: { award: { active: true, count: 1, pdf: 'local-award.pdf' } } },
      scientificBodyMembership: { isInternational: { active: true, count: 1, pdf: 'body-intl.pdf' }, isSpecial: { active: true, count: 1, pdf: 'body-special.pdf' }, isLocal: { active: true, count: 1, pdf: 'body-local.pdf' } },
      conferenceParticipation: { isInternationalConference: { active: true, count: 2, pdf: 'conf-intl.pdf' }, isLocalConference: { active: true, count: 1, pdf: 'conf-local.pdf' }, isParticipatingConference: { active: true, count: 1, pdf: 'conf-org.pdf' } },
      thesisSupervision: { isSupervised: { active: true, count: 7, pdf: 'thesis.pdf' } },
      publishedWorks: [
        { scope: 'international', pdf: 'work-intl.pdf', publishingHousesName: 'Springer', publishYear: 2024 },
        { scope: 'local', pdf: 'work-local.pdf', publishingHousesName: 'دار المعرفة', publishYear: 2023 },
        { scope: 'chapter', pdf: 'chapter.pdf' },
        { scope: 'review', pdf: 'review.pdf' },
      ],
      reviewActivities: { isInternational: { active: true, count: 2, pdf: 'review-intl.pdf' }, isThesis: { active: true, count: 3, pdf: 'review-thesis.pdf' }, isBook: { active: true, count: 1, pdf: 'review-book.pdf' }, isPromotionCommittee: { active: true, count: 2, pdf: 'promotion.pdf' } },
      fundedResearch: { isMain: { active: true, count: 1, pdf: 'funded-main.pdf' }, isParticipant: { active: true, count: 2, pdf: 'funded-part.pdf' }, isCenterOrLab: { active: true, count: 1, pdf: 'funded-center.pdf' }, isUni: { active: true, count: 1, pdf: 'funded-uni.pdf' } },
      communityActivities: [
        { title: ['المشاركة في إعداد وتنفيذ البرامج الدراسية'], count: 1, pdf: 'study.pdf' },
        { title: ['المشاريع القومية'], count: 1, pdf: 'national.pdf' },
        { title: ['برامج ذات مردود مجتمعي'], count: 1, pdf: 'programs.pdf' },
        { title: ['القوافل'], count: 2, pdf: 'caravans.pdf' },
        { title: ['عضوية لجان علمية بالجامعة أو خارجها'], count: 1, pdf: 'committees.pdf' },
        { title: ['استشارات وخدمات مجتمعية'], count: 1, pdf: 'consultations.pdf' },
      ],
      administrativePositions: [
        { title: ['رئيس جامعة'], pdf: 'president.pdf' },
        { title: ['عميد كلية'], pdf: 'dean.pdf' },
      ],
    },
    judgmentIds: [judge._id],
  });

  await app.save();
  const grades = calculateGrades(app);
  console.log('SEED OK id=' + app._id + ' ref=' + app.referenceCode + ' applicant=' + applicant._id + ' judge=' + judge._id);
  console.log('Suggested grades finalScore=' + grades.evaluation.finalScore);
  await mongoose.disconnect();
};

seed().catch((err) => { console.error(err); process.exit(1); });
