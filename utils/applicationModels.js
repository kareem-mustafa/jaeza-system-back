// مصدر موحّد لموديلات الطلبات الـ7 + دوال البحث فيها.
// كان المنطق ده متكرر في أكثر من كنترولر (الـAPPLICATION_MODELS ومشتقاته).

const APPLICATION_MODELS = [
  require("../models/scientificPublishing/Application"),
  require("../models/encouraging/ApplicationGeneralSector"),
  require("../models/encouraging/ApplicationHumanSector"),
  require("../models/appreciation/ApplicationGeneralSector"),
  require("../models/appreciation/ApplicationHumanSector"),
  require("../models/superiority/ApplicationGeneralSector"),
  require("../models/superiority/ApplicationHumanSector"),
];

/* بيرجّع أول طلب يلاقيه بالـid عبر الموديلات كلها (lean)، أو null لو مفيش */
const findApplicationById = async (applicationId, select = "") => {
  if (!applicationId) return null;
  for (const Model of APPLICATION_MODELS) {
    let query = Model.findById(applicationId);
    if (select) query = query.select(select);
    const app = await query.lean();
    if (app) return app;
  }
  return null;
};

/* كل الـids للطلبات اللي المحكّم ده مساند عليها (فى أي موديل) */
const getApplicationIdsWhereJudgedBy = async (judgeId) => {
  const ids = [];
  for (const Model of APPLICATION_MODELS) {
    const apps = await Model.find({ judgmentIds: judgeId })
      .select("_id")
      .lean();
    ids.push(...apps.map((a) => a._id));
  }
  return ids;
};

/* هل فيه أي طلب بيحقق الفلتر ده (فى أي موديل)؟ */
const anyApplicationExists = async (filter) => {
  for (const Model of APPLICATION_MODELS) {
    if (await Model.exists(filter)) return true;
  }
  return false;
};

module.exports = {
  APPLICATION_MODELS,
  findApplicationById,
  getApplicationIdsWhereJudgedBy,
  anyApplicationExists,
};