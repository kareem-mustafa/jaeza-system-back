const mongoose = require("mongoose");
const { logActivity } = require("../../middleware/activityLogger");
const Category = require("../../models/global/Category");
const Prize = require("../../models/global/Prize");

/* ------------------------------ addCategory ------------------------------ */
// ملاحظة: صيغة الـ type (ObjectId) وقيمة الـ title (enum) بيتم التحقق منهم
// بالفعل في الـ middleware عن طريق addCategorySchema (zod) قبل ما نوصل هنا.
const addCategory = async (req, res) => {
  try {
    const { title, type } = req.body;

    const prizeExists = await Prize.exists({ _id: type });
    if (!prizeExists) {
      return res
        .status(404)
        .json({ success: false, message: "الجائزة المحددة غير موجودة" });
    }

    // الـ index المركب (type + title) مش unique، فبنتأكد يدويًا إن نفس الفئة
    // مش مضافة قبل كده لنفس الجائزة قبل ما ننشئها
    const duplicate = await Category.exists({ type, title });
    if (duplicate) {
      return res.status(409).json({
        success: false,
        message: "هذه الفئة مضافة بالفعل لنفس الجائزة",
      });
    }

    const category = await Category.create({ title, type });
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
// ملاحظة: updateCategorySchema بيطلب title و type مع بعض (مش partial)،
// فمفيش داعي نتعامل معاهم كـ optional هنا.
const updateCategory = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, type } = req.body;

    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف الفئة غير صالح" });
    }

    const prizeExists = await Prize.exists({ _id: type });
    if (!prizeExists) {
      return res
        .status(404)
        .json({ success: false, message: "الجائزة المحددة غير موجودة" });
    }

    // نفس فكرة addCategory: نتأكد مفيش فئة تانية (غير الحالية) بنفس
    // الـ type + title قبل التعديل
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

/* ------------------------------ getAllCategories ------------------------------ */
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

    const category = await Category.find({ type: typeId }).populate("type", "title");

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
module.exports = {
  addCategory,
  updateCategory,
  deleteCategory,
  getCategory,
  getCategoryById,
  getCategoryByTypeId,
};