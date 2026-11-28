"use strict";

// تطبيع تقييم المحكّم — القطاع العلمي.
// كل محكّم يدخل درجته لكل بند يدويًا (0..max)، والسقوف من scoringConfig،
// والدرجة النهائية = مجموع الأقسام، والمتوسط بين المحكّمين في الكنترولر.

const clamp = (value, max) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return max === undefined ? n : Math.min(n, max);
};

const normalizeEvaluation = (input = {}, application, config = require("./scoringConfig")) => {
  void application;

  const L = config.limits;

  const publication = { total: 0 };
  let publicationSum = 0;
  for (const item of config.publicationItems) {
    const value = clamp(input.scipScore?.[item.key], item.max);
    publication[item.key] = value;
    publicationSum += value;
  }
  publication.total = clamp(publicationSum, L.scipScore);

  const research = { total: 0 };
  let researchSum = 0;
  for (const item of config.researchItems) {
    const value = clamp(input.internationalResearchEvaluationScore?.[item.key], item.max);
    research[item.key] = value;
    researchSum += value;
  }
  research.total = clamp(researchSum, L.researchEvaluation);

  const activity = { total: 0 };
  let activitySum = 0;
  for (const item of config.activityItems) {
    const value = clamp(input.scientificActivity?.[item.key], item.max);
    activity[item.key] = value;
    activitySum += value;
  }
  activity.total = clamp(activitySum, L.activity.total);

  const evaluation = {
    scipScore: publication,
    internationalResearchEvaluationScore: research,
    scientificActivity: activity,
    finalScore: clamp(publication.total + research.total + activity.total, L.finalScore),
  };

  // بيانات المحكّم وملاحظات البنود تُحفظ كما هي (نصوص فقط).
  if (input.reviewer && typeof input.reviewer === "object") {
    const pick = (value) =>
      typeof value === "string" ? value.trim().slice(0, 500) : "";
    evaluation.reviewer = {
      name: pick(input.reviewer.name),
      nationalId: pick(input.reviewer.nationalId),
      mobile: pick(input.reviewer.mobile),
      specialization: pick(input.reviewer.specialization),
      signature: pick(input.reviewer.signature),
    };
  }

  if (input.notes && typeof input.notes === "object" && !Array.isArray(input.notes)) {
    const notes = {};
    for (const [key, value] of Object.entries(input.notes)) {
      if (typeof value !== "string") continue;
      const text = value.trim().slice(0, 1000);
      if (text) notes[key] = text;
    }
    if (Object.keys(notes).length > 0) evaluation.notes = notes;
  }

  return evaluation;
};

module.exports = { clamp, normalizeEvaluation };
