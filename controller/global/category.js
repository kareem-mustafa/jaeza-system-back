const mongoose = require("mongoose");
const { logActivity } = require("../../middleware/activityLogger");
const Category = require("../../models/global/Category");
const Prize = require("../../models/global/Prize");
const Award = require("../../models/global/Award");
const {
  SCIENTIFIC_PUBLISHING_TITLE,
} = require("../../utils/awardStatus");

/* ------------------------- validatePrizeForCategory ------------------------- */
const validatePrizeForCategory = async (type) => {
  const prize = await Prize.findById(type);
  if (!prize) {
    return { error: { status: 404, message: "الجائزة المحددة غير موجودة" } };
  }

  if (prize.title === SCIENTIFIC_PUBLISHING_TITLE) {
    return {
      error: { status: 400, message: "لا يمكن إضافة فئة لهذه الجائزة" },
    };
  }

  return { prize };
};

/* ------------------------------ addCategory ------------------------------ */
const addCategory = async (req, res) => {
  try {
    const { title, type } = req.body;

    const result = await validatePrizeForCategory(type);
    if (result.error) {
      return res
        .status(result.error.status)
        .json({ success: false, message: result.error.message });
    }

    const duplicate = await Category.exists({ type, title });
    if (duplicate) {
      return res.status(409).json({
        success: false,
        message: "هذه الفئة مضافة بالفعل لنفس الجائزة",
      });
    }

    const category = await Category.create({ type, title });
    await logActivity(req, { action: "addCategory", details: category });
    return res.status(201).json({
      success: true,
      message: "تم إضافة الفئة بنجاح",
      data: category,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "هذه الفئة مضافة بالفعل",
      });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ------------------------------ updateCategory ------------------------------ */
const updateCategory = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, type } = req.body;

    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف الفئة غير صالح" });
    }

    const result = await validatePrizeForCategory(type);
    if (result.error) {
      return res
        .status(result.error.status)
        .json({ success: false, message: result.error.message });
    }

    const duplicate = await Category.exists({
      type,
      title,
      _id: { $ne: id },
    });
    if (duplicate) {
      return res.status(409).json({
        success: false,
        message: "هذه الفئة مضافة بالفعل لنفس الجائزة",
      });
    }

    const category = await Category.findByIdAndUpdate(
      id,
      { title, type },
      { returnDocument: "after", runValidators: true },
    );

    if (!category) {
      return res
        .status(404)
        .json({ success: false, message: "الفئة غير موجودة" });
    }

    await logActivity(req, { action: "updateCategory", details: category });
    return res.status(200).json({
      success: true,
      message: "تم تحديث الفئة بنجاح",
      data: category,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "هذه الفئة مضافة بالفعل",
      });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ------------------------------ deleteCategory ------------------------------ */
const deleteCategory = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف الفئة غير صالح" });
    }

    if (await Award.exists({ category: id })) {
      return res.status(409).json({
        success: false,
        message: "لا يمكن حذف الفئة لأنها مستخدمة في جوائز موجودة",
      });
    }

    const category = await Category.findByIdAndDelete(id);

    if (!category) {
      return res
        .status(404)
        .json({ success: false, message: "الفئة غير موجودة" });
    }

    await logActivity(req, { action: "deleteCategory", details: category });
    return res
      .status(200)
      .json({ success: true, message: "تم حذف الفئة بنجاح" });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ------------------------------ getCategory ------------------------------ */
const getCategory = async (req, res) => {
  try {
    const categories = await Category.find()
      .populate("type", "title")
      .sort({ createdAt: -1 });
    return res.status(200).json({
      success: true,
      data: categories,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ------------------------------ getCategoryById ------------------------------ */
const getCategoryById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف الفئة غير صالح" });
    }

    const category = await Category.findById(id).populate("type", "title");

    if (!category) {
      return res
        .status(404)
        .json({ success: false, message: "الفئة غير موجودة" });
    }

    return res.status(200).json({
      success: true,
      data: category,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ------------------------------ getCategoryByTypeId ------------------------------ */
const getCategoryByTypeId = async (req, res) => {
  try {
    const { typeId } = req.params;

    if (!mongoose.isValidObjectId(typeId)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف الفئة غير صالح" });
    }

    const categories = await Category.find({ type: typeId }).populate(
      "type",
      "title",
    );

    return res.status(200).json({
      success: true,
      data: categories,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  addCategory,
  updateCategory,
  deleteCategory,
  getCategory,
  getCategoryById,
  getCategoryByTypeId,
};