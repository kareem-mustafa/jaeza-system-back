"use strict";
// توليد استمارات PDF تجريبية للجوائز الإنسانية الثلاثة (من غير قاعدة بيانات):
// يبني HTML من نفس باني الصفوف المستخدم في الإنتاج ثم يحوّله PDF عبر Chrome.
// الاستخدام: node scripts/previewHumanPdf.js [appreciation|encouraging|superiority|all]

const fs = require("fs");
const path = require("path");

process.env.PDF_PREWARM = "0";

// درجات كاملة (كل بند عند سقفه) للتأكد إن الإجمالي يطلع 100
function buildAppreciationSample() {
  const cfg = require("../utils/appreciation/human/scoringConfig");
  return {
    evaluation: {
      councilApprovedResearchScore: cfg.limits.publishing,
      scientificActivity: {
        awardsGrantsPatents: 5,
        scientificBodyMembership: 5,
        conferenceParticipation: 5,
        thesisSupervision: 10,
        publishedWorks_reviewActivities_fundedResearch_bookTranslation: 10,
        total: 35,
      },
      communityActivities: {
        communityActivitiesSub: 20,
        administrativePositions: 5,
        total: 25,
      },
      finalScore: 100,
      notes: {},
    },
    app: {},
  };
}

function buildEncouragingSample() {
  const cfg = require("../utils/encouraging/human/scoringConfig");
  return {
    evaluation: {
      councilApprovedResearchScore: cfg.limits.publishing,
      internationalResearchEvaluationScore: {
        researchTypeScore: 12,
        researchRoleScore: 3,
        total: 15,
      },
      scientificActivity: {
        awardsGrantsPatents: 5,
        scientificBodyMembership: 5,
        conferenceParticipation: 10,
        publishedWorks_reviewActivities_thesisSupervision: 10,
        fundedResearch: 5,
        communityActivities: 5,
        total: 40,
      },
      finalScore: 100,
      notes: {},
    },
    app: {},
  };
}

function buildSuperioritySample() {
  const cfg = require("../utils/superiority/human/scoringConfig");
  return {
    evaluation: {
      councilApprovedResearchScore: cfg.limits.publishing,
      scientificActivity: {
        awardsGrantsPatents: 7,
        scientificBodyMembership: 7,
        conferenceParticipation: 7,
        thesisSupervision: 7,
        combinedGroupScore: 7,
        block6: 10,
        total: 45,
      },
      finalScore: 100,
      notes: {},
    },
    app: {},
  };
}

const TREES = {
  appreciation: {
    label: "التقديرية",
    evaluationPdf: require("../utils/appreciation/human/evaluationPdf"),
    sample: buildAppreciationSample(),
  },
  encouraging: {
    label: "التشجيعية",
    evaluationPdf: require("../utils/encouraging/human/evaluationPdf"),
    sample: buildEncouragingSample(),
  },
  superiority: {
    label: "التفوق",
    evaluationPdf: require("../utils/superiority/human/evaluationPdf"),
    sample: buildSuperioritySample(),
  },
};

const { renderPdfCached } = require("../utils/pdfRender");

const judgeFooter = {
  name: "محمد إسماعيل عبد الكريم",
  degree: "أستاذ غير متفرغ",
  nid: "28701012300552",
  phone: "+201001234567",
};

const selected = process.argv[2] && process.argv[2] !== "all"
  ? [process.argv[2]]
  : Object.keys(TREES);

(async () => {
  for (const key of selected) {
    const tree = TREES[key];
    if (!tree) throw new Error(`unknown award: ${key}`);
    const build = Object.values(tree.evaluationPdf).find(
      (fn) => typeof fn === "function" && /^build\w+HumanRows$/.test(fn.name),
    );
    const { rows, total } = build({ evaluation: tree.sample.evaluation, app: tree.sample.app });
    const html = tree.evaluationPdf.buildReportHtml({
      fontCss: "",
      reportTitle: `استمارة تقييم لنيل جائزة الجامعة ${tree.label} لعام (2025 - 2026)`,
      sectorLine: "العلوم الإنسانية والتربوية والتجارية",
      applicantName: "أحمد محمد عبد الله",
      referenceCode: "HTEST-0001",
      isSupervisor: false,
      judgesCount: 1,
      judgesInfo: [judgeFooter],
      judgeFooter,
      rows,
      total: { score: total, max: 100 },
      signatures: [],
    });
    const outDir = path.join(__dirname, "../generated-files", key, "human");
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, `preview-${key}.html`), html);
    const buffer = await renderPdfCached(html, false);
    fs.writeFileSync(path.join(outDir, `preview-${key}.pdf`), buffer);
    const totalRow = html.match(/<tr class="total">[\s\S]*?<\/tr>/);
    const cells = totalRow
      ? totalRow[0].replace(/<[^>]+>/g, "|").split("|").map((s) => s.trim()).filter(Boolean)
      : [];
    console.log(`[${key}] الإجمالي: ${cells.join(" | ")} — PDF: ${path.join(outDir, `preview-${key}.pdf`)} (${buffer.length} bytes)`);
  }
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
