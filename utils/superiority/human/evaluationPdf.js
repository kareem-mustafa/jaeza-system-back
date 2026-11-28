"use strict";

// استمارة تقييم جائزة التفوق — قطاع العلوم الإنسانية والتربوية والتجارية -> PDF
// نسخة الجائزة الخاصة: العنوان والسنة من بيانات الجائزة + HTML builder + الكاش وepoch.
// المتصفح والخط وعرض PDF في البنية المشتركة (utils/pdfRender.js) — لا تعرف أي جائزة.

const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const { GLOBAL_ERRORS } = require("../../../errors/superiority/human");

const Report = require("../../../models/global/Report");
const { applicantPopulate, judgePopulate } = require("./academicRefs");
const { safeUnlink } = require("./files");
const { STATUS } = require("./applicationStatus");
const {
  loadFontCss,
  REMOTE_FONT_LINKS,
  renderPdfCached,
  PAGE_W,
  PAGE_H,
} = require("./pdfRender");

const PROJECT_ROOT = path.join(__dirname, "../../../");
const EMPTY = "—";

// إصدار تصميم الاستمارة: أي PDF اتولّد قبل هذا التاريخ بيتولّد من جديد بالكود الحالي
// (الملف المتخزن كان بيرجع زي ما هو لأن الكاش بيقارن وقت تعديل البيانات بس).
// عند أي تغيير في شكل الاستمارة يُرفع هذا التاريخ.
const REPORT_LAYOUT_EPOCH = Date.parse("2026-11-27T00:00:00Z") || 0;

// ───────── الإعدادات ─────────

const PRIZES = {
  "جائزة الجامعة للتفوق": { key: "Superiority", short: "التفوق" },
};

const SECTOR = "Human";
const OUTPUT_DIR = "generated-files/superiority/human";

const JUDGE_SIGNATURE_TITLE = "توقيع المحكّم";
const HEAD_SIGNATURE_TITLE = "توقيع رئيس اللجنة";
const CATEGORY_TITLE = "العلوم الإنسانية والتربوية والتجارية";
const PRIZE_KEY = "Superiority";

const REPLACED_STATUS = "مستبدل";
const SUPERVISOR_ROLES = ["supervisor", "admin"];

const modelName = (kind) => `Superiority${kind}HumanSector`;
const tryModel = (name) => mongoose.models[name] || null;

// المفتاح = آخر جزء من مسار الدرجة
const LABELS = {
  hindexScore: "عدد H-index",
  citationsScore: "معدل عدد الاستشهادات Citations",
  researchRoleScore: "دور الباحث (باحث أول / باحث مراسل)",
  quartileScore: "تصنيف المجلة (Quartile)",
  publicationTierScore: "مستوى النشر الدولي",
  awardsGrantsPatents: "الجوائز والمنح وبراءات الاختراع",
  scientificBodyMembership: "عضوية الهيئات العلمية",
  conferenceParticipation: "المشاركة في المؤتمرات والمعارض",
  thesisSupervision: "الإشراف على الرسائل العلمية",
  publishedWorks: "المؤلفات العلمية المنشورة",
  reviewActivities: "التحكيم العلمي",
  fundedResearch: "الأبحاث الممولة",
  academicActivities: "الأنشطة الأكاديمية (إشراف / مؤلفات / تحكيم)",
  communityActivities: "الأنشطة المجتمعية",
  communityActivitySub: "الأنشطة المجتمعية",
  communityActivitiesSub: "الأنشطة المجتمعية",
  administrativePositions: "المناصب الإدارية",
  combinedGroupScore: "المجموعة المجمعة (المؤلفات + التحكيم + الترجمة + المشروعات)",
  publicationsScore: "المؤلفات العلمية",
  reviewActivitiesScore: "أنشطة التحكيم",
  translationWorksScore: "تحقيق وترجمة كتب",
  fundedResearchScore: "المشروعات البحثية الممولة",
  fundedResearchProjects: "المشروعات البحثية الممولة",
  studyPrograms: "إعداد وتنفيذ البرامج الدراسية",
  nationalProjects: "المشاريع القومية",
  caravansConsultations: "القوافل / الاستشارات / الخدمات",
  communityPrograms: "برامج ذات مردود مجتمعي",
  charitableAssociations: "الجمعيات الخيرية / المنظمات المدنية",
  publicServiceWorks: "أعمال الخدمة العامة",
  qualityActivities: "أعمال الجودة",
  universityActivities: "الأنشطة الجامعية",
  studentCommunityActivities: "الأنشطة الطلابية والمجتمعية",
  publishedWorks_reviewActivities_fundedResearch_bookTranslation:
    "المؤلفات والتحكيم والأبحاث الممولة وترجمة الكتب",
  publishedWorks_reviewActivities_thesisSupervision: "المؤلفات والتحكيم والإشراف على الرسائل",
};


// ───────── عمود "ملاحظات" — ملاحظات المحكّم فقط (بدون الملاحظات المحسوبة القديمة) ─────────

const getPath = (obj, dotted) => dotted.split(".").reduce((value, key) => value?.[key], obj);

// لا يُترك عمود الملاحظات فارغًا أبدًا
const orDash = (lines) => {
  const clean = lines.filter(Boolean);
  return clean.length ? clean : [EMPTY];
};

// ملاحظة البند المحفوظة في evaluation.notes (بالمسار الكامل أو بالمفتاح الأخير)
const itemNoteOf = (evaluation, dottedPath) => {
  const notes = evaluation?.notes;
  if (!notes || typeof notes !== "object" || Array.isArray(notes)) return "";
  const leaf = String(dottedPath.split(".").pop());
  return String(notes[dottedPath] ?? notes[leaf] ?? "").trim();
};



// ───────── Helpers عامة ─────────

const httpError = (status, code) =>
  Object.assign(new Error(GLOBAL_ERRORS[code]?.message || code), { status, code });

const round2 = (n) => Math.round(n * 100) / 100;
const sid = (value) => String(value?._id ?? value?.id ?? value ?? "");
const personName = (person) => person?.fullName || person?.name || "";

const fileExists = (filePath) =>
  fs.promises.access(filePath).then(
    () => true,
    () => false,
  );

// ───────── الـ HTML (اللوجو والخط مضمّنين base64، بدون شبكة) ─────────

// ينفّذ escape للنص، وتظهر القيمة الفاضية "—"
const escapeHtml = (value) => {
  if (value === null || value === undefined || value === "") return EMPTY;
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
};

const formatNumber = (value) =>
  value === null || value === undefined || Number.isNaN(value)
    ? EMPTY
    : Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 });

// يضيف "د/" قبل الاسم إذا لم يكن له لقب
const docName = (rawName) => {
  const name = (rawName || "").trim();
  if (!name) return "";
  return /^(أ\.?\s?)?د[\s./]/.test(name) ? name : `د/ ${name}`;
};

const REPORT_STYLES = `
  * { margin: 0; padding: 0; box-sizing: border-box; }
  @page { size: A4 portrait; margin: 28px 34px 34px 34px; }
  body {
    font-family: 'Cairo', 'Tahoma', 'Arial', sans-serif; direction: rtl; color: #1a202c;
    background: #fff; font-size: 11.5px; line-height: 1.55;
    overflow-wrap: anywhere; word-break: break-word;
  }
  .report-header {
    display: flex; flex-direction: row-reverse; align-items: flex-start; justify-content: space-between;
    border-bottom: 2px solid #1e293b; padding-bottom: 0.8rem; margin-bottom: 1rem;
  }
  .admin-lines { text-align: right; }
  .admin-line { font-size: 1rem; font-weight: 800; color: #1e293b; line-height: 1.6; }
  .y2-badge {
    width: 44px; height: 44px; border: 2.5px solid #111; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    font-size: 1.05rem; font-weight: 800; color: #111; flex: 0 0 auto;
  }
  .report-title-box {
    border: 1.6px solid #111; padding: 10px 14px; margin-bottom: 12px; text-align: center;
  }
  .report-sector { font-size: 1.02rem; font-weight: 700; color: #1f2937; margin-top: 0.2rem; }
  .judge-footer { margin-top: 26px; font-size: 12.5px; font-weight: 700; }
  .judge-footer .jf-row {
    display: flex; justify-content: space-between; gap: 18px; margin-top: 10px;
    page-break-inside: avoid; break-inside: avoid;
  }
  .judge-footer .jf-item { flex: 1 1 0; }
  .header-logo-row { display: flex; align-items: center; justify-content: center; gap: 0.6rem; }
  .university-logo { width: 46px; height: 46px; }
  .university-logo img { width: 100%; height: 100%; object-fit: contain; }
  .university-logo.placeholder {
    border: 1px dashed #9ca3af; border-radius: 50%; display: flex; align-items: center;
    justify-content: center; font-size: 9px; color: #9ca3af;
  }
  .logo-text { display: flex; flex-direction: column; align-items: flex-start; text-align: right; }
  .university-name { font-size: 1.05rem; font-weight: 800; color: #1e293b; line-height: 1.3; }
  .department-name { margin-top: 0.1rem; font-size: 0.78rem; font-weight: 700; color: #475569; }
  .report-title { font-size: 1.2rem; font-weight: 800; color: #0f172a; line-height: 1.5; }
  .y2-badge {
    display: inline-block; margin-top: 0.15rem; padding: 1px 10px; border-radius: 999px;
    background: #1f2937; color: #fff; font-size: 0.72rem; font-weight: 800; letter-spacing: 1px;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .report-sub { margin-top: 0.1rem; font-size: 0.85rem; font-weight: 600; color: #374151; }
  .report-date { margin-top: 0.2rem; font-size: 0.8rem; font-weight: 600; color: #475569; }

  .info-table { margin-bottom: 12px; font-size: 12.5px; }
  .info-table td { padding: 9px 10px; vertical-align: middle; line-height: 1.7; }
  .info-table td.lbl {
    width: 17%; font-weight: 700; color: #1f2937; background: #f1f4f9;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .info-table td.val { width: 33%; font-weight: 700; }
  .info-table .ltr { direction: ltr; unicode-bidi: isolate; display: inline-block; }
  .caption { font-size: 10.5px; color: #6b7280; margin: -4px 0 8px; }

  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th, td { border: 1px solid #333; padding: 5px 7px; vertical-align: top; text-align: right; }
  thead th {
    background: #e5e9f0; text-align: center;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  col.c1 { width: 32%; } col.c2 { width: 12%; } col.c3 { width: 12%; } col.c4 { width: 44%; }
  tr { page-break-inside: avoid; break-inside: avoid; }
  td.score {
    text-align: center; white-space: nowrap; font-weight: 700;
    direction: ltr; unicode-bidi: isolate;
  }
  td.notes { font-size: 10.5px; color: #374151; }
  tr.section td, tr.total td { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  tr.section td { background: #f1f4f9; font-weight: 700; }
  tr.total td { background: #1f2937; color: #fff; font-weight: 700; font-size: 13px; }

  .last-block { page-break-inside: avoid; break-inside: avoid; }
  .total-table { margin-top: -1px; }
  .total-table tbody tr:first-child td { border-top: 0; }
  .judges-info-table { margin-top: 14px; font-size: 12px; }
  .judges-info-table td { text-align: center; vertical-align: middle; }
  .judges-info-table .ltr { direction: ltr; unicode-bidi: isolate; }
  .sigs {
    display: flex; justify-content: space-around; gap: 20px; margin-top: 38px;
    page-break-inside: avoid; break-inside: avoid;
  }
  .sig { flex: 1 1 0; max-width: 30%; text-align: center; }
  .sig-title { font-weight: 800; font-size: 13px; }
  .sig-line { border-top: 1px solid #111; margin: 44px 12px 6px; }
  .sig-name { font-weight: 700; min-height: 18px; }
`;

const renderRow = (row) => `
  <tr class="${row.isSection ? "section" : ""}">
    <td>${escapeHtml(row.label)}</td>
    <td class="score">${formatNumber(row.max)}</td>
    <td class="score">${formatNumber(row.score)}</td>
    <td class="notes">${(row.notes || []).map(escapeHtml).join("<br>")}</td>
  </tr>`;

const COLGROUP = `<colgroup><col class="c1" /><col class="c2" /><col class="c3" /><col class="c4" /></colgroup>`;
const HEAD_ROW = `<tr><th>عناصر التحكيم</th><th>الدرجة النهائية</th><th>الدرجة</th><th>ملاحظات / أسس احتساب الدرجة</th></tr>`;

const renderTotal = (total) => `<tr class="total">
          <td>الإجمالي</td>
          <td class="score">${formatNumber(total.max)}</td>
          <td class="score">${formatNumber(total.score)}</td>
          <td></td>
        </tr>`;

const renderSignature = ({ name, title }) => `
  <div class="sig">
    <div class="sig-title">${escapeHtml(title)}</div>
    <div class="sig-line"></div>
    <div class="sig-name">${name ? escapeHtml(docName(name)) : ""}</div>
  </div>`;

/* بيانات المحكّم في تذييل الاستمارة: اسم/توقيع/تخصص/رقم قومي/موبايل — من بيانات المحكّم نفسها */
const judgeInfoRow = (judge, signature = "") => {
  if (!judge) return null;
  const name = personName(judge);
  if (!name) return null;
  return {
    name,
    signature: signature || "",
    specialization:
      judge.specialization ||
      judge.scientificDegree ||
      judge.college?.title ||
      "",
    nid: judge.NID || "",
    phone: judge.phoneNumber || "",
  };
};

const renderJudgesInfoTable = (rows) => {
  if (!rows?.length) return "";
  const head = `<tr><th>اسم المحكم</th><th>التوقيع</th><th>التخصص</th><th>الرقم القومي</th><th>رقم الموبايل</th></tr>`;
  const body = rows
    .map(
      (row) => `<tr>
        <td>${escapeHtml(row.name)}</td>
        <td>${escapeHtml(row.signature)}</td>
        <td>${escapeHtml(row.specialization)}</td>
        <td><span class="ltr">${escapeHtml(row.nid)}</span></td>
        <td><span class="ltr">${escapeHtml(row.phone)}</span></td>
      </tr>`,
    )
    .join("");
  return `<table class="judges-info-table"><thead>${head}</thead><tbody>${body}</tbody></table>`;
};

const renderJudgeFooter = (judge) => {
  if (!judge) return "";
  const sign = judge.signature || ".............................";
  return `<div class="judge-footer">
    <div class="jf-row">
      <span class="jf-item">اسم الفاحص: ${escapeHtml(docName(judge.name))}</span>
      <span class="jf-item">التوقيع: ${sign}</span>
      <span class="jf-item">التخصص الدقيق: ${escapeHtml(judge.degree || judge.specialization || "")}</span>
    </div>
    <div class="jf-row">
      <span class="jf-item">الرقم القومي: <span class="ltr">${escapeHtml(judge.nid)}</span></span>
      <span class="jf-item">الموبايل: <span class="ltr">${escapeHtml(judge.phone)}</span></span>
    </div>
  </div>`;
};

const buildReportHtml = (d) => `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
  <meta charset="UTF-8" />
  ${d.fontCss ? `<style>${d.fontCss}</style>` : REMOTE_FONT_LINKS}
  <style>${REPORT_STYLES}</style>
</head>
<body>
  <div class="report-header">
    <div class="admin-lines">
      <div class="admin-line">الإدارة العامة للدراسات العليا والبحوث</div>
      <div class="admin-line">إدارة البحوث العلمية</div>
    </div>
    <div class="y2-badge">Y2</div>
  </div>

  <table class="info-table">
    <tbody>
      <tr>
        <td class="lbl">اسم المتقدم:</td>
        <td class="val">${escapeHtml(d.applicantName)}</td>
        <td class="lbl">رقم المتقدم:</td>
        <td class="val"><span class="ltr">${escapeHtml(d.referenceCode)}</span></td>
      </tr>
    </tbody>
  </table>

  <div class="report-title-box">
    <h2 class="report-title">${escapeHtml(d.reportTitle)}</h2>
    <h4 class="report-sector">في ${escapeHtml(d.sectorLine)}</h4>
  </div>
  ${d.isSupervisor ? `<div class="caption">الدرجات هي متوسط تقييم ${escapeHtml(d.judgesCount)} محكّم</div>` : ""}

  <table>
    ${COLGROUP}
    <thead>${HEAD_ROW}</thead>
    <tbody>${d.rows.slice(0, -2).map(renderRow).join("")}</tbody>
  </table>

  <!-- آخر صفين + الإجمالي + التوقيعات في كتلة واحدة حتى لا يبقى التوقيع وحده في صفحة -->
  <div class="last-block">
    <table class="total-table">
      ${COLGROUP}
      <tbody>
        ${d.rows.slice(-2).map(renderRow).join("")}
        ${renderTotal(d.total)}
      </tbody>
    </table>
    ${d.isSupervisor ? renderJudgesInfoTable(d.judgesInfo) : ""}
    ${d.isSupervisor
      ? `<div class="sigs">${d.signatures.map(renderSignature).join("")}</div>`
      : renderJudgeFooter(d.judgeFooter)
    }
  </div>
</body>
</html>`;


// متوسط كل القيم الرقمية (حتى المتداخلة) بين أكثر من تقييم
const deepAverage = (objects) => {
  const list = objects.filter(Boolean);
  if (!list.length) return undefined;

  const result = {};
  for (const key of new Set(list.flatMap((o) => Object.keys(o)))) {
    const values = list.map((o) => o[key]).filter((v) => v !== undefined && v !== null);
    if (!values.length) continue;

    if (values.every((v) => typeof v === "number")) {
      result[key] = round2(values.reduce((sum, v) => sum + v, 0) / values.length);
    } else if (values.every((v) => v && typeof v === "object" && !Array.isArray(v))) {
      result[key] = deepAverage(values);
    } else if (values.every((v) => Array.isArray(v))) {
      // متوسط العناصر المرتبطة بنفس المعرّف (مثل researchScores لكل بحث)
      const groups = new Map();
      for (const list of values) {
        for (const item of list) {
          if (!item || typeof item !== "object") continue;
          const id = String(item.researchId ?? item._id ?? "");
          if (!id) continue;
          if (!groups.has(id)) groups.set(id, []);
          groups.get(id).push(item);
        }
      }
      result[key] = [...groups.values()].map((items) => {
        // الملاحظات نصوص فلا تُمتوسط؛ تُجمع صياغاتها المميزة في ملاحظة واحدة
        const notes = [
          ...new Set(
            items.map((item) => String(item?.note ?? "").trim()).filter(Boolean),
          ),
        ];
        return {
          researchId: items[0].researchId ?? items[0]._id,
          ...deepAverage(items),
          ...(notes.length ? { note: notes.join(" | ") } : {}),
        };
      });
    }
  }
  return result;
};


/* ───────── استمارة الجائزة (العلوم الإنسانية) ───────── */
// جداول المرجع (المجلس الأعلى + الأرباع) — نص مرجعي في عمود الملاحظات زي الاستمارة الورقية.
const referenceNotes = (extra = []) => {
  const tables = require("./scoringTables");
  const council = Object.entries(tables.COUNCIL_TABLE)
    .map(([band, row]) => `${band}→${row.true}/${row.false}`)
    .join("، ");
  const quartiles = Object.entries(tables.INTERNATIONAL_TABLE)
    .map(
      ([q, row]) =>
        `${q.toUpperCase()} وحيد ${row["وحيد"].true}/${row["وحيد"].false}، مراسل ${row["مراسل"].true}/${row["مراسل"].false}، مشارك ${row["مشارك"].true}/${row["مشارك"].false}`,
    )
    .join(" — ");
  return [
    `جدول أبحاث المجلس الأعلى للجامعات (متخصصة/غير متخصصة): ${council}`,
    `جدول الأبحاث الدولية (متخصصة/غير متخصصة): ${quartiles}`,
    ...extra,
  ];
};



// التفوق: أ = 55 (أ-1 = 20، أ-2 = 35)، ب = 45 (6 بنود: 7+7+7+7+7+10)
const buildSuperiorityHumanRows = ({ evaluation, app }) => {
  const cfg = require("./scoringConfig");
  const ev = evaluation || {};
  const sa = ev.scientificActivity || {};
  // ملاحظات المحكّم للبند فقط — من غير الملاحظات المحسوبة القديمة
  const itemRows = cfg.activityItems.map((item, index) => ({
    label: `${index + 1}. ${
      cfg.scoreInfo?.[`scientificActivity.${item.key}`]?.label || item.key
    }`,
    score: typeof sa[item.key] === "number" ? sa[item.key] : null,
    max: item.max,
    notes: orDash([itemNoteOf(ev, `scientificActivity.${item.key}`)]),
  }));

  const rows = [
    {
      isSection: true,
      label: "أ- النشر العلمي (55)",
      score:
        typeof ev.councilApprovedResearchScore === "number" &&
        typeof ev.internationalResearchScore === "number"
          ? ev.councilApprovedResearchScore + ev.internationalResearchScore
          : null,
      max: cfg.limits.publishing,
      notes: [],
    },
    {
      label: "أ-1 أبحاث منشورة في مجلات مقيمة من المجلس الأعلى للجامعات (آخر 5 سنوات)",
      score:
        typeof ev.councilApprovedResearchScore === "number"
          ? ev.councilApprovedResearchScore
          : null,
      max: cfg.limits.councilCap ?? null,
      notes: orDash(referenceNotes()),
    },
    {
      label: "أ-2 أبحاث منشورة في مجلات دولية (آخر 5 سنوات)",
      score:
        typeof ev.internationalResearchScore === "number"
          ? ev.internationalResearchScore
          : null,
      max: cfg.limits.internationalCap ?? null,
      notes: orDash([]),
    },
    {
      isSection: true,
      label: "ب- الأنشطة العلمية والإدارية والمجتمعية (45)",
      score: typeof sa.total === "number" ? sa.total : null,
      max: cfg.limits.activity.total,
      notes: [],
    },
    ...itemRows,
  ];

  const total =
    typeof ev.finalScore === "number"
      ? ev.finalScore
      : rows.some((row) => row.isSection && typeof row.score === "number")
        ? round2(
            rows
              .filter((row) => row.isSection)
              .reduce((sum, row) => sum + (row.score || 0), 0),
          )
        : null;

  return { rows, total };
};


const APPLICATION_POPULATE = {
  path: "awardId",
  select: "title type category startDate year",
  populate: [{ path: "type", select: "title" }, { path: "category", select: "title" }],
};



// الطلب والتقييمات بالتوازي (قطاع الإنسانيات فقط — الجائزة هنا قطاع واحد)
const loadFromDb = async ({ applicationId }) => {
  const Application = tryModel(modelName("Application"));
  if (!Application) throw httpError(500, "INTERNAL_ERROR");
  const Evaluation = tryModel(modelName("Evaluation"));

  const [app, evals] = await Promise.all([
    Application.findById(applicationId)
      .populate(APPLICATION_POPULATE)
      .populate(applicantPopulate("fullName name NID college department"))
      // بيانات المحكّم كاملة لجدول الاستمارة (اسم/تليفون/رقم قومي/درجة/كلية)
      .populate(judgePopulate("fullName name phoneNumber NID scientificDegree specialization"))
      .lean(),
    Evaluation
      ? Evaluation.find({ application: applicationId })
          .select("statusOfJudgment evaluation judgmentId updatedAt")
          .populate({
            path: "judgmentId",
            select: "fullName name phoneNumber NID scientificDegree specialization college",
            populate: { path: "college", select: "title" },
          })
          .lean()
      : [],
  ]);

  if (!app) throw httpError(404, "APPLICATION_NOT_FOUND");
  if (!Evaluation) throw httpError(500, "INTERNAL_ERROR");

  const evaluationSchema = Evaluation.schema.path("evaluation").schema;
  const maxOf = (dottedPath) => evaluationSchema.path(dottedPath)?.options?.max ?? null;
  return { app, sector: SECTOR, evals, maxOf };
};

const safeSegment = (value) =>
  String(value).replace(/[^\w\u0600-\u06FF-]+/g, "_").replace(/^_+|_+$/g, "");


// يحدد مَن يطلب التقرير: المشرف يرى المتوسط، والمحكّم يرى تقييمه هو فقط.
// judgesInfo = جدول بيانات المحكّمين آخر الاستمارة (صف للمحكّم نفسه، أو صف لكل محكّم للمشرف).
const resolveViewer = ({ isSupervisor, user, userId, app, active }) => {
  if (isSupervisor) {
    // توقيعات المحكّمين تُدمج من تقييماتهم إن وُجدت
    const signatureByJudge = new Map();
    for (const entry of active) {
      const id = entry.judgmentId ? sid(entry.judgmentId._id ?? entry.judgmentId) : "";
      const signature = entry.evaluation?.reviewer?.signature;
      if (id && signature && !signatureByJudge.has(id)) signatureByJudge.set(id, signature);
    }

    // جدول المحكّمين من بيانات الطلب نفسها (المعيّنون على الطلب) —
    // إنشاء القرار لا يعتمد على وجود تقييمات أو أي قائمة خارجية.
    const seen = new Set();
    const judgesInfo = [];
    const pushJudgeRow = (judge, signature = "") => {
      const id = judge ? sid(judge._id ?? judge) : "";
      if (id && seen.has(id)) return;
      const row = judgeInfoRow(judge, signature);
      if (!row) return;
      if (id) seen.add(id);
      judgesInfo.push(row);
    };

    for (const judge of app.judgmentIds || []) {
      pushJudgeRow(judge, signatureByJudge.get(sid(judge._id ?? judge)));
    }
    // احتياط: طلب بلا معيّنين نهائيًا → نرجع لمحكّمي التقييمات الموجودة
    if (!judgesInfo.length) {
      for (const entry of active) pushJudgeRow(entry.judgmentId, entry.evaluation?.reviewer?.signature);
    }

    return {
      evaluation: deepAverage(active.map((e) => e.evaluation)),
      judgesCount: active.length,
      judgeName: "",
      judgesInfo,
      signatures: [{ name: personName(user), title: HEAD_SIGNATURE_TITLE }],
    };
  }

  const mine = active.find((e) => sid(e.judgmentId) === userId);
  const assigned = (app.judgmentIds || []).find((j) => sid(j) === userId);
  if (!mine && !assigned) throw httpError(403, "REPORT_GENERATE_FORBIDDEN");

  const judgeDoc = mine?.judgmentId || assigned || user;
  const judgeName = personName(mine?.judgmentId) || personName(assigned) || personName(user);
  return {
    evaluation: mine?.evaluation,
    judgesCount: 1,
    judgeName,
    judgesInfo: [
      judgeInfoRow(judgeDoc, mine?.evaluation?.reviewer?.signature),
    ].filter(Boolean),
    judgeFooter: judgeInfoRow(judgeDoc, mine?.evaluation?.reviewer?.signature),
    signatures: [{ name: judgeName, title: JUDGE_SIGNATURE_TITLE }],
  };
};


const buildEvaluationHtml = async ({ applicationId, user, evaluationOverride }) => {
  const userId = sid(user?._id || user?.id);
  const isSupervisor = SUPERVISOR_ROLES.includes(user?.role);
  if (!isSupervisor && user?.role !== "judge") throw httpError(403, "REPORT_GENERATE_FORBIDDEN");
  if (!mongoose.Types.ObjectId.isValid(applicationId)) throw httpError(400, "INVALID_ID");

  // الخط غير مضمّن في الداتا، فنبدأ تحميله بالتوازي مع الـqueries
  const fontCssPromise = loadFontCss();

  const { app, sector, evals, maxOf } = await loadFromDb({ applicationId });

  if (app.status === STATUS.DRAFT) throw httpError(403, "REPORT_GENERATE_FORBIDDEN");

  const award = app.awardId || {};
  const prize = PRIZES[award.type?.title];
  if (!prize) throw httpError(400, "PRIZE_UNSUPPORTED");

  // المحكّم "المستبدل" يُستبعد من المتوسط
  const active = evals.filter((e) => e.statusOfJudgment !== REPLACED_STATUS);
  const viewer = resolveViewer({
    isSupervisor,
    user,
    userId,
    app,
    active,
  });
  const { judgesCount, judgeName, judgesInfo, judgeFooter, signatures } = viewer;
  // تمرّر المعاينة (previewHumanPdf) تقييمًا محسوبًا حالًّا بدل المخزّن حتى لا يحتوي finalScore قديمًا
  const evaluation = evaluationOverride ?? viewer.evaluation;

  const applicantInfo = app.applicantInfo || app.applicantId || {};
  const fontCss = await fontCssPromise;

  const human = buildSuperiorityHumanRows({ evaluation, app });
  // العنوان من بيانات الجائزة: اسم الجائزة + السنة/الفترة، والسطر الثاني القطاع.
  const period =
    award.year ||
    [award.startDate, award.endDate]
      .filter(Boolean)
      .map((d) => new Date(d).getFullYear())
      .filter(Boolean)
      .join(" - ");
  const reportTitle = `استمارة تقييم لنيل ${(award.title || "").trim()}${period ? ` لعام (${period})` : ""}`;

  const rows = human.rows;
    // الإجمالي من نفس أ + ب المعروضين فوق (مقصوص عند 100)؛ والغير الإنساني يأخذ finalScore المخزّن
    const totalScore = human
    ? human.total
    : (typeof evaluation?.finalScore === "number" ? evaluation.finalScore : null);
    
  const html = buildReportHtml({
    fontCss,
    reportTitle,
    sectorLine: award.category?.title || CATEGORY_TITLE,
    applicantName: personName(applicantInfo),
    referenceCode: app.referenceCode || "",
    judgeFooter,
    isSupervisor,
    judgesCount,
    judgesInfo,
    rows,
    total: {
      score: totalScore,
      max: maxOf("finalScore") ?? 100,
    },
    signatures,
  });

  // slot = اسم الملف بدون الامتداد: «{رقم الطلب}-{نوع التقرير}-{اسم المولِّد}»
  // اسم المحكّم/المشرف جزء من الاسم — كل مستخدم ليه ملفه، وإعادة التوليد/الرفع
  // لنفس المستخدم تستبدل ملفه هي بس (overwrite لكل مستخدم).
  const ref = safeSegment(app.referenceCode || app._id || applicationId);
  const kind = isSupervisor ? "supervisor" : "judge";
  const ownerSegment =
    safeSegment(isSupervisor ? personName(user) : judgeName) || safeSegment(userId);
  const slot = `${ref}-${kind}-${ownerSegment || "report"}`;

  // أحدث وقت لتغيّر الطلب أو التقييمات — يُقارن بوقت الملف لإعادة استخدامه
  const applicantUpdated = (applicantInfo && typeof applicantInfo === "object" && applicantInfo.updatedAt)
    ? new Date(applicantInfo.updatedAt).getTime()
    : 0;
  const stamp = Math.max(
    REPORT_LAYOUT_EPOCH,
    new Date(app.updatedAt || 0).getTime(),
    ...active.map((e) => new Date(e.updatedAt || 0).getTime()),
    applicantUpdated,
  );

  return {
    html,
    waitForNetwork: !fontCss,
    filename: `${slot}.pdf`,
    meta: { app, sector, kind, slot, prizeKey: PRIZE_KEY, stamp },
  };
};



const createEvaluationPdfBuffer = async (params) => {
  const { html, waitForNetwork, filename, meta } = await buildEvaluationHtml(params);

  // لو الملف موجود ولم يتغيّر الطلب ولا التقييمات بعده → نعيده بدل إعادة التوليد
  if (meta.stamp) {
    const existingPath = path.join(PROJECT_ROOT, OUTPUT_DIR, `${meta.slot}.pdf`);
    try {
      const stat = await fs.promises.stat(existingPath);
      if (stat.mtimeMs >= meta.stamp) {
        return { buffer: await fs.promises.readFile(existingPath), filename, meta };
      }
    } catch {
      // لا يوجد ملف سابق → نولّد واحدًا
    }
  }

  return { buffer: await renderPdfCached(html, waitForNetwork), filename, meta };
};

// ───────── الحفظ: ملف على الديسك + سجل Report ─────────

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const writePdfFile = async ({ buffer, outputDir, slot }) => {
  await fs.promises.mkdir(outputDir, { recursive: true });

  const write = async (fileName) => {
    const filePath = path.join(outputDir, fileName);
    await fs.promises.writeFile(filePath, buffer);
    return { fileName, filePath };
  };

  try {
    return await write(`${slot}.pdf`);
  } catch (err) {
    // ملف مغلق (ويندوز): نحفظ باسم بديل قصير (-2، -3، ...) بدون timestamp
    if (err.code !== "EBUSY" && err.code !== "EPERM") throw err;
    for (let counter = 2; ; counter += 1) {
      const candidate = `${slot}-${counter}.pdf`;
      try {
        return await write(candidate);
      } catch (inner) {
        if (inner.code !== "EBUSY" && inner.code !== "EPERM") throw inner;
      }
    }
  }
};

// يحدّث سجل الـslot الموجود (ويحذف المكرر وملفاته القديمة) أو ينشئ جديدًا
const upsertReportRecord = async ({ application, storedFileName, slot, outputDir, createdBy }) => {
  const fields = {
    awardId: application.awardId?._id || application.awardId,
    applicantId: application.applicantId?._id || application.applicantId,
    applicationId: application._id,
    createdBy: createdBy || null,
    type: application.awardId?.type?._id || application.awardId?.type,
    category: application.awardId?.category?._id || application.awardId?.category,
    fileType: "generated",
    filename: storedFileName,
  };

  // الاسم الأساسي أو النسخة البديلة (-2، -3، ...)
  const slotPattern = new RegExp(`(^|/)${escapeRegex(slot)}(-\\d+)?\\.pdf$`);
  const existing = await Report.find({
    applicationId: application._id,
    fileType: { $ne: "upload" },
    filename: slotPattern,
  }).sort({ createdAt: 1 });

  if (!existing.length) return Report.create(fields);

  const [primary, ...duplicates] = existing;
  const previousFilename = primary.filename;

  await primary.set(fields).save();
  if (duplicates.length) {
    await Report.deleteMany({ _id: { $in: duplicates.map((d) => d._id) } });
  }

  // الحذف بعد نجاح الـDB كي لا يشير السجل إلى ملف حُذف
  const staleFiles = [previousFilename, ...duplicates.map((d) => d.filename)].filter(
    (name) => name && name !== storedFileName,
  );
  await Promise.all(staleFiles.map((name) => safeUnlink(path.join(outputDir, path.basename(name)))));

  return primary;
};

const saveEvaluationPdf = async ({ buffer, meta, createdBy }) => {
  const relDir = OUTPUT_DIR;
  if (!relDir) throw httpError(500, "INTERNAL_ERROR");

  const outputDir = path.join(PROJECT_ROOT, relDir);
  const standardPath = path.join(outputDir, `${meta.slot}.pdf`);
  const existedBefore = await fileExists(standardPath);

  const { fileName, filePath } = await writePdfFile({ buffer, outputDir, slot: meta.slot });

  try {
    await upsertReportRecord({
      application: meta.app,
      storedFileName: `${relDir}/${fileName}`,
      slot: meta.slot,
      outputDir,
      createdBy,
    });
  } catch (err) {
    // إذا فشل السجل نحذف الملف الجديد (إلّا إذا كان يستبدل ملفًا قديمًا سليمًا)
    if (!(existedBefore && filePath === standardPath)) await safeUnlink(filePath);
    throw err;
  }

  return { fileName, filePath };
};


const generateEvaluationReportPDF = async (req, res) => {
  try {
    const { applicationId } = req.params;
    if (!applicationId) {
      return res.status(400).json({ success: false, code: "APPLICATION_ID_REQUIRED", ...GLOBAL_ERRORS.APPLICATION_ID_REQUIRED });
    }

    const { buffer, filename, meta } = await createEvaluationPdfBuffer({
      applicationId,
      user: req.user,
    });

    // الحفظ (ديسك + DB) في الخلفية ولا ينتظر المستخدم
    // createdBy = الطالب: المحكّم يشوف التقارير اللى هو أنشأها فقط
    saveEvaluationPdf({
      buffer,
      meta,
      createdBy: req.user._id || req.user.id,
    }).catch((err) =>
      console.error("فشل حفظ استمارة التقييم:", err?.message),
    );

    res.set({
      "Content-Type": "application/pdf",
      "Content-Length": buffer.length,
      "Content-Disposition": `attachment; filename="report.pdf"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    });
    return res.send(buffer);
  } catch (err) {
    if (err.status && err.code) {
      return res.status(err.status).json({ success: false, code: err.code, ...GLOBAL_ERRORS[err.code] });
    }
    console.error("خطأ في إنشاء استمارة التقييم:", err?.message);
    return res.status(500).json({ success: false, code: "REPORT_GENERATE_FAILED", ...GLOBAL_ERRORS.REPORT_GENERATE_FAILED });
  }
};



// ───────── نقطة الدخول للجائزة ─────────

const generateSuperiorityHumanReportPDF = (req, res) =>
  generateEvaluationReportPDF(req, res);

module.exports = {
  generateSuperiorityHumanReportPDF,
  createEvaluationPdfBuffer,
  buildEvaluationHtml,
  buildReportHtml,
  buildSuperiorityHumanRows,
  saveEvaluationPdf,
  PRIZES,
  OUTPUT_DIRS: { Superiority_Human: OUTPUT_DIR },
  modelName,
};
