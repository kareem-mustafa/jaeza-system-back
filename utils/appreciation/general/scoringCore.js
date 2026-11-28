"use strict";

// تطبيع تقييم المحكّم — نسخة مقصوصة على السقوف، لجائزة التقديرية (القطاع العلمي).
// كل محكّم يدخل درجته لكل بند (0..max) بنفسه، والسقوف والبنود في scoringConfig،
// والمجاميع (القسم والإجمالي) تُحسب من مدخلات المحكّم فقط — بلا أي درجة مقترحة.

const clamp = (value, max) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return max === undefined ? n : Math.min(n, max);
};

const normalizeEvaluation = (input = {}, application, config) => {
  void application;

  const scipLimits = config.limits.scipScore;
  const hindexScore = clamp(input.scipScore?.hindexScore, scipLimits.hindexScore);
  const citationsScore = clamp(input.scipScore?.citationsScore, scipLimits.citationsScore);
  const evaluation = {
    scipScore: {
      hindexScore,
      citationsScore,
      total: clamp(hindexScore + citationsScore, scipLimits.total),
    },
  };

  const activity = { total: 0 };
  let activitySum = 0;
  for (const item of config.activityItems) {
    const value = clamp(input.scientificActivity?.[item.key], item.max);
    activity[item.key] = value;
    activitySum += value;
  }
  activity.total = clamp(activitySum, config.limits.scientificActivity.total);
  evaluation.scientificActivity = activity;

  const communityLimits = config.limits.communityActivity;
  const communityActivitySub = clamp(
    input.communityActivity?.communityActivitySub,
    communityLimits.communityActivitySub,
  );
  const administrativePositions = clamp(
    input.communityActivity?.administrativePositions,
    communityLimits.administrativePositions,
  );
  evaluation.communityActivity = {
    communityActivitySub,
    administrativePositions,
    total: clamp(communityActivitySub + administrativePositions, communityLimits.total),
  };

  evaluation.finalScore = clamp(
    evaluation.scipScore.total +
      activity.total +
      evaluation.communityActivity.total,
    config.limits.finalScore,
  );

  // بيانات المحكّم وملاحظات البنود تُحفظ كما هي (نصوص فقط).
  if (input.reviewer && typeof input.reviewer === 'object') {
    const pick = (value) =>
      typeof value === 'string' ? value.trim().slice(0, 500) : '';
    evaluation.reviewer = {
      name: pick(input.reviewer.name),
      nationalId: pick(input.reviewer.nationalId),
      mobile: pick(input.reviewer.mobile),
      specialization: pick(input.reviewer.specialization),
      signature: pick(input.reviewer.signature),
    };
  }

  if (input.notes && typeof input.notes === 'object' && !Array.isArray(input.notes)) {
    const notes = {};
    for (const [key, value] of Object.entries(input.notes)) {
      if (typeof value !== 'string') continue;
      const text = value.trim().slice(0, 1000);
      if (text) notes[key] = text;
    }
    if (Object.keys(notes).length > 0) evaluation.notes = notes;
  }

  return evaluation;
};

module.exports = { clamp, normalizeEvaluation };
