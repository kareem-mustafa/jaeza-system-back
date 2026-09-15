/**
 * داتا وهمية مطابقة للشكل اللي الكنترولر بيقرأ منه بعد الـ populate.
 * استخدمها في التجربة بدل نتيجة findById().lean()
 */

const fakeApplication = {
  _id: "652f1a9b7c4d3e0012aa1101",
  type: "scientificPublishing",
  category: "internationalPublishing",

  awardId: {
    _id: "652f1a9b7c4d3e0012aa2201",
    title: "جائزة النشر الدولي - دورة 2025/2026",
  },

  // المتقدم (بعد populate)
  applicantId: {
    _id: "652f1a9b7c4d3e0012aa3301",
    fullName: "د. أحمد محمود عبد الرحمن",
    email: "ahmed.mahmoud@qena-univ.edu.eg",
  },

  // بيانات المتقدم التفصيلية (ده اللي الريبورت بيعتمد عليه فعليًا)
  applicantInfo: {
    fullNameAr: "د. أحمد محمود عبد الرحمن",
    name: "Ahmed Mahmoud Abdelrahman",
    nationalId: "29008151700123",
    faculty: "كلية العلوم",
    department: "قسم الكيمياء الحيوية",
  },

  // المحكّمين المعيّنين (بعد populate)
  judgmentIds: [
    {
      _id: "652f1a9b7c4d3e0012aa4401",
      name: "أ.د. منى إبراهيم السيد",
      fullName: "أ.د. منى إبراهيم السيد",
    },
    {
      _id: "652f1a9b7c4d3e0012aa4402",
      name: "أ.د. خالد فتحي عبد العال",
      fullName: "أ.د. خالد فتحي عبد العال",
    },
  ],

  // الأبحاث
  internationalResearchEvaluation: [
    {
      _id: "652f1a9b7c4d3e0012aa5501",
      title:
        "Green Synthesis of Silver Nanoparticles and Their Antibacterial Activity Against Multi-Drug Resistant Pathogens",
      authors: ["Ahmed M. Abdelrahman", "Sara K. Hassan", "John P. Miller"],
      paperLink: "https://doi.org/10.1016/j.jmst.2025.03.014",
      journal: "Journal of Materials Science & Technology",
      impactFactor: 11.2,
      publishYear: 2025,
      volume: 198,
      issue: 4,
      pagesFrom: 145,
      pagesTo: 159,
      isWos: true,
      wosQuartile: "Q1",
      isScopus: true,
      scopusQuartile: "Q1",
      status: "accepted",
      rejectionReason: null,
      financialDetails: {
        payment: {
          valueNumber: 25000,
          valueWords: "خمسة وعشرون ألف جنيه مصري لا غير",
          currency: "جنيه مصري",
          name: "أحمد محمود عبد الرحمن",
          receiptNumber: "INV-2026-000341",
          date: "2026-02-11T00:00:00.000Z",
        },
      },
    },
    {
      _id: "652f1a9b7c4d3e0012aa5502",
      title:
        "Machine Learning-Assisted Prediction of Enzyme Stability in Non-Aqueous Media",
      authors: ["Ahmed M. Abdelrahman", "Nadia R. Fouad"],
      paperLink: "https://doi.org/10.1021/acsomega.2025.09912",
      journal: "ACS Omega",
      impactFactor: 4.1,
      publishYear: 2025,
      volume: 10,
      issue: 12,
      pagesFrom: 8801,
      pagesTo: 8814,
      isWos: false,
      wosQuartile: null,
      isScopus: true,
      scopusQuartile: "Q2",
      status: "accepted",
      rejectionReason: null,
      financialDetails: {
        payment: {
          valueNumber: 15000,
          valueWords: "خمسة عشر ألف جنيه مصري لا غير",
          currency: "جنيه مصري",
          name: "أحمد محمود عبد الرحمن",
          receiptNumber: "INV-2026-000342",
          date: "2026-02-11T00:00:00.000Z",
        },
      },
    },
    {
      _id: "652f1a9b7c4d3e0012aa5503",
      title: "A Short Review on Local Herbal Extracts in Upper Egypt",
      authors: ["Ahmed M. Abdelrahman"],
      paperLink: "https://example-journal.org/articles/4417",
      journal: "Regional Journal of Applied Botany",
      impactFactor: null,
      publishYear: 2024,
      volume: 7,
      issue: 2,
      pagesFrom: 33,
      pagesTo: 40,
      isWos: false,
      isScopus: false,
      status: "rejected",
      rejectionReason:
        "المجلة غير مُدرجة ضمن قواعد بيانات WOS أو Scopus، ولا تنطبق عليها شروط الجائزة.",
      financialDetails: null,
    },
    {
      _id: "652f1a9b7c4d3e0012aa5504",
      title:
        "Thermal Degradation Kinetics of Bio-Based Polymer Blends: An Experimental Study",
      authors: ["Ahmed M. Abdelrahman", "Omar T. Selim", "Laura Bianchi"],
      paperLink: "https://doi.org/10.1002/app.2024.55127",
      journal: "Journal of Applied Polymer Science",
      impactFactor: 3.0,
      publishYear: 2024,
      volume: 141,
      issue: 30,
      pagesFrom: 1,
      pagesTo: 16,
      isWos: true,
      wosQuartile: "Q3",
      isScopus: true,
      scopusQuartile: "Q2",
      status: "rejected",
      rejectionReason: "تاريخ النشر خارج الفترة الزمنية المحددة لدورة الجائزة الحالية.",
      financialDetails: null,
    },
  ],
};

// نسخة فاضية لتجربة حالات "لا توجد أبحاث" و "لا يوجد محكّم"
const fakeApplicationEmpty = {
  ...fakeApplication,
  _id: "652f1a9b7c4d3e0012aa1102",
  judgmentIds: [],
  internationalResearchEvaluation: [],
};

module.exports = { fakeApplication, fakeApplicationEmpty };