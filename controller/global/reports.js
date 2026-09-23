const mongoose = require("mongoose");
const fs = require("fs");
const Report = require("../../models/global/Report");
const { logActivity } = require("../../middleware/activityLogger");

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

const APPLICANT_FIELDS = "fullName email NID college department";

const reportPopulate = [
  { path: "applicantId", select: APPLICANT_FIELDS },
  { path: "type", select: "title" },
  { path: "category", select: "title" },
  { path: "awardId", select: "title status" },
];

/* ------------------------------ helpers ------------------------------ */
const getRequesterId = (req) => String(req.user._id || req.user.id);

const findApplicationProfile = async (applicationId) => {
  for (const Model of APPLICATION_MODELS) {
    const app = await Model.findById(applicationId)
      .select("applicantId judgmentIds")
      .lean();
    if (app) return app;
  }
  return null;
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

// بيدور على الطلبات اللي فيها بحث/journal entry معين جواها (مش طلب بعينه
// بالـid بتاعه) — مستخدمة لو حابب لاحقًا تعمل "reports by journal id".
const getApplicationIdsWhereAppExists = async (journalId) => {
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
  const scopeKeys = Object.keys(scope);
  const extraKeys = Object.keys(extra);
  if (!scopeKeys.length) return extra;
  if (!extraKeys.length) return scope;

  const hasOverlap = scopeKeys.some((key) => extraKeys.includes(key));
  return hasOverlap ? { $and: [scope, extra] } : { ...scope, ...extra };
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

/* ------------------------------ getReportById ------------------------------ */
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

/* ------------------------------ getAllReports ------------------------------ */
const getAllReports = async (req, res) => {
  try {
    return await listReports(req, res);
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ------------------------------ getReportsByJudge ------------------------------ */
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

/* ------------------------------ getReportsByUser ------------------------------ */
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

/* ------------------------------ getReportsByApplication ------------------------------ */
const getReportsByApplication = async (req, res) => {
  try {
    const { applicationId } = req.params;
    if (!mongoose.isValidObjectId(applicationId)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف الطلب غير صالح" });
    }

    return await listReports(req, res, { applicationId });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ------------------------------ getReportsByAward ------------------------------ */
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

/* ------------------------------ deleteReportById ------------------------------ */
const deleteReportById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف التقرير غير صالح" });
    }

    const report = await Report.findById(id);
    if (!report) {
      return res
        .status(404)
        .json({ success: false, message: "التقرير غير موجود" });
    }

    const diskPath = report.filename
      ? Report.reportDiskPath(report.filename)
      : null;

    await report.deleteOne();

    let fileDeleted = false;
    if (diskPath && fs.existsSync(diskPath)) {
      try {
        await fs.promises.unlink(diskPath);
        fileDeleted = true;
      } catch (unlinkErr) {
        console.error("فشل حذف ملف التقرير من القرص:", unlinkErr.message);
      }
    }

    await logActivity(req, {
      action: "deleteReport",
      details: report.filename || id,
    });

    return res.status(200).json({
      success: true,
      message: "تم حذف التقرير بنجاح",
      fileDeleted,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  getReportById,
  getAllReports,
  getReportsByJudge,
  getReportsByUser,
  getReportsByApplication,
  getReportsByAward,
  deleteReportById,
};