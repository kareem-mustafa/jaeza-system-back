const { ARBITRATOR_SLOT } = require("../config/arbitration");

const idOf = (ref) => String(ref?._id || ref || "");

const progressOf = (application, judgeId) =>
  (application?.judgeProgress || []).find((entry) => idOf(entry?.judgeId) === judgeId) || null;

const isFourthJudge = (application, userId) => {
  if (!userId) return false;
  return progressOf(application, String(userId))?.slot === ARBITRATOR_SLOT.FOURTH;
};

const primaryJudgeIds = (application) =>
  (application?.judgeProgress || [])
    .filter((entry) => (entry?.slot || ARBITRATOR_SLOT.PRIMARY) === ARBITRATOR_SLOT.PRIMARY)
    .map((entry) => idOf(entry?.judgeId))
    .filter(Boolean);

const fourthJudgeId = (application) => {
  const entry = (application?.judgeProgress || []).find(
    (item) => item?.slot === ARBITRATOR_SLOT.FOURTH,
  );
  return entry ? idOf(entry.judgeId) : null;
};

const mergeJudgeProgress = (application, judgeIds, makeDefault, { fourthId = null } = {}) => {
  const previous = new Map(
    (application.judgeProgress || []).map((item) => [idOf(item.judgeId), item]),
  );

  const next = judgeIds.map((judgeId, index) => {
    const existing = previous.get(String(judgeId));
    const slot =
      String(judgeId) === String(fourthId) || index >= 3
        ? ARBITRATOR_SLOT.FOURTH
        : ARBITRATOR_SLOT.PRIMARY;
    return existing ? { ...existing, slot } : { ...makeDefault(judgeId), slot };
  });

  application.judgeProgress = next;
  return application.judgeProgress;
};

/**
 * أقصى عدد محكّمين مسموح لهذا الطلب: أربعة فقط إذا كان المحكّم الرابع
 * مؤهّلًا أو موجودًا أصلًا وتم الإبقاء عليه، وإلا ثلاثة.
 * نفس الشرط يُستخدم في الـvalidator وفي الـcontroller.
 */
const maxJudgesFor = (application, judgeIds = [], judgesCount = 3) => {
  const ids = (Array.isArray(judgeIds) ? judgeIds : []).map(String);
  const existingFourthId = fourthJudgeId(application);
  const keepsFourth = !!existingFourthId && ids.includes(existingFourthId);
  return keepsFourth || application?.fourthJudgeEligible
    ? judgesCount + 1
    : judgesCount;
};

module.exports = {
  maxJudgesFor,
  isFourthJudge,
  primaryJudgeIds,
  fourthJudgeId,
  mergeJudgeProgress,
  ARBITRATOR_SLOT,
};
