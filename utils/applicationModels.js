// مصدر موحّد لموديلات الطلبات الـ7 + دوال البحث فيها.
// كان المنطق ده متكرر في أكثر من كنترولر (الـAPPLICATION_MODELS ومشتقاته).

const APPLICATION_MODELS = [
  require("../models/scientificPublishing/Application"),
  require("../models/encouraging/general/application"),
  require("../models/encouraging/human/application"),
  require("../models/appreciation/general/application"),
  require("../models/appreciation/human/application"),
  require("../models/superiority/general/application"),
  require("../models/superiority/human/application"),
];

/* بيرجّع أول طلب يلاقيه بالـid عبر الموديلات كلها (lean)، أو null لو مفيش */
// الـids بتاعة الـObjectId فريدة عمليًا بين الكولكشنز، فالـ7 استعلامات
// بتشتغل مع بعض في دور واحد وبنرجّع أول ناتج مش فاضي بترتيب الموديلات.
const findApplicationById = async (applicationId, select = "") => {
  if (!applicationId) return null;
  const apps = await Promise.all(
    APPLICATION_MODELS.map((Model) => {
      let query = Model.findById(applicationId);
      if (select) query = query.select(select);
      return query.lean();
    }),
  );
  return apps.find(Boolean) || null;
};

/* كل الـids للطلبات اللي المحكّم ده مساند عليها (فى أي موديل) */
const getApplicationIdsWhereJudgedBy = async (judgeId) => {
  const results = await Promise.all(
    APPLICATION_MODELS.map((Model) =>
      Model.find({ judgmentIds: judgeId })
        .select("_id")
        .lean(),
    ),
  );
  return results.flat().map((a) => a._id);
};

/* هل فيه أي طلب بيحقق الفلتر ده (فى أي موديل)؟ */
const anyApplicationExists = async (filter) => {
  const results = await Promise.all(
    APPLICATION_MODELS.map((Model) => Model.exists(filter)),
  );
  return results.some(Boolean);
};

module.exports = {
  APPLICATION_MODELS,
  findApplicationById,
  getApplicationIdsWhereJudgedBy,
  anyApplicationExists,
};