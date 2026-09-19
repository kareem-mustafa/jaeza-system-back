const mongoose = require("mongoose");
const Report = require("../../models/global/Report");

const APPLICATION_MODELS = [
  require("../../models/scientificPublishing/Application"),
  require("../../models/encouraging/ApplicationGeneralSector"),
  require("../../models/encouraging/ApplicationHumanSector"),
  require("../../models/appreciation/ApplicationGeneralSector"),
  require("../../models/appreciation/ApplicationHumanSector"),
  require("../../models/superiority/ApplicationGeneralSector"),
  require("../../models/superiority/ApplicationHumanSector"),
];

const RESEARCH_ENTRY_PATHS = [
  "internationalResearchEvaluation._id",
  "internationalResearchEvaluation.journals._id",
  "councilApprovedResearch._id",
];

const getRequesterId = (req) => String(req.user._id || req.user.id);

const APPLICANT_FIELDS = "fullName email NID college department";

const reportPopulate = [
  { path: "applicantId", select: APPLICANT_FIELDS },
  { path: "type", select: "title" },
  { path: "category", select: "title" },
  { path: "awardId", select: "title status" },
];

const findApplicationProfile = async (applicationId) => {
  for (const Model of APPLICATION_MODELS) {
    const app = await Model.findById(applicationId)
      .select("applicantId judgmentIds")
      .lean();
    if (app) return app;
  }
  return null;
};

const getScopeFilter = async (req) => {
  const requesterId = getRequesterId(req);
  const role = req.user.role;

  if (role === "admin" || role === "supervisor") return {};

  if (role === "applicant") return { applicantId: requesterId };

  if (role === "judge") {
    const appIds = await getApplicationIdsWhereJudgedBy(requesterId);
    return { applicationId: { $in: appIds } };
  }

  return null;
};

const mergeFilters = (scope, extra) => {
  if (!Object.keys(scope).length) return extra;
  if (!Object.keys(extra).length) return scope;
  if (scope.applicationId && extra.applicationId) {
    return { $and: [scope, extra] };
  }
  return { ...scope, ...extra };
};

const canAccessReport = async (report, user) => {
  const requesterId = String(user._id || user.id);
  const role = user.role;

  if (role === "admin" || role === "supervisor") return true;

  const app = await findApplicationProfile(report.applicationId);
  if (!app) return false;

  if (String(app.applicantId) === requesterId) return true;

  if (role === "judge") {
    return (app.judgmentIds || []).some((j) => String(j) === requesterId);
  }

  return false;
};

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

const getApplicationIdsWhereJournalExists = async (journalId) => {
  const ids = [];
  for (const Model of APPLICATION_MODELS) {
    for (const entryPath of RESEARCH_ENTRY_PATHS) {
      const apps = await Model.find({ [entryPath]: journalId })
        .select("_id")
        .lean();
      ids.push(...apps.map((a) => a._id));
    }
  }
  return [...new Set(ids.map(String))];
};

const listReports = async (req, res, extra = {}) => {
  const scope = await getScopeFilter(req);
  if (scope === null) {
    return res
      .status(403)
      .json({ success: false, message: "غير مسموح لك بعرض التقارير" });
  }
  const filter = mergeFilters(scope, extra);
  const reports = await Report.find(filter)
    .populate(reportPopulate)
    .sort({ createdAt: -1 });
  return res.status(200).json({ success: true, data: reports });
};

const getReportById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف التقرير غير صالح" });
    }

    const report = await Report.findById(id).populate(reportPopulate);
    if (!report) {
      return res
        .status(404)
        .json({ success: false, message: "التقرير غير موجود" });
    }

    const allowed = await canAccessReport(report, req.user);
    if (!allowed) {
      return res
        .status(403)
        .json({ success: false, message: "غير مسموح لك بعرض هذا التقرير" });
    }

    return res.status(200).json({ success: true, data: report });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const getAllReports = async (req, res) => {
  try {
    return await listReports(req, res);
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const getReportsByJudge = async (req, res) => {
  try {
    const { judgeId } = req.params;
    if (!mongoose.isValidObjectId(judgeId)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف المحكم غير صالح" });
    }

    const applicationIds = await getApplicationIdsWhereJudgedBy(judgeId);
    const extra = applicationIds.length
      ? { applicationId: { $in: applicationIds } }
      : { _id: null };

    return await listReports(req, res, extra);
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const getReportsByUser = async (req, res) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف المستخدم غير صالح" });
    }

    return await listReports(req, res, { applicantId: userId });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const getReportsByJournal = async (req, res) => {
  try {
    const { journalId } = req.params;
    if (!mongoose.isValidObjectId(journalId)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف البحث غير صالح" });
    }

    const applicationIds = await getApplicationIdsWhereJournalExists(journalId);
    const extra = applicationIds.length
      ? { applicationId: { $in: applicationIds } }
      : { _id: null };

    return await listReports(req, res, extra);
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const getReportsByAward = async (req, res) => {
  try {
    const { awardId } = req.params;
    if (!mongoose.isValidObjectId(awardId)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف الجائزة غير صالح" });
    }

    return await listReports(req, res, { awardId });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  getReportById,
  getAllReports,
  getReportsByJudge,
  getReportsByUser,
  getReportsByJournal,
  getReportsByAward,
};