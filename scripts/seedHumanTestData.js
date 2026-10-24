const dns = require("dns");
dns.setServers(["8.8.8.8", "8.8.4.4"]);
require("dotenv").config();

const mongoose = require("mongoose");
const Application = require("../models/superiority/human/application");
const Evaluation = require("../models/superiority/human/evaluation");

const AWARD_ID = "6acfaa06b23436f3e01d07de"; // جائزة الجامعة للتفوق لعام بالقطاع العام 2026
const APPLICANT_ID = "6ac3c23ec453f1db50cb7149"; // د / احمد صالح
const JUDGE_ID = "6ac3c27fc453f1db50cb714b"; // د / محمد احمد

async function seedHumanTestData() {
  try {
    await mongoose.connect(process.env.MONGO_URL);
    console.log("Connected to MongoDB");

    // Check if a Human application already exists for this applicant
    const existing = await Application.findOne({ applicantId: APPLICANT_ID, awardId: AWARD_ID });
    if (existing) {
      console.log("Human application already exists:", existing._id);
      // Delete existing for clean re-seed
      await Application.deleteOne({ _id: existing._id });
      await Evaluation.deleteMany({ application: existing._id });
      console.log("Deleted existing data for re-seed");
    }

    // Create fake Human application
    const app = await Application.create({
      awardId: AWARD_ID,
      applicantId: APPLICANT_ID,
      preciseSpecialization: "ال教育 (التربية والعلوم sociales)",
      status: "pending",
      judgmentIds: [JUDGE_ID],
      internationalPublishing: {
        hIndex: 12,
        citations: 340,
      },
      councilApprovedResearch: [
        {
          researchTitle: "التعليم عن بعد في الجامعات العراقية",
          journalTitle: "مجلة العلوم التربوية",
          journalUrl: "https://example.com/journal-1",
          researchUrl: "https://example.com/paper-1",
          publishDate: new Date("2025-03-15"),
          journal_ISSN: "1234-5678",
          pageCountFrom: "10",
          pageCountTo: "25",
          DOIFactor: "10.1000/xyz101",
          tier: "isFromOneToThree",
          journalRole: "باحث اول",
          researchAuthors: [],
        },
      ],
      internationalResearchEvaluation: [
        {
          researchTitle: "Digital Transformation in Higher Education",
          journalTitle: "International Journal of Educational Technology",
          journalUrl: "https://example.com/journal-2",
          researchUrl: "https://example.com/paper-2",
          publishDate: new Date("2024-09-20"),
          journal_ISSN: "9876-5432",
          pageCountFrom: "50",
          pageCountTo: "65",
          DOIFactor: "10.1000/abc202",
          tier: "isGlobalOrInternational",
          journalRole: "باحث مراسل",
          researchAuthors: [],
        },
      ],
      scientificActivity: {
        awardsGrantsPatents: {
          isGlobal: {
            active: true,
            award: { active: true, count: 2, pdf: "/uploads/superiority/human/awards-global.pdf" },
            grants: { active: true, count: 1, pdf: "/uploads/superiority/human/grants-global.pdf" },
            patents: { active: true, count: 1, pdf: "/uploads/superiority/human/patents-global.pdf" },
          },
          isRegional: {
            active: true,
            award: { active: true, count: 1, pdf: "/uploads/superiority/human/awards-regional.pdf" },
            grants: { active: true, count: 1, pdf: "/uploads/superiority/human/grants-regional.pdf" },
          },
          isLocal: {
            active: true,
            award: { active: true, count: 1, pdf: "/uploads/superiority/human/awards-local.pdf" },
          },
        },
        scientificBodyMembership: {
          isInternational: { active: true, count: 1, pdf: "/uploads/superiority/human/body-intl.pdf" },
          isSpecial: { active: true, count: 1, pdf: "/uploads/superiority/human/body-special.pdf" },
          isLocal: { active: true, count: 2, pdf: "/uploads/superiority/human/body-local.pdf" },
        },
        conferenceParticipation: {
          isInternationalConference: { active: true, count: 3, pdf: "/uploads/superiority/human/conf-intl.pdf" },
          isLocalConference: { active: true, count: 2, pdf: "/uploads/superiority/human/conf-local.pdf" },
          isParticipatingConference: { active: true, count: 1, pdf: "/uploads/superiority/human/conf-org.pdf" },
          isInternationalArtsExhibition: { active: true, count: 1, pdf: "/uploads/superiority/human/exhibition-intl.pdf" },
          isLocalArtsExhibition: { active: true, count: 1, pdf: "/uploads/superiority/human/exhibition-local.pdf" },
        },
        thesisSupervision: {
          isSupervised: { active: true, count: 4, pdf: "/uploads/superiority/human/thesis.pdf" },
        },
        publishedWorks: [
          { scope: "international", pdf: "/uploads/superiority/human/book-intl.pdf", publishingHousesName: "Springer", publisherName: "أحمد محمد", publishYear: 2024, link: "https://example.com/book1" },
          { scope: "local", pdf: "/uploads/superiority/human/book-local.pdf", publishingHousesName: "دار المعرفة", publisherName: "أحمد محمد", publishYear: 2023 },
        ],
        reviewActivities: {
          isInternational: { active: true, count: 2, pdf: "/uploads/superiority/human/review-intl.pdf" },
          isThesis: { active: true, count: 3, pdf: "/uploads/superiority/human/review-thesis.pdf" },
          isBook: { active: true, count: 1, pdf: "/uploads/superiority/human/review-book.pdf" },
        },
        fundedResearch: {
          isMain: { active: true, count: 1, pdf: "/uploads/superiority/human/funded-main.pdf" },
          isParticipant: { active: true, count: 2, pdf: "/uploads/superiority/human/funded-participant.pdf" },
          isCenterOrLab: { active: true, count: 1, pdf: "/uploads/superiority/human/funded-center.pdf" },
          isUni: { active: true, count: 1, pdf: "/uploads/superiority/human/funded-uni.pdf" },
        },
        academicActivities: {
          thesisSupervision: { isSupervised: { active: true, count: 4, pdf: "/uploads/superiority/human/thesis-academic.pdf" } },
          reviewActivities: {
            isInternational: { active: true, count: 2, pdf: "/uploads/superiority/human/review-academic.pdf" },
            isThesis: { active: true, count: 3, pdf: "/uploads/superiority/human/review-thesis-academic.pdf" },
            isBook: { active: true, count: 1, pdf: "/uploads/superiority/human/review-book-academic.pdf" },
          },
          bookTranslation: { count: 2, pdf: "/uploads/superiority/human/translation.pdf" },
          publishedWorks: [
            { scope: "international", pdf: "/uploads/superiority/human/work-intl.pdf", publishingHousesName: "Springer", publisherName: "أحمد محمد", publishYear: 2024, link: "https://example.com/work1" },
          ],
        },
        communityActivities: [
          { title: ["المشاركة في إعداد وتنفيذ البرامج الدراسية"], count: 2, pdf: "/uploads/superiority/human/study-programs.pdf" },
          { title: ["المشاريع القومية"], count: 1, pdf: "/uploads/superiority/human/national-projects.pdf" },
          { title: ["برامج ذات مردود مجتمعي"], count: 1, pdf: "/uploads/superiority/human/community-programs.pdf" },
          { title: ["القوافل"], count: 2, pdf: "/uploads/superiority/human/caravans.pdf" },
          { title: ["استشارات وخدمات مجتمعية"], count: 1, pdf: "/uploads/superiority/human/consultations.pdf" },
          { title: ["الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني"], count: 1, pdf: "/uploads/superiority/human/charitable.pdf" },
          { title: ["مشاركة في أعمال إنشائية"], count: 1, pdf: "/uploads/superiority/human/public-service.pdf" },
          { title: ["المشاركة في أعمال الجودة"], count: 1, pdf: "/uploads/superiority/human/quality.pdf" },
          { title: ["مدير وحدة الجودة بالكلية"], count: 1, pdf: "/uploads/superiority/human/quality-director.pdf" },
          { title: ["رئيس معيار"], count: 1, pdf: "/uploads/superiority/human/quality-chair.pdf" },
          { title: ["عضو بأحد المعايير"], count: 2, pdf: "/uploads/superiority/human/quality-member.pdf" },
          { title: ["الأنشطة الجامعية"], count: 3, pdf: "/uploads/superiority/human/university-activities.pdf" },
          { title: ["عضوية لجان ترقيات"], count: 2, pdf: "/uploads/superiority/human/promotion-committee.pdf" },
        ],
        administrativePositions: [
          { title: ["رئيس قسم"], pdf: "/uploads/superiority/human/admin-dept-head.pdf" },
          { title: ["عميد كلية"], pdf: "/uploads/superiority/human/admin-dean.pdf" },
        ],
      },
    });

    console.log("Created Human application:", app._id);
    console.log("Reference code:", app.referenceCode);

    // Create fake Human evaluation
    const evalDoc = await Evaluation.create({
      awardId: AWARD_ID,
      applicantId: APPLICANT_ID,
      judgmentId: JUDGE_ID,
      application: app._id,
      evaluation: {
        councilApprovedResearchScore: 35,
        internationalResearchEvaluationScore: {
          total: 18,
          researchRoleScore: 3,
          publicationTierScore: 15,
        },
        scientificActivity: {
          awardsGrantsPatents: 5,
          scientificBodyMembership: 5,
          conferenceParticipation: 5,
          thesisSupervision: 5,
          combinedGroupScore: 5,
          publicationsScore: 3,
          reviewActivitiesScore: 1.5,
          translationWorksScore: 3,
          fundedResearchScore: 2.5,
          fundedResearchProjects: 2,
          studyPrograms: 2,
          nationalProjects: 3,
          caravansConsultations: 2,
          communityPrograms: 2,
          charitableAssociations: 2,
          publicServiceWorks: 2,
          qualityActivities: 10,
          universityActivities: 0,
          studentCommunityActivities: 4,
          administrativePositions: 12,
        },
        scientificActivityTotal: 40,
        finalScore: 85,
      },
      statusOfJudgment: "قيد المراجعة",
    });

    console.log("Created Human evaluation:", evalDoc._id);

    console.log("\n=== Summary ===");
    console.log("Application ID:", app._id);
    console.log("Evaluation ID:", evalDoc._id);
    console.log("Award ID:", AWARD_ID);
    console.log("Applicant ID:", APPLICANT_ID);
    console.log("Judge ID:", JUDGE_ID);

    await mongoose.disconnect();
    console.log("Done");
  } catch (err) {
    console.error("Error:", err.message);
    console.error(err.stack);
    process.exit(1);
  }
}

seedHumanTestData();