"use strict";

/**
 * معاينة استمارات الـPDF الست ببيانات تجريبية — للتحقق البصري فقط.
 *
 * التشغيل: node scripts/previewAwardPdfs.js [مجلد-الإخراج]
 * ينتج لكل جائزة: <award>.pdf و<award>.png (صفحة أولى كاملة).
 */

const fs = require("fs");
const path = require("path");
const puppeteer = require("puppeteer");

const ROOT = path.join(__dirname, "..");
const OUT = process.argv[2] || "/tmp/pdf-preview";
const SUPERVISOR = process.env.SUPERVISOR === "1";
const HINTS = require("../config/awardHints");

const LOGO = (() => {
  try {
    const buf = fs.readFileSync(path.join(ROOT, "utils/assets/logo.png"));
    return `data:image/png;base64,${buf.toString("base64")}`;
  } catch {
    return "";
  }
})();

const AWARDS = [
  {
    id: "appreciation-general",
    module: "utils/appreciation/general/pdf",
    builder: "buildAppreciationGeneralRows",
    prize: "جائزة الجامعة التقديرية",
    field: "العلوم (علوم اساسية وهندسية - علوم زراعية وبيطرية - علوم طبية)",
    hints: ["appreciation", "general"],
  },
  {
    id: "appreciation-human",
    module: "utils/appreciation/human/pdf",
    builder: "buildAppreciationHumanRows",
    prize: "جائزة الجامعة التقديرية",
    field: "العلوم الإنسانية والتربوية والتجارية",
    hints: ["appreciation", "human"],
  },
  {
    id: "encouraging-general",
    module: "utils/encouraging/general/pdf",
    builder: "buildEncouragingGeneralRows",
    prize: "جائزة الجامعة التشجيعية",
    field: "العلوم (علوم اساسية وهندسية - علوم زراعية وبيطرية - علوم طبية)",
    hints: ["encouraging", "general"],
  },
  {
    id: "encouraging-human",
    module: "utils/encouraging/human/pdf",
    builder: "buildEncouragingHumanRows",
    prize: "جائزة الجامعة التشجيعية",
    field: "العلوم الإنسانية والتربوية والتجارية",
    hints: ["encouraging", "human"],
  },
  {
    id: "superiority-general",
    module: "utils/superiority/general/pdf",
    builder: "buildSuperiorityGeneralRows",
    prize: "جائزة الجامعة للتفوق",
    field: "العلوم (علوم اساسية وهندسية - علوم زراعية وبيطرية - علوم طبية)",
    hints: ["superiority", "general"],
  },
  {
    id: "superiority-human",
    module: "utils/superiority/human/pdf",
    builder: "buildSuperiorityHumanRows",
    prize: "جائزة الجامعة للتفوق",
    field: "العلوم الإنسانية والتربوية والتجارية",
    hints: ["superiority", "human"],
  },
];

const setPath = (target, dotted, value) => {
  const parts = dotted.split(".");
  let node = target;
  parts.forEach((part, index) => {
    if (index === parts.length - 1) node[part] = value;
    else {
      node[part] = node[part] || {};
      node = node[part];
    }
  });
};

const buildEvaluation = (prize, sector) => {
  const cfg = HINTS.forKey(prize, sector);
  const evaluation = { notes: {} };
  for (const item of cfg.allItems()) {
    const path = item.path;
    if (!path) continue;
    const max = Number(item.max);
    if (!Number.isFinite(max)) continue;
    const value = Math.round(max * 0.7 * 2) / 2;
    if (/Research/.test(String(item.key)) && item.key !== "councilApprovedResearchScore" && item.key !== "internationalResearchScore") {
      continue; // درجات الأبحاث تُبنى من صفوف الأبحاث أدناه
    }
    setPath(evaluation, path, value);
    evaluation.notes[path] = `ملاحظة المحكّم على ${item.label || item.key}`;
  }
  return evaluation;
};

// بنود نشاط بعناصر فرعية مكتوبة، كل عنصر بعدده وملفه — للتحقق البصري فقط.
const item = (count) => ({ active: true, count, file: "/tmp/preview-proof.pdf" });
const buildActivityFixture = () => ({
  awardsGrantsPatents: {
    isGlobal: { active: true, award: item(2), grants: item(1), patents: item(1) },
    isRegional: { active: true, award: item(1), grants: item(1) },
    isLocal: { active: true, award: item(3) },
  },
  scientificBodyMembership: {
    isInternational: item(2),
    isSpecial: item(1),
    isLocal: item(1),
  },
  conferenceParticipation: {
    isInternationalConference: item(3),
    isLocalConference: item(2),
    isOrganizing: item(1),
    isParticipatingConference: item(1),
    isInternationalArtsExhibition: item(1),
    isLocalArtsExhibition: item(1),
  },
  thesisSupervision: { isSupervised: item(4) },
  reviewActivities: {
    isInternational: item(2),
    isLocal: item(1),
    isThesis: item(3),
    isBook: item(1),
    isPromotionCommittee: item(1),
  },
  fundedResearch: {
    isMain: item(1),
    isParticipant: item(1),
    isUni: item(1),
    isCenterOrLab: item(1),
  },
  academicActivities: {
    thesisSupervision: { isSupervised: item(2) },
    reviewActivities: {
      isInternational: item(1),
      isThesis: item(1),
      isBook: item(1),
      isPromotionCommittee: item(1),
    },
    bookTranslations: [
      { title: "تحقيق كتاب المنطق للفارابي", file: "/tmp/preview-proof.pdf" },
      { title: "ترجمة مدخل إلى فلسفة العلوم", file: "/tmp/preview-proof.pdf" },
    ],
  },
});

const app = {
  referenceCode: "SP-2026-0042",
  applicantInfo: {
    fullName: "أ.د. محمد أحمد عبد الله",
    NID: "29001011234567",
    college: { title: "كلية العلوم" },
    department: { title: "قسم الفيزياء" },
  },
  councilApprovedResearch: [
    { _id: "res-c1", researchTitle: "أثر المعالجة الحرارية على الخصائص البصرية لأغشية أكسيد الزنك" },
    { _id: "res-c2", researchTitle: "نموذج رياضي لانتقال الحرارة في المواد النانوية" },
  ],
  internationalResearchEvaluation: [
    {
      _id: "res-i1",
      researchTitle: "Synthesis and optical characterization of ZnO thin films",
      researcherRole: "مراسل",
    },
  ],
  scientificActivity: buildActivityFixture(),
};

// دور الباحث لكل جائزة بقيمتها هي (العام بالإنجليزية، الإنساني بالعربية).
const ROLE_BY_AWARD = {
  "appreciation-general": "corresponding_author",
  "appreciation-human": "مراسل",
  "encouraging-general": "corresponding_author",
  "encouraging-human": "مراسل",
  "superiority-general": "corresponding_author",
  "superiority-human": "مراسل",
};

const buildRows = (award) => {
  const mod = require(path.join(ROOT, award.module));
  const [prize, sector] = award.hints;
  const evaluation = buildEvaluation(prize, sector);
  const appForAward = {
    ...app,
    internationalResearchEvaluation: app.internationalResearchEvaluation.map(
      (entry) => ({ ...entry, researcherRole: ROLE_BY_AWARD[award.id] || entry.researcherRole }),
    ),
  };

  evaluation.councilApprovedResearchScore = 16;
  evaluation.internationalResearchScore = 30;
  evaluation.internationalResearchEvaluationScore = evaluation.internationalResearchEvaluationScore || {};
  evaluation.internationalResearchEvaluationScore.total = 28;
  evaluation.councilApproved = [
    { researchId: "res-c1", researchScore: 4, note: "بحث مقيم في مجلة متخصصة، مؤشر المجلة 0.8." },
    { researchId: "res-c2", researchScore: 3.5 },
  ];
  evaluation.researchScores = [
    {
      researchId: "res-i1",
      researchScore: SUPERVISOR ? 4.5 : 5,
      researcherRoleScore: SUPERVISOR ? 1.5 : 1,
      note: "البحث منشور في Q1 ودور الباحث مراسل.",
      researcherRoleNote: "أرفق ما يثبت دور المراسل.",
    },
  ];
  evaluation.scientificActivity = evaluation.scientificActivity || {};
  evaluation.scientificActivity.total =
    Object.entries(evaluation.scientificActivity)
      .filter(([k]) => k !== "total")
      .reduce((sum, [, v]) => sum + (typeof v === "number" ? v : 0), 0);
  evaluation.communityActivities = evaluation.communityActivities || {};
  evaluation.communityActivities.total =
    Object.entries(evaluation.communityActivities)
      .filter(([k]) => k !== "total")
      .reduce((sum, [, v]) => sum + (typeof v === "number" ? v : 0), 0);
  evaluation.finalScore = 78.5;

  const built = mod[award.builder]({ evaluation, app: appForAward, maxOf: () => undefined });
  const rows = built.rows;
  return { mod, rows, total: { score: built.total ?? evaluation.finalScore, max: 100 } };
};

const render = async (award, fontCss) => {
  const { mod, rows, total } = buildRows(award);
  const html = mod.buildReportHtml({
    fontCss,
    logo: LOGO,
    universityName: "جامعة قنا",
    departmentName: "إدارة الدراسات العليا والبحوث",
    reportTitle: `استمارة تقييم لنيل ${award.prize} لعام (2026)`,
    fieldLine: `في مجال: ${award.field}`,
    cycleLine: "",
    dateLine: "التاريخ: 17 ديسمبر 2026",
    applicantName: "أ.د. محمد أحمد عبد الله",
    referenceCode: app.referenceCode,
    college: "كلية العلوم",
    department: "قسم الفيزياء",
    nid: "29001011234567",
    isSupervisor: SUPERVISOR,
    judgesCount: SUPERVISOR ? 2 : 1,
    judgesInfo: SUPERVISOR
      ? []
      : [
          {
            name: "د/ أحمد محمود السيد",
            signature: "",
            specialization: "أستاذ الفيزياء",
            nid: "28501010123456",
            phone: "01000000000",
          },
        ],
    rows,
    total,
    signatures: SUPERVISOR
      ? [{ name: "محمد أحمد عبد الله", title: "توقيع رئيس اللجنة" }]
      : [{ name: "أحمد محمود السيد", title: "توقيع المحكّم" }],
  });

  const buffer = await mod.renderPdf(html, false);
  const suffix = SUPERVISOR ? "-supervisor" : "";
  fs.writeFileSync(path.join(OUT, `${award.id}${suffix}.pdf`), buffer);
  fs.writeFileSync(path.join(OUT, `${award.id}${suffix}.html`), html);
  return rows.length;
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const fontCss = await require(path.join(ROOT, "utils/appreciation/general/pdf")).loadFontCss();
  console.log(`font css: ${fontCss ? `${fontCss.length} bytes` : "missing (remote links)"}`);
  const only = String(process.env.ONLY || "").trim();
  for (const award of AWARDS.filter((a) => !only || a.id === only)) {
    const count = await render(award, fontCss);
    console.log(`rendered ${award.id}: ${count} rows`);
  }
  console.log(`output: ${OUT}`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
