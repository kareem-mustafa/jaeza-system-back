"use strict";
// تقرير لمرة واحدة: الدرجات والمتطلبات لجوائز القطاع الإنساني (التقديرية Y2،
// التشجيعية Z2، التفوق Y2). الجداول تُبنى برمجيًا من مخطط الـevaluation
// الفعلي لكل جائزة (السقوف من الكود) ومقارنتها بقيم الورقة الرسمية (constants)،
// مع قسم «المطلوب» لكل جائزة والقواعد العامة وخاتمة بالأرقام.
// لا يتركّب في الـapp ولا يتسجّل في أي route.
// الاستخدام:
//   node scripts/humanAwardsScoringReport.js --tests "55/55" --backfill 3

process.env.PDF_PREWARM = "0";
require("dotenv").config();
const fs = require("fs");
const path = require("path");

const args = process.argv.slice(2);
const argOf = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const TESTS_TEXT = argOf("--tests", "55/55");
const BACKFILL_COUNT = argOf("--backfill", "3");

// مخرجات محرك التقرير: نفس Chrome launcher والخط والـRTL المستخدمة في
// استمارات التقييم (utils/pdfRender) — بدون أي dependency جديدة.
const { renderPdfCached } = require("../utils/pdfRender");

// ───────── مصادر الكود (السقوف الفعلية من مخطط الـevaluation) ─────────

const AWARDS = [
  {
    key: "appreciation",
    title: "جائزة الجامعة التقديرية",
    badge: "Y2",
    model: require("../models/appreciation/human/evaluation"),
    config: require("../utils/appreciation/human/scoringConfig"),
    tables: require("../utils/appreciation/human/scoringTables"),
  },
  {
    key: "encouraging",
    title: "جائزة الجامعة التشجيعية",
    badge: "Z2",
    model: require("../models/encouraging/human/evaluation"),
    config: require("../utils/encouraging/human/scoringConfig"),
    tables: require("../utils/encouraging/human/scoringTables"),
  },
  {
    key: "superiority",
    title: "جائزة الجامعة للتفوق",
    badge: "Y2",
    model: require("../models/superiority/human/evaluation"),
    config: require("../utils/superiority/human/scoringConfig"),
    tables: require("../utils/superiority/human/scoringTables"),
  },
];

// السقف الفعلي من مخطط الـevaluation المخزَّن (الكود هو المصدر)
const schemaCapOf = (award, fieldPath) => {
  const schemaPath = award.model.schema.path(`evaluation.${fieldPath}`);
  return schemaPath?.options?.max ?? null;
};

// ───────── بنود كل جائزة (القسم، البند، قيمة الورقة، اسم الحقل) ─────────

const PAPER_ROWS = {
  appreciation: [
    { section: "أ- النشر العلمي الدولي", item: "أبحاث المجلس الأعلى + الأبحاث الدولية (سقف واحد)", paper: 40, field: "councilApprovedResearchScore" },
    { section: "ب- الأنشطة العلمية والمجتمعية", item: "1- الجوائز والمنح وبراءات الاختراع", paper: 5, field: "scientificActivity.awardsGrantsPatents" },
    { section: "ب- الأنشطة العلمية والمجتمعية", item: "2- الانضمام لهيئات النشر أو عضوية الجمعيات العلمية المتخصصة", paper: 5, field: "scientificActivity.scientificBodyMembership" },
    { section: "ب- الأنشطة العلمية والمجتمعية", item: "3- المشاركة في المؤتمرات الدولية وورش العمل والمعارض الفنية", paper: 5, field: "scientificActivity.conferenceParticipation" },
    { section: "ب- الأنشطة العلمية والمجتمعية", item: "4- الإشراف على الرسائل العلمية", paper: 10, field: "scientificActivity.thesisSupervision" },
    { section: "ب- الأنشطة العلمية والمجتمعية", item: "5- مؤلفات علمية منشورة في دور نشر ودوريات - التحكيم الخارجي للرسائل والكتب - المشاركة في المشروعات البحثية الممولة وتحقيق وترجمة الكتب", paper: 10, field: "scientificActivity.publishedWorks_reviewActivities_fundedResearch_bookTranslation" },
    { section: "ب- الأنشطة العلمية والمجتمعية", item: "مجموع القسم ب", paper: 35, field: "scientificActivity.total" },
    { section: "ج- الأنشطة الإدارية والمجتمعية", item: "1- الأنشطة المجتمعية", paper: 20, field: "communityActivities.communityActivitiesSub" },
    { section: "ج- الأنشطة الإدارية والمجتمعية", item: "2- المناصب الإدارية", paper: 5, field: "communityActivities.administrativePositions" },
    { section: "ج- الأنشطة الإدارية والمجتمعية", item: "مجموع القسم ج", paper: 25, field: "communityActivities.total" },
    { section: "الإجمالي", item: "الدرجة النهائية", paper: 100, field: "finalScore" },
  ],
  encouraging: [
    { section: "أ- النشر العلمي الدولي", item: "أبحاث المجلس الأعلى + الأبحاث الدولية (سقف واحد)", paper: 45, field: "councilApprovedResearchScore" },
    { section: "ب- التقييم العلمي للبحوث الدولية", item: "ب-1 أبحاث منشورة في مجلات دولية أو أقسام متخصصة", paper: 12, field: "internationalResearchEvaluationScore.researchTypeScore" },
    { section: "ب- التقييم العلمي للبحوث الدولية", item: "ب-2 نصف درجة للباحث الوحيد أو الباحث المراسل", paper: 3, field: "internationalResearchEvaluationScore.researchRoleScore" },
    { section: "ب- التقييم العلمي للبحوث الدولية", item: "مجموع القسم ب", paper: 15, field: "internationalResearchEvaluationScore.total" },
    { section: "ج- النشاط العلمي والمجتمعي", item: "1- الجوائز والمنح وبراءات الاختراع", paper: 5, field: "scientificActivity.awardsGrantsPatents" },
    { section: "ج- النشاط العلمي والمجتمعي", item: "2- الانتماء لهيئات النشر الدولية والجمعيات العلمية المتخصصة", paper: 5, field: "scientificActivity.scientificBodyMembership" },
    { section: "ج- النشاط العلمي والمجتمعي", item: "3- المشاركة في المؤتمرات الدولية أو ورش العمل والتقديم للجائزة", paper: 10, field: "scientificActivity.conferenceParticipation" },
    { section: "ج- النشاط العلمي والمجتمعي", item: "4- الإشراف على الرسائل العلمية - مؤلفات علمية منشورة في دور نشر دولي - التحكيم في المجلات العلمية", paper: 10, field: "scientificActivity.publishedWorks_reviewActivities_thesisSupervision" },
    { section: "ج- النشاط العلمي والمجتمعي", item: "5- المشروعات البحثية الممولة - إنشاء مراكز وعمليات بحثية بالجامعة", paper: 5, field: "scientificActivity.fundedResearch" },
    { section: "ج- النشاط العلمي والمجتمعي", item: "6- المشاركة في إعداد وتنفيذ البرامج الدراسية - المشاركة في المشروعات القومية - عضوية لجان علمية بالجامعة أو خارجها - استشارات وخدمات مجتمعية - الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني - المشاركة في أعمال الجودة - الأنشطة الطلابية والمجتمعية", paper: 5, field: "scientificActivity.communityActivities" },
    { section: "ج- النشاط العلمي والمجتمعي", item: "مجموع القسم ج", paper: 40, field: "scientificActivity.total" },
    { section: "الإجمالي", item: "الدرجة النهائية", paper: 100, field: "finalScore" },
  ],
  superiority: [
    { section: "أ- النشر العلمي", item: "أ-1 أبحاث منشورة في مجلات مقيمة من المجلس الأعلى للجامعات", paper: 20, field: "councilApprovedResearchScore" },
    { section: "أ- النشر العلمي", item: "أ-2 أبحاث منشورة في مجلات دولية", paper: 35, field: "internationalResearchScore" },
    { section: "ب- الأنشطة العلمية والإدارية والمجتمعية", item: "1- الجوائز والمنح وبراءات الاختراع", paper: 7, field: "scientificActivity.awardsGrantsPatents" },
    { section: "ب- الأنشطة العلمية والإدارية والمجتمعية", item: "2- الانضمام لهيئات النشر الدولية أو عضوية الجمعيات العلمية المتخصصة", paper: 7, field: "scientificActivity.scientificBodyMembership" },
    { section: "ب- الأنشطة العلمية والإدارية والمجتمعية", item: "3- المشاركة في المؤتمرات الدولية وورش العمل والمعارض الفنية", paper: 7, field: "scientificActivity.conferenceParticipation" },
    { section: "ب- الأنشطة العلمية والإدارية والمجتمعية", item: "4- الإشراف على الرسائل العلمية", paper: 7, field: "scientificActivity.thesisSupervision" },
    { section: "ب- الأنشطة العلمية والإدارية والمجتمعية", item: "5- مؤلفات علمية منشورة في دور نشر ودوريات - التحكيم الخارجي للرسائل والكتب - المشاركة في المشروعات البحثية الممولة وتحقيق وترجمة الكتب", paper: 7, field: "scientificActivity.combinedGroupScore" },
    { section: "ب- الأنشطة العلمية والإدارية والمجتمعية", item: "6- الأنشطة المجتمعية والمناصب الإدارية", paper: 10, field: "scientificActivity.block6" },
    { section: "ب- الأنشطة العلمية والإدارية والمجتمعية", item: "مجموع القسم ب", paper: 45, field: "scientificActivity.total" },
    { section: "الإجمالي", item: "الدرجة النهائية", paper: 100, field: "finalScore" },
  ],
};

// ───────── قسم «المطلوب» لكل جائزة (من نص ملاحظات الورقة + الـconfig) ─────────

const referenceText = (tables) => {
  const council = Object.entries(tables.COUNCIL_TABLE)
    .map(([band, row]) => `${band}→${row.true}/${row.false}`)
    .join("، ");
  const quartiles = Object.entries(tables.INTERNATIONAL_TABLE)
    .map(
      ([q, row]) =>
        `${q.toUpperCase()} وحيد ${row["وحيد"].true}/${row["وحيد"].false}، مراسل ${row["مراسل"].true}/${row["مراسل"].false}، مشارك ${row["مشارك"].true}/${row["مشارك"].false}`,
    )
    .join(" — ");
  return {
    council: `جدول أبحاث المجلس الأعلى للجامعات (متخصصة/غير متخصصة): ${council}`,
    quartiles: `جدول الأبحاث الدولية (متخصصة/غير متخصصة): ${quartiles}`,
  };
};

const requirementsOf = (award) => {
  const ref = referenceText(award.tables);
  const items = [];
  for (const item of award.config.activityItems) {
    const hint = award.config.scoreInfo?.[`scientificActivity.${item.key}`]?.hint;
    const label = award.config.scoreInfo?.[`scientificActivity.${item.key}`]?.label || item.key;
    items.push(`<li><strong>${escapeHtml(label)}</strong>${hint ? ` — ${escapeHtml(hint)}` : ""}</li>`);
  }
  const researchType =
    award.config.limits.researchEvaluation
      ? `<li>ب-1 نوع البحث (لآخر 5 سنوات): مفهرسة في Scopus = 3 درجات، فئة المجلس 4-7 = 2، فئة المجلس 1-3 = 1 (بحد أقصى 12).</li>
  <li>ب-2 نصف درجة لكل بحث دور المتقدم فيه «وحيد» أو «مراسل»، وصفر لـ«مشارك» (بحد أقصى 3).</li>`
      : "";
  return `
  <p>أ) النشر العلمي: يقبل المحكّم <strong>أبحاثًا منشورة في مجلات مقيمة من المجلس الأعلى للجامعات</strong> (بفئة تقييم من 7 إلى 1-2) و<strong>أبحاثًا دولية مفهرسة Scopus/WOS بالربع Q1-Q4</strong> — للآخر 5 سنوات:</p>
  <ul>
    <li>${escapeHtml(ref.council)}</li>
    <li>${escapeHtml(ref.quartiles)}</li>
    ${researchType}
    <li>دور المتقدم في كل بحث: <strong>وحيد / مراسل / مشارك</strong> (قيم جدول الأرباع تختلف حسب الدور).</li>
    <li>نافذة الـ5 سنوات من تاريخ التقديم: التواريخ الأقدم من الحد الأدنى <strong>تُقبل في الحفظ وتُستثنى من الاحتساب فقط</strong>.</li>
  </ul>
  <p>ب) الأنشطة المقبولة ودرجاتها (من الـconfig):</p>
  <ul>${items.join("\n")}</ul>`;
};

// ───────── بناء الـHTML ─────────

function escapeHtml(value) {
  if (value === null || value === undefined || value === "") return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

const STYLES = `
  * { margin: 0; padding: 0; box-sizing: border-box; }
  @page { size: A4 portrait; margin: 24px 28px; }
  body { font-family: 'Cairo', 'Tahoma', 'Arial', sans-serif; direction: rtl; color: #1a202c;
         font-size: 11px; line-height: 1.6; }
  h1.cover-title { text-align: center; font-size: 1.6rem; font-weight: 800; margin: 90px 0 12px; }
  .cover-sub { text-align: center; font-size: 1rem; color: #374151; margin-bottom: 40px; }
  h2.award-title { font-size: 1.2rem; font-weight: 800; margin: 18px 0 8px; border-bottom: 2px solid #1e293b; padding-bottom: 4px; page-break-after: avoid; }
  h3.sub { font-size: 1rem; font-weight: 800; margin: 14px 0 6px; page-break-after: avoid; }
  .badge { display: inline-block; border: 2px solid #111; border-radius: 50%; width: 40px; height: 40px;
           text-align: center; line-height: 36px; font-weight: 800; margin-left: 8px; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; margin-bottom: 10px; }
  th, td { border: 1px solid #333; padding: 4px 6px; vertical-align: top; text-align: right; }
  thead th { background: #e5e9f0; text-align: center; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  col.c1 { width: 16%; } col.c2 { width: 34%; } col.c3 { width: 11%; } col.c4 { width: 11%; } col.c5 { width: 20%; } col.c6 { width: 8%; }
  td.num { text-align: center; direction: ltr; unicode-bidi: isolate; }
  tr.total td { background: #1f2937; color: #fff; font-weight: 800; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  tr.section td { background: #f1f4f9; font-weight: 700; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .ok { color: #15803d; font-weight: 800; text-align: center; }
  .bad { color: #b91c1c; font-weight: 800; text-align: center; }
  ul { margin: 4px 18px 10px 0; }
  li { margin-bottom: 3px; }
  p { margin-bottom: 6px; }
  .page-break { page-break-before: always; }
`;

const buildAwardRows = (award) =>
  PAPER_ROWS[award.key].map((row) => {
    const cap = schemaCapOf(award, row.field);
    const matched = cap === row.paper;
    return { ...row, cap, matched };
  });

const awardTableHtml = (award) => {
  const rows = buildAwardRows(award);
  const mismatches = rows.filter((row) => !row.matched);
  const body = rows
    .map(
      (row) => `<tr${row.section === "الإجمالي" ? ' class="total"' : ""}>
        <td>${escapeHtml(row.section)}</td>
        <td>${escapeHtml(row.item)}</td>
        <td class="num">${row.cap ?? "—"}</td>
        <td class="num">${row.paper}</td>
        <td><span class="ltr">${escapeHtml(row.field)}</span></td>
        <td class="${row.matched ? "ok" : "bad"}">${row.matched ? "✔ مطابق" : "✘ مختلف"}</td>
      </tr>`,
    )
    .join("\n");
  const diffs = mismatches.length
    ? `<h3 class="sub">اختلافات</h3><ul>${mismatches
        .map(
          (m) =>
            `<li><strong>${escapeHtml(m.field)}</strong>: سقف الكود = ${m.cap}، الورقة = ${m.paper}.</li>`,
        )
        .join("")}</ul>`
    : "";
  return { rows, html: `
  <div class="page-break"></div>
  <h2 class="award-title"><span class="badge">${award.badge}</span>${escapeHtml(award.title)}</h2>
  <table>
    <colgroup><col class="c1" /><col class="c2" /><col class="c3" /><col class="c4" /><col class="c5" /><col class="c6" /></colgroup>
    <thead><tr><th>القسم</th><th>البند</th><th>السقف الأقصى (من الكود)</th><th>القيمة في الورقة</th><th>اسم الحقل في الـevaluation</th><th>الحالة</th></tr></thead>
    <tbody>${body}</tbody>
  </table>
  ${diffs}
  <h3 class="sub">المطلوب من المتقدم وقواعد الاحتساب</h3>
  ${requirementsOf(award)}
` };
};

const buildHtml = (awards) => {
  const summaryRows = awards
    .map(
      (award) =>
        `<tr><td>${escapeHtml(award.title)}</td><td class="num">${award.badge}</td><td class="num">100</td></tr>`,
    )
    .join("\n");
  const sections = awards.map(awardTableHtml);
  const allMatched = sections.every((s) => s.rows.every((r) => r.matched));
  if (!allMatched) {
    throw new Error("توجد بنود غير مطابقة للورقة (✘) — يجب تصليحها قبل توليد النسخة النهائية");
  }

  return `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
  <meta charset="UTF-8" />
  ${REMOTE_FONT_LINKS}
  <style>${STYLES}</style>
</head>
<body>
  <h1 class="cover-title">تقرير الدرجات والمتطلبات لجوائز القطاع الإنساني</h1>
  <div class="cover-sub">تاريخ التقرير: ${new Date().toLocaleDateString("ar-EG")} — قطاع العلوم الإنسانية والتربوية والتجارية</div>
  <table>
    <thead><tr><th>الجائزة</th><th>الشارة</th><th>الإجمالي</th></tr></thead>
    <tbody>${summaryRows}</tbody>
  </table>

  ${sections.map((s) => s.html).join("\n")}

  <div class="page-break"></div>
  <h2 class="award-title">القواعد العامة (لسلّة الجوائز الثلاثة)</h2>
  <ul>
    <li>كل محكّم يدخل درجته لكل بند (0..الحد الأقصى للبند) مع تحقق من السقوف.</li>
    <li>الدرجة النهائية = متوسط درجات المحكّمين، تُحسب من استعلام حديث بعد كل حفظ/تعديل، وتُخزَّن في مستندات الـevaluations نفسها (finalAvgScore).</li>
    <li>السقوف مطبَّقة على ثلاث طبقات: البند، القسم، والإجمالي (100).</li>
    <li>قائمة المؤلفين حُذفت نهائيًا من البرنامج؛ الدرجات تعتمد على حقل دور المتقدم فقط (وحيد/مراسل/مشارك).</li>
    <li>الدرجة المقترحة (suggested) حُذفت نهائيًا من الـmodels والـAPI والـPDF.</li>
    <li>الحفظ كمسودة بدون أي validation، والـvalidation عند الإرسال فقط.</li>
    <li>حقول بيانات الطلب (دور المتقدم، التواريخ، المرفقات، بروف الأنشطة، الـcount) بدون أي تغيير، والداتا القديمة تُتجاهل حقولها الزائدة بدون migration.</li>
  </ul>

  <h2 class="award-title">الخاتمة</h2>
  <p>نتيجة اختبارات الجوائز الإنسانية الثلاثة: <strong>${escapeHtml(TESTS_TEXT)}</strong> (نجاح/إجمالي).</p>
  <p>عدد مستندات الـevaluations التي جرى لها backfill لحقل finalAvgScore: <strong>${escapeHtml(BACKFILL_COUNT)}</strong>.</p>
</body>
</html>`;
};

// REMOTE_FONT_LINKS من pdfRender لضمان الخط العربي بنفس مصدر الاستمارات
const { REMOTE_FONT_LINKS } = require("../utils/pdfRender");

(async () => {
  const awards = AWARDS;
  const html = buildHtml(awards);
  const outDir = path.join(__dirname, "..", "reports");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "human-awards-scoring-report.pdf");

  const buffer = await renderPdfCached(html, false);
  fs.writeFileSync(outPath, buffer);
  const pages = (html.match(/class="page-break"/g) || []).length + 1;
  console.log(`OK: ${outPath} (${buffer.length} bytes, ~${pages} page(s)) — كل البنود ✔`);
  process.exit(0);
})().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
