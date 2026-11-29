"use strict";

// تطبيع تقييم المحكّم — نسخة مقصوصة على السقوف، لجوائز العلوم الإنسانية.
// كل محكّم يدخل درجته لكل بند (0..max)، والسقوف والبنود في scoringConfig،
// والدرجة النهائية = متوسط تقييمات المحكّمين، بلا أي حساب من السيرفر.

const clamp = (value, max) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return max === undefined ? n : Math.min(n, max);
};

// الإعدادات (السقوف والبنود) افتراضيًا من ملف إعدادات الجائزة نفسها،
// حتى لا يفشل الحفظ لو نادى الكنترولر الدالة بدون تمريرها.
const normalizeEvaluation = (
  input = {},
  application,
  config = require("./scoringConfig"),
) => {
  void application;

  // أ-1 وأ-2 حقلان منفصلان بسقفيهما وفق الورقة
  const councilCap = config.limits.councilCap ?? config.limits.publishing;
  const internationalCap = config.limits.internationalCap ?? config.limits.publishing;
  const council = clamp(input.councilApprovedResearchScore, councilCap);
  const international = clamp(input.internationalResearchScore, internationalCap);
  const evaluation = {
    councilApprovedResearchScore: council,
    internationalResearchScore: international,
  };

  if (config.limits.researchEvaluation) {
    const limits = config.limits.researchEvaluation;
    const type = clamp(
      input.internationalResearchEvaluationScore?.researchTypeScore,
      limits.researchTypeScore,
    );
    const role = clamp(
      input.internationalResearchEvaluationScore?.researchRoleScore,
      limits.researchRoleScore,
    );
    evaluation.internationalResearchEvaluationScore = {
      researchTypeScore: type,
      researchRoleScore: role,
      total: clamp(type + role, limits.total),
    };
  }

  const activity = { total: 0 };
  let activitySum = 0;
  for (const item of config.activityItems) {
    const value = clamp(input.scientificActivity?.[item.key], item.max);
    activity[item.key] = value;
    activitySum += value;
  }
  activity.total = clamp(activitySum, config.limits.activity.total);
  evaluation.scientificActivity = activity;

  if (config.limits.community) {
    const limits = config.limits.community;
    const community = clamp(
      input.communityActivities?.communityActivitiesSub,
      limits.communityActivitiesSub,
    );
    const admin = clamp(
      input.communityActivities?.administrativePositions,
      limits.administrativePositions,
    );
    evaluation.communityActivities = {
      communityActivitiesSub: community,
      administrativePositions: admin,
      total: clamp(community + admin, limits.total),
    };
  }

  evaluation.finalScore = clamp(
    council +
      international +
      (evaluation.internationalResearchEvaluationScore?.total || 0) +
      activity.total +
      (evaluation.communityActivities?.total || 0),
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
