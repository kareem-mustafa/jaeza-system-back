const mongoose = require("mongoose");
const { GLOBAL_ERRORS } = require("../../config/formRules");
const { logActivity } = require("../../middleware/activityLogger");
const Award = require("../../models/global/Award");
const Category = require("../../models/global/Category");
const Prize = require("../../models/global/Prize");
const User = require("../../models/global/User");
const { anyApplicationExists } = require("../../utils/applicationModels");
const { sendNotificationToUsers } = require("./notifications");
const {
  AWARD_STATUS,
  AWARD_STATUS_LABELS,
  SCIENTIFIC_PUBLISHING_TITLE,
} = require("../../utils/awardStatus");

const isValidId = (id) => mongoose.isValidObjectId(id);

const hasInvalidDateRange = (startDate, endDate) =>
  new Date(startDate) >= new Date(endDate);

const populateRefs = (query) =>
  query.populate("category", "title").populate("type", "title");

const isScientificPublishingType = async (typeId) => {
  if (!typeId) return false;
  const prizeDoc = await Prize.findById(typeId).select("title").lean();
  return prizeDoc?.title === SCIENTIFIC_PUBLISHING_TITLE;
};

const validateAwardTypeAndCategory = async ({ type, category }) => {
  const [prizeDoc, categoryDoc] = await Promise.all([
    Prize.findById(type).select("title").lean(),
    category && isValidId(category)
      ? Category.findById(category).select("type").lean()
      : null,
  ]);
  if (!prizeDoc) {
    return { error: { status: 404, code: "AWARD_TYPE_NOT_FOUND" } };
  }

  const isScientificPublishing = prizeDoc.title === SCIENTIFIC_PUBLISHING_TITLE;
  if (isScientificPublishing) {
    return { isScientificPublishing, category: undefined };
  }

  if (!categoryDoc) {
    return { error: { status: 404, code: "AWARD_CATEGORY_NOT_FOUND" } };
  }

  if (String(categoryDoc.type) !== String(type)) {
    return { error: { status: 400, code: "AWARD_CATEGORY_MISMATCH" } };
  }

  return { isScientificPublishing, category };
};

const notifyAwardOpen = async (award) => {
  try {
    const users = await User.find({ isActive: true }).select("_id role").lean();
    if (users.length === 0) return;

    // عند اختيار الإشعار ينتقل المستخدم لصفحة تفاصيل الجائزة المفتوحة
    // (`/<role>/award-details?awardId=<id>`) — رابط خاص بكل دور حتى لا
    // يصطدم المحكم/الإدارة بـRoleGuard (كان رابط المتقدم يُرسل للكل).
    const linkByRole = {
      applicant: `applicant/award-details?awardId=${award._id}`,
      judge: `judge/award-details?awardId=${award._id}`,
      admin: `admin/award-details?awardId=${award._id}`,
      supervisor: `supervisor/award-details?awardId=${award._id}`,
    };

    const userIdsByRole = new Map();
    for (const user of users) {
      if (!linkByRole[user.role]) continue;
      if (!userIdsByRole.has(user.role)) userIdsByRole.set(user.role, []);
      userIdsByRole.get(user.role).push(user._id);
    }

    await Promise.allSettled(
      [...userIdsByRole.entries()].map(([role, userIds]) =>
        sendNotificationToUsers({
          userIds,
          title: "فتح باب التقديم",
          message: `تم فتح باب التقديم على جائزة "${award.title}"`,
          notificationType: "AWARD_OPEN",
          category: award.category,
          type: award.type,
          awardId: award._id,
          link: linkByRole[role],
        }),
      ),
    );
  } catch (error) {
    console.error("award notifyAwardOpen:", String(award?._id), error?.message);
  }
};

const addAward = async (req, res, next) => {
  try {
    const { category, type, title, description, startDate, endDate, year } =
      req.body;
    const status = req.body.status || AWARD_STATUS.DRAFT;

    if (!AWARD_STATUS_LABELS[status]) {
      return res.status(400).json({ success: false, code: "AWARD_INVALID_STATUS", ...GLOBAL_ERRORS.AWARD_INVALID_STATUS });
    }
    if (hasInvalidDateRange(startDate, endDate)) {
      return res.status(400).json({ success: false, code: "AWARD_INVALID_DATE_RANGE", ...GLOBAL_ERRORS.AWARD_INVALID_DATE_RANGE });
    }

    const result = await validateAwardTypeAndCategory({ type, category });
    if (result.error) {
      return res.status(result.error.status).json({ success: false, code: result.error.code, ...GLOBAL_ERRORS[result.error.code] });
    }

    if (status === AWARD_STATUS.GRIEVANCE && !result.isScientificPublishing) {
      return res.status(400).json({ success: false, code: "GRIEVANCE_STATUS_SP_ONLY", ...GLOBAL_ERRORS.GRIEVANCE_STATUS_SP_ONLY });
    }

    const award = await Award.create({
      category: result.category,
      type,
      title,
      description,
      startDate,
      endDate,
      year,
      status,
    });

    logActivity(req, { action: "awards_POST", details: award });

    if (award.status === AWARD_STATUS.OPEN) {
      notifyAwardOpen(award);
    }

    return res.status(201).json({
      success: true,
      message: "تم إضافة الجائزة بنجاح",
      data: award,
    });
  } catch (error) {
    return next(error);
  }
};

const updateAward = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { category, type, title, description, startDate, endDate, year } =
      req.body;

    if (!isValidId(id)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    if (hasInvalidDateRange(startDate, endDate)) {
      return res.status(400).json({ success: false, code: "AWARD_INVALID_DATE_RANGE", ...GLOBAL_ERRORS.AWARD_INVALID_DATE_RANGE });
    }

    const [result, existing] = await Promise.all([
      validateAwardTypeAndCategory({ type, category }),
      Award.findById(id).select("status").lean(),
    ]);
    if (result.error) {
      return res.status(result.error.status).json({ success: false, code: result.error.code, ...GLOBAL_ERRORS[result.error.code] });
    }

    if (!existing) {
      return res.status(404).json({ success: false, code: "AWARD_NOT_FOUND", ...GLOBAL_ERRORS.AWARD_NOT_FOUND });
    }
    if (
      existing.status === AWARD_STATUS.GRIEVANCE &&
      !result.isScientificPublishing
    ) {
      return res.status(400).json({ success: false, code: "GRIEVANCE_STATUS_SP_ONLY", ...GLOBAL_ERRORS.GRIEVANCE_STATUS_SP_ONLY });
    }

    const update = {
      $set: { type, title, description, startDate, endDate },
    };

    if (year !== undefined) update.$set.year = year ?? null;
    if (result.category) {
      update.$set.category = result.category;
    } else {
      update.$unset = { category: 1 };
    }

    const award = await Award.findByIdAndUpdate(id, update, {
      returnDocument: "after",
      runValidators: true,
    });
    if (!award) {
      return res.status(404).json({ success: false, code: "AWARD_NOT_FOUND", ...GLOBAL_ERRORS.AWARD_NOT_FOUND });
    }

    logActivity(req, { action: "awards_*_PUT", details: award });

    return res.status(200).json({
      success: true,
      message: "تم تحديث الجائزة بنجاح",
      data: award,
    });
  } catch (error) {
    return next(error);
  }
};

const updateAwardStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status: newStatus } = req.body;

    if (!isValidId(id)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }
    if (!AWARD_STATUS_LABELS[newStatus]) {
      return res.status(400).json({ success: false, code: "AWARD_INVALID_STATUS", ...GLOBAL_ERRORS.AWARD_INVALID_STATUS });
    }

    const award = await Award.findById(id);
    if (!award) {
      return res.status(404).json({ success: false, code: "AWARD_NOT_FOUND", ...GLOBAL_ERRORS.AWARD_NOT_FOUND });
    }

    const currentStatus = award.status;
    if (currentStatus === newStatus) {
      return res.status(400).json({ success: false, code: "AWARD_SAME_STATUS", ...GLOBAL_ERRORS.AWARD_SAME_STATUS });
    }

    if (
      newStatus === AWARD_STATUS.GRIEVANCE &&
      !(await isScientificPublishingType(award.type))
    ) {
      return res.status(400).json({ success: false, code: "GRIEVANCE_STATUS_SP_ONLY", ...GLOBAL_ERRORS.GRIEVANCE_STATUS_SP_ONLY });
    }

    award.statusHistory.push({
      from: currentStatus,
      to: newStatus,
      changedAt: new Date(),
      changedBy: req.user?._id,
    });
    award.status = newStatus;
    await award.save();

    logActivity(req, {
      action: "awards_*_status_PATCH",
      event: `تغيير حالة جائزة "${award.title}" من "${AWARD_STATUS_LABELS[currentStatus]}" إلى "${AWARD_STATUS_LABELS[newStatus]}"`,
      details: { awardId: award._id, from: currentStatus, to: newStatus },
    });

    if (newStatus === AWARD_STATUS.OPEN) {
      notifyAwardOpen(award);
    }

    return res.status(200).json({
      success: true,
      message: "تم تحديث حالة الجائزة بنجاح",
      data: award,
    });
  } catch (error) {
    return next(error);
  }
};

const deleteAward = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }

    if (await anyApplicationExists({ awardId: id })) {
      return res.status(409).json({ success: false, code: "AWARD_HAS_APPLICATIONS", ...GLOBAL_ERRORS.AWARD_HAS_APPLICATIONS });
    }

    const award = await Award.findByIdAndDelete(id);
    if (!award) {
      return res.status(404).json({ success: false, code: "AWARD_NOT_FOUND", ...GLOBAL_ERRORS.AWARD_NOT_FOUND });
    }

    logActivity(req, { action: "awards_*_DELETE", details: award });

    return res
      .status(200)
      .json({ success: true, message: "تم حذف الجائزة بنجاح" });
  } catch (error) {
    return next(error);
  }
};

const getAward = async (req, res, next) => {
  try {
    const awards = await populateRefs(Award.find()).sort({ createdAt: -1 }).lean();
    return res.status(200).json({ success: true, data: awards });
  } catch (error) {
    return next(error);
  }
};

const getAwardById = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }

    const award = await populateRefs(Award.findById(id)).lean();
    if (!award) {
      return res.status(404).json({ success: false, code: "AWARD_NOT_FOUND", ...GLOBAL_ERRORS.AWARD_NOT_FOUND });
    }

    return res.status(200).json({ success: true, data: { award } });
  } catch (error) {
    return next(error);
  }
};

const getAwardByCategoryId = async (req, res, next) => {
  try {
    const { categoryId } = req.params;

    if (!isValidId(categoryId)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }

    const awards = await populateRefs(
      Award.find({ category: categoryId }),
    )
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({ success: true, data: awards });
  } catch (error) {
    return next(error);
  }
};

const getAwardByTypeId = async (req, res, next) => {
  try {
    const { typeId } = req.params;

    if (!isValidId(typeId)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }

    const awards = await populateRefs(Award.find({ type: typeId }))
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({ success: true, data: awards });
  } catch (error) {
    return next(error);
  }
};

const stats = async (req, res, next) => {
  try {
    const [awardsCount, categoriesCount, prizesCount] = await Promise.all([
      Award.estimatedDocumentCount(),
      Category.estimatedDocumentCount(),
      Prize.estimatedDocumentCount(),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        awards: awardsCount,
        categories: categoriesCount,
        prizes: prizesCount,
        total: awardsCount + categoriesCount + prizesCount,
      },
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  addAward,
  updateAward,
  updateAwardStatus,
  deleteAward,
  getAward,
  getAwardById,
  getAwardByCategoryId,
  getAwardByTypeId,
  stats,
};