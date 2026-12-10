// أدوات مشترك: APPLICATION_MODELS، findApplicationById، getApplicationIdsWhereJudgedBy، anyApplicationExists.
const APPLICATION_MODELS = [
  require("../models/scientificPublishing/Application"),
  require("../models/encouraging/general/application"),
  require("../models/encouraging/human/application"),
  require("../models/appreciation/general/application"),
  require("../models/appreciation/human/application"),
  require("../models/superiority/general/application"),
  require("../models/superiority/human/application"),
];

 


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