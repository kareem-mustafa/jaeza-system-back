// Human V2 PDF build helper replacement for buildHumanRows
const EMPTY = "—";

function buildHumanRows({ evaluation, app }) {
  const sa = evaluation?.scientificActivity || {};
  const num = (v) => (typeof v === "number" ? v : 0);
  const a = app.scientificActivity || {};

  const notesFor = (key) => {
    const notes = [];
    if (key === "council") {
      for (const entry of (app.councilApprovedResearch || [])) {
        if (!entry || !entry.researchTitle) continue;
        const s = entry.isSpecialized === true ? "متخصصة" : (entry.isSpecialized === false ? "غير متخصصة" : "");
        const b = entry.councilRatingBand || "";
        notes.push(`${entry.researchTitle} — ${entry.journalTitle || ""} (${s}${b ? "، تقييم المجلس: " + b : ""})`);
      }
      return notes.length ? notes : [EMPTY];
    }
    if (key === "intl") {
      for (const entry of (app.internationalResearchEvaluation || [])) {
        if (!entry || !entry.researchTitle) continue;
        const s = entry.isSpecialized === true ? "متخصصة" : (entry.isSpecialized === false ? "غير متخصصة" : "");
        const q = entry.quartile || "";
        const r = entry.researcherRole || "";
        notes.push(`${entry.researchTitle} — ${entry.journalTitle || ""} (الربع: ${q}, الدور: ${r}, ${s})`);
      }
      return notes.length ? notes : [EMPTY];
    }
    return [EMPTY];
  };

  // Old entries may have old tier/journalRole; new entries have quartile/researcherRole/isSpecialized
  const oldEntries = (app.internationalResearchEvaluation || []).filter(e => e && (e.tier || e.journalRole));
  const newEntries = (app.internationalResearchEvaluation || []).filter(e => e && (e.quartile || e.researcherRole));

  const aScore = evaluation ? Math.min((evaluation.councilApprovedResearchScore || 0) + (evaluation.internationalResearchEvaluationScore?.total || 0), 55) : null;
  const bRaw = (evaluation?.scientificActivity?.awardsGrantsPatents || 0) +
               (evaluation?.scientificActivity?.scientificBodyMembership || 0) +
               (evaluation?.scientificActivity?.conferenceParticipation || 0) +
               (evaluation?.scientificActivity?.thesisSupervision || 0) +
               (evaluation?.scientificActivity?.combinedGroupScore || 0) +
               Math.min(
                 (evaluation?.scientificActivity?.studyPrograms || 0) +
                 (evaluation?.scientificActivity?.nationalProjects || 0) +
                 (evaluation?.scientificActivity?.caravansConsultations || 0) +
                 (evaluation?.scientificActivity?.communityPrograms || 0) +
                 (evaluation?.scientificActivity?.charitableAssociations || 0) +
                 (evaluation?.scientificActivity?.publicServiceWorks || 0) +
                 (evaluation?.scientificActivity?.qualityActivities || 0) +
                 (evaluation?.scientificActivity?.studentCommunityActivities || 0) +
                 (evaluation?.scientificActivity?.administrativePositions || 0) +
                 (evaluation?.scientificActivity?.universityActivities || 0),
                 10
               );
  const bScore = evaluation ? Math.min(bRaw, 45) : null;
  const totalScore = (aScore !== null && bScore !== null) ? Math.min(aScore + bScore, 100) : null;

  const rows = [
    { isSection: true, label: "أ- النشر العلمي (55: أبحاث المجلس 20 + الأبحاث الدولية 35)", score: aScore, max: 55,
      notes: notesFor("council").concat(notesFor("intl")).filter((n) => n && n !== EMPTY) },
    { label: "1. أبحاث منشورة في مجلات مقيمة من المجلس الأعلى للجامعات (اخر 5 سنوات)", score: evaluation?.councilApprovedResearchScore || null, max: 20,
      notes: notesFor("council") },
    { label: "2. أبحاث منشورة في مجلات دولية (اخر 5 سنوات)", score: evaluation?.internationalResearchEvaluationScore?.total || null, max: 35,
      notes: notesFor("intl") },
    { isSection: true, label: "ب- الأنشطة العلمية والأنشطة الإدارية والمجتمعية (45)", score: bScore, max: 45, notes: [] },
  ];

  // Block 6 items with V2 max 7 each; block6 capped at 10
  const blockLabels = [
    "1. الجوائز والمنح وبراءات الاختراع",
    "2. الانضمام لهيئات النشر الدولية أو عضوية الجمعيات العلمية الدولية المتخصصة",
    "3. المشاركة في المؤتمرات الدولية أو ورش العمل والمشاركة في المعارض الفنية",
    "4. الإشراف على الرسائل العلمية",
    "5. مؤلفات علمية منشورة في دور نشر دولية، والتحكيم الخارجي للرسائل والكتب، والمشاركة في المشروعات البحثية الممولة، وتحقيق وترجمة الكتب",
    "6. المشاركة في إعداد وتنفيذ البرامج الدراسية والمشروعات القومية، والقوافل والاستشارات والخدمات المجتمعية والثقافية، وأنشطة الجودة والمناصب الإدارية",
  ];
  const blockPaths = ["awardsGrantsPatents","scientificBodyMembership","conferenceParticipation","thesisSupervision","combinedGroupScore","studyPrograms","nationalProjects","caravansConsultations","communityPrograms","charitableAssociations","publicServiceWorks","qualityActivities","studentCommunityActivities","administrativePositions"];
  // Only first 5 as sub-items under ب (they sum to part1); block6 is item 6
  for (let i = 0; i < 5; i++) {
    const key = ["awardsGrantsPatents","scientificBodyMembership","conferenceParticipation","thesisSupervision","combinedGroupScore"][i];
    const raw = sa[key] || 0;
    const capped = Math.min(raw, 7);
    rows.push({ label: blockLabels[i], score: evaluation ? capped : null, max: 7, notes: [EMPTY] });
  }
  // Block 6 item (summaries from existing helpers)
  const block6Raw = ["studyPrograms","nationalProjects","caravansConsultations","communityPrograms","charitableAssociations","publicServiceWorks","qualityActivities","studentCommunityActivities","administrativePositions"].reduce((s,k)=>s+(sa[k]||0),0);
  const block6Capped = evaluation ? Math.min(block6Raw, 10) : null;
  // Notes for block 6 (existing summarizeBlock6 if available)
  const block6Notes = [];
  if (app && a) {
    // reuse existing summarizeBlock6 logic if present
    try {
      const { summarizeBlock6 } = require("./evalutionPdf");
      const bn = summarizeBlock6(app, a);
      if (bn && bn.length) block6Notes.push(...bn);
    } catch (e) {}
  }
  rows.push({ label: blockLabels[5], score: block6Capped, max: 10, notes: block6Notes.length ? block6Notes : [EMPTY] });

  // Total row
  rows.push({ isSection: true, label: "الإجمالي (أ + ب)", score: totalScore, max: 100, notes: ["المجموع = " + (aScore || 0) + " + " + (bScore || 0) + " = " + (totalScore || 0)] });

  return rows;
};

// Export for direct use
module.exports.buildHumanRows = buildHumanRows;
