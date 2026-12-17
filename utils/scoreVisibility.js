"use strict";

/**
 * سياسة إظهار الدرجات — مكان واحد لكل العائلات الست بدل ست نسخ.
 *
 * القاعدة (بتوجيه صاحب النظام):
 * - المحكّم يرى تقييمه هو فقط: لا يرى درجات محكّم آخر، ولا أي متوسط.
 * - المتقدّم يرى الدرجة النهائية فقط، ولا يراها إلا بعد انتهاء الطلب.
 * - الدرجة النهائية (finalAvgScore) لا تظهر في حقول الدرجة إلا بعد انتهاء الطلب.
 * - الأدمن ورئيس اللجنة يرون كل شيء.
 */

const PRIVILEGED_ROLES = ["admin", "supervisor"];

// الدرجة النهائية لا تظهر إلا بعد انتهاء الطلب
const FINAL_SCORE_STATUSES = ["finished"];

const isPrivileged = (role) => PRIVILEGED_ROLES.includes(role);

const isFinished = (application) =>
  FINAL_SCORE_STATUSES.includes(String(application?.status || ""));

const canSeeFinalScore = (application, user) =>
  isPrivileged(user?.role) || isFinished(application);

const finalAvgScoreFor = (application, user, computed) =>
  canSeeFinalScore(application, user)
    ? computed ?? application?.finalAvgScore ?? null
    : null;

/**
 * يمرّر ملخّص التقييم على السياسة قبل ما يرجع للعميل:
 * - finalAvgScore محكوم بالحالة
 * - scoreAverages و sectionAverages: للإدارة دائمًا، وللمحكّم والمتقدّم بعد انتهاء الطلب فقط
 * - درجات المحكّمين المستبدلين للإدارة فقط
 * - judgeFinalScores لا تُرسل أبدًا
 */
const shapeSummary = (summary, application, user) => {
  if (!summary) return summary;
  const out = {
    ...summary,
    finalAvgScore: finalAvgScoreFor(application, user, summary?.finalAvgScore),
  };
  delete out.judgeFinalScores;
  // متوسطات البنود: للإدارة دائمًا، وللمحكّم والمتقدّم بعد انتهاء الطلب فقط
  // (وتُعرض في قسم «طريقة احتساب الدرجات» وحده).
  if (!isPrivileged(user?.role)) {
    // المتقدّم والمحكّم لا يعرفان عدد المحكّمين ولا عدّادات التقييم ولا هوية أي محكّم.
    delete out.evaluationsCount;
    delete out.countedEvaluations;
    delete out.totalEvaluationsCount;
    delete out.fourthJudge;
    delete out.replacedJudges;
    if (!isFinished(application)) {
      delete out.scoreAverages;
      delete out.sectionAverages;
    }
  }
  return out;
};

/** يشيل الدرجة النهائية من مستند الطلب قبل ما يوصل لمحكّم أو متقدّم قبل الانتهاء. */
const hideFinalScoreUnlessFinished = (data, user) => {
  if (!data) return data;
  if (!canSeeFinalScore(data, user)) delete data.finalAvgScore;
  return data;
};

module.exports = {
  PRIVILEGED_ROLES,
  FINAL_SCORE_STATUSES,
  isPrivileged,
  isFinished,
  canSeeFinalScore,
  finalAvgScoreFor,
  shapeSummary,
  hideFinalScoreUnlessFinished,
};
