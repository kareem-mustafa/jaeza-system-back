const mongoose = require("mongoose");
const { logActivity } = require("../../middleware/activityLogger");
const Award = require("../../models/global/Award");
const Category = require("../../models/global/Category");
const Prize = require("../../models/global/Prize");

// تسمية عربية لكل حالة - تُستخدم في اللوجز ورسائل الأخطاء
const STATUS_LABELS = {
  draft: "مسودة",
  open: "مفتوحة",
  in_progress: "قيد التقييم",
  closed: "مغلقة",
  completed: "مكتملة",
};
/* ------------------------------- addAward ------------------------------- */

const SCIENTIFIC_PUBLISHING_TITLE = "جائزة مساهمة تكليف النشر العلمى";

const addAward = async (req, res) => {
  try {
    let { category, type, title, description, startDate, endDate, status } =
      req.body;

    if (new Date(startDate) >= new Date(endDate)) {
      return res.status(400).json({
        success: false,
        message: "تاريخ البداية لازم يكون قبل تاريخ النهاية",
      });
    }

    const prizeDoc = await Prize.findById(type);
    if (!prizeDoc) {
      return res
        .status(404)
        .json({ success: false, message: "النوع المحدد غير موجود" });
    }

    const isScientificPublishing =
      prizeDoc.title === SCIENTIFIC_PUBLISHING_TITLE;

    if (isScientificPublishing) {
      title = SCIENTIFIC_PUBLISHING_TITLE;
      category = undefined;
    } else {
      const categoryDoc = await Category.findById(category);
      if (!categoryDoc) {
        return res
          .status(404)
          .json({ success: false, message: "الفئة المحددة غير موجودة" });
      }

      if (String(categoryDoc.type) !== String(type)) {
        return res.status(400).json({
          success: false,
          message: "الفئة المحددة لا تنتمي إلى النوع المحدد",
        });
      }
    }

    const award = await Award.create({
      category,
      type,
      title,
      description,
      startDate,
      endDate,
      status: status || "draft",
    });

    await logActivity(req, { action: "awards_POST", details: award });
    return res.status(201).json({
      success: true,
      message: "تم إضافة الجائزة بنجاح",
      data: award,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
/* ------------------------------ updateAward ------------------------------ */
const updateAward = async (req, res) => {
  try {
    const { id } = req.params;
    let { category, type, title, description, startDate, endDate } = req.body;

    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف الجائزة غير صالح" });
    }

    if (new Date(startDate) >= new Date(endDate)) {
      return res.status(400).json({
        success: false,
        message: "تاريخ البداية لازم يكون قبل تاريخ النهاية",
      });
    }

    const prizeDoc = await Prize.findById(type);
    if (!prizeDoc) {
      return res
        .status(404)
        .json({ success: false, message: "النوع المحدد غير موجود" });
    }

    const isScientificPublishing =
      prizeDoc.title === SCIENTIFIC_PUBLISHING_TITLE;

    if (isScientificPublishing) {
      title = SCIENTIFIC_PUBLISHING_TITLE;
      category = undefined;
    } else {
      const categoryDoc = await Category.findById(category);
      if (!categoryDoc) {
        return res
          .status(404)
          .json({ success: false, message: "الفئة المحددة غير موجودة" });
      }
      if (String(categoryDoc.type) !== String(type)) {
        return res.status(400).json({
          success: false,
          message: "الفئة المحددة لا تنتمي إلى النوع المحدد",
        });
      }
    }

    const award = await Award.findByIdAndUpdate(
      id,
      { category, type, title, description, startDate, endDate },
      { returnDocument: "after", runValidators: true },
    );
    if (!award) {
      return res
        .status(404)
        .json({ success: false, message: "الجائزة غير موجودة" });
    }

    await logActivity(req, { action: "awards_*_PUT", details: award });
    return res.status(200).json({
      success: true,
      message: "تم تحديث الجائزة بنجاح",
      data: award,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* --------------------------- updateAwardStatus --------------------------- */
const updateAwardStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status: newStatus } = req.body;

    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف الجائزة غير صالح" });
    }

    if (!STATUS_LABELS[newStatus]) {
      return res
        .status(400)
        .json({ success: false, message: "حالة غير صالحة" });
    }

    const award = await Award.findById(id);
    if (!award) {
      return res
        .status(404)
        .json({ success: false, message: "الجائزة غير موجودة" });
    }

    const currentStatus = award.status;

    if (currentStatus === newStatus) {
      return res.status(400).json({
        success: false,
        message: `الجائزة بالفعل في حالة "${STATUS_LABELS[currentStatus]}"`,
      });
    }

    award.statusHistory.push({
      from: currentStatus,
      to: newStatus,
      changedAt: new Date(),
      changedBy: req.user?._id,
    });

    award.status = newStatus;
    await award.save();

    await logActivity(req, {
      action: "awards_*_status_PATCH",
      event: `تغيير حالة جائزة "${award.title}" من "${STATUS_LABELS[currentStatus]}" إلى "${STATUS_LABELS[newStatus]}"`,
      details: { awardId: award._id, from: currentStatus, to: newStatus },
    });

    return res.status(200).json({
      success: true,
      message: "تم تحديث حالة الجائزة بنجاح",
      data: award,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ------------------------------ deleteAward ------------------------------ */
const deleteAward = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف الجائزة غير صالح" });
    }

    const award = await Award.findByIdAndDelete(id);

    if (!award) {
      return res
        .status(404)
        .json({ success: false, message: "الجائزة غير موجودة" });
    }

    await logActivity(req, { action: "awards_*_DELETE", details: award });
    return res
      .status(200)
      .json({ success: true, message: "تم حذف الجائزة بنجاح" });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ------------------------------- getAward -------------------------------- */
const getAward = async (req, res) => {
  try {
    const awards = await Award.find()
      .populate("category", "title")
      .populate("type", "title")
      .sort({ createdAt: -1 });

    return res.status(200).json({ success: true, data: awards });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ----------------------------- getAwardById ------------------------------ */
const getAwardById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف الجائزة غير صالح" });
    }

    const award = await Award.findById(id)
      .populate("category", "title")
      .populate("type", "title");

    if (!award) {
      return res
        .status(404)
        .json({ success: false, message: "الجائزة غير موجودة" });
    }

    return res.status(200).json({
      success: true,
      data: {
        award,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ------------------------- getAwardByCategoryId -------------------------- */
const getAwardByCategoryId = async (req, res) => {
  try {
    const { categoryId } = req.params;

    if (!mongoose.isValidObjectId(categoryId)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف الفئة غير صالح" });
    }

    const awards = await Award.find({ category: categoryId })
      .populate("category", "title")
      .populate("type", "title")
      .sort({ createdAt: -1 });

    return res.status(200).json({ success: true, data: awards });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* --------------------------- getAwardByTypeId ----------------------------- */
const getAwardByTypeId = async (req, res) => {
  try {
    const { typeId } = req.params;

    if (!mongoose.isValidObjectId(typeId)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف النوع غير صالح" });
    }

    const awards = await Award.find({ type: typeId })
      .populate("category", "title")
      .populate("type", "title")
      .sort({ createdAt: -1 });

    return res.status(200).json({ success: true, data: awards });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ------------------------------ stats ------------------------------ */
const stats = async (req, res) => {
  try {
    const [awardsCount, categoriesCount, prizesCount] = await Promise.all([
      Award.countDocuments(),
      Category.countDocuments(),
      Prize.countDocuments(),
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
    return res.status(500).json({ success: false, message: error.message });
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
