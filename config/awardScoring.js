/**
 * الدرجات الرسمية للجوائز السبعة — نسخة الباك المطابقة لـ
 * front-end: core/award-form/award-scoring.config.ts (مصدر واحد للأرقام).
 * كل جائزة مجموعها 100. تُستخدم في حساب الإجمالي والتحقق من السقوف.
 */

const COUNCIL_SCORE_TABLE = {
  7: { specialized: 5, general: 4 },
  "5-6": { specialized: 4, general: 3 },
  "3-4": { specialized: 3, general: 2 },
  "1-2": { specialized: 2, general: 1 },
};

const INTERNATIONAL_SCORE_TABLE = {
  q1: { single: [7, 6], corresponding: [6, 5], participant: [5, 4] },
  q2: { single: [6, 5], corresponding: [5, 4], participant: [4, 3] },
  q3: { single: [5, 4], corresponding: [4, 3], participant: [3, 2] },
  q4: { single: [4, 3], corresponding: [3, 2], participant: [2, 1] },
};

const ROLE_RULE_POINTS = { firstAuthor: 0.5, corresponding: 0.5, maxPerResearch: 1 };

const item = (key, label, max) => ({ key, label, max });

const AWARD_SCORING = {
  superiority: {
    total: 100,
    sections: [
      { key: "internationalPublication", max: 35, items: [item("hindexScore", "", 20), item("citationsScore", "", 15)] },
      {
        key: "internationalResearchEvaluation",
        max: 30,
        items: [item("quartileScore", "", 24), item("researchRoleScore", "", 6)],
      },
      {
        key: "scientificActivity",
        max: 35,
        items: [
          item("awardsGrantsPatents", "", 6),
          item("scientificBodyMembership", "", 4),
          item("conferenceParticipation", "", 4),
          item("thesisSupervision", "", 4),
          item("publishedWorks", "", 3),
          item("reviewActivities", "", 3),
          item("fundedResearch", "", 6),
          item("communityActivities", "", 5),
        ],
      },
    ],
  },
  encouraging: {
    total: 100,
    sections: [
      { key: "internationalPublication", max: 35, items: [item("hindexScore", "", 20), item("citationsScore", "", 15)] },
      {
        key: "internationalResearchEvaluation",
        max: 35,
        items: [item("quartileScore", "", 30), item("researchRoleScore", "", 5)],
      },
      {
        key: "scientificActivity",
        max: 30,
        items: [
          item("awardsGrantsPatents", "", 5),
          item("scientificBodyMembership", "", 5),
          item("conferenceParticipation", "", 5),
          item("academicActivities", "", 5),
          item("fundedResearch", "", 5),
          item("communityActivities", "", 5),
        ],
      },
    ],
  },
  appreciation: {
    total: 100,
    sections: [
      { key: "internationalPublication", max: 40, items: [item("hindexScore", "", 25), item("citationsScore", "", 15)] },
      {
        key: "scientificActivity",
        max: 40,
        items: [
          item("awardsGrantsPatents", "", 5),
          item("scientificBodyMembership", "", 5),
          item("conferenceParticipation", "", 5),
          item("thesisSupervision", "", 5),
          item("publishedWorks", "", 5),
          item("reviewActivities", "", 5),
          item("fundedResearch", "", 10),
        ],
      },
      {
        key: "communityActivity",
        max: 20,
        items: [item("communityActivities", "", 15), item("administrativePositions", "", 5)],
      },
    ],
  },
  superiorityHuman: {
    total: 100,
    sections: [
      { key: "councilApprovedResearch", max: 20, items: [item("councilApprovedResearch", "", 20)] },
      { key: "internationalResearchEvaluation", max: 35, items: [item("internationalResearchEvaluation", "", 35)] },
      {
        key: "scientificActivity",
        max: 45,
        items: [
          item("awardsGrantsPatents", "", 7),
          item("scientificBodyMembership", "", 7),
          item("conferenceParticipation", "", 7),
          item("thesisSupervision", "", 7),
          item("combinedGroupScore", "", 7),
          item("block6", "", 10),
        ],
      },
    ],
  },
  encouragingHuman: {
    total: 100,
    sections: [
      { key: "scientificPublishing", max: 45, items: [item("scientificPublishing", "", 45)] },
      {
        key: "internationalResearchEvaluationScore",
        max: 15,
        items: [item("researchScore", "", 12), item("researcherRoleScore", "", 3)],
      },
      {
        key: "scientificActivity",
        max: 40,
        items: [
          item("awardsGrantsPatents", "", 5),
          item("scientificBodyMembership", "", 5),
          item("conferenceParticipation", "", 10),
          item("academicActivities", "", 10),
          item("fundedResearch", "", 5),
          item("communityActivities", "", 5),
        ],
      },
    ],
  },
  appreciationHuman: {
    total: 100,
    sections: [
      { key: "scientificPublishing", max: 40, items: [item("scientificPublishing", "", 40)] },
      {
        key: "scientificActivity",
        max: 35,
        items: [
          item("awardsGrantsPatents", "", 5),
          item("scientificBodyMembership", "", 5),
          item("conferenceParticipation", "", 5),
          item("thesisSupervision", "", 10),
          item("combinedGroupScore", "", 10),
        ],
      },
      {
        key: "communityActivity",
        max: 25,
        items: [item("communityActivities", "", 20), item("administrativePositions", "", 5)],
      },
    ],
  },
  scientificPublishing: { total: 100, sections: [] },
};

const clamp = (value, max) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.min(number, max));
};

const sumValues = (values) => values.reduce((total, value) => total + (Number(value) || 0), 0);

/** مجموع قسم واحد بحدوده القصوى. scores = { [itemKey]: number } */
const sectionTotal = (awardKey, sectionKey, scores = {}) => {
  const section = (AWARD_SCORING[awardKey]?.sections || []).find((entry) => entry.key === sectionKey);
  if (!section) return 0;
  const raw = section.items.reduce((total, entry) => total + clamp(scores[entry.key], entry.max), 0);
  return clamp(raw, section.max);
};

/** الإجمالي لكل الأقسام بحد 100. */
const awardTotal = (awardKey, scoresBySection = {}) => {
  const config = AWARD_SCORING[awardKey];
  if (!config) return 0;
  const raw = config.sections.reduce(
    (total, section) => total + sectionTotal(awardKey, section.key, scoresBySection[section.key] || {}),
    0,
  );
  return clamp(raw, config.total);
};

const assertTotals = () => {
  Object.entries(AWARD_SCORING).forEach(([key, config]) => {
    if (key === "scientificPublishing") return;
    const sum = config.sections.reduce((total, section) => total + section.max, 0);
    if (sum !== config.total) {
      throw new Error(`[awardScoring] ${key}: مجموع الأقسام ${sum} لا يساوي ${config.total}`);
    }
  });
};

assertTotals();

module.exports = {
  AWARD_SCORING,
  COUNCIL_SCORE_TABLE,
  INTERNATIONAL_SCORE_TABLE,
  ROLE_RULE_POINTS,
  sectionTotal,
  awardTotal,
  assertTotals,
};
