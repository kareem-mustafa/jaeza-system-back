// كنترولر الفئات: إضافة وتعديل وحذف وعرض فئات الجائزة، والفئة لازم تنتمي لنوع جائزة موجود (غير جائزة النشر العلمي).

const mongoose = require("mongoose");
const { logActivity } = require("../../middleware/activityLogger");
const Category = require("../../models/global/Category");
const Prize = require("../../models/global/Prize");
const Award = require("../../models/global/Award");
const { SCIENTIFIC_PUBLISHING_TITLE } = require("../../utils/awardStatus");

const INVALID_ID = "معرف الفئة غير صالح";
const NOT_FOUND = "الفئة غير موجودة";
const SERVER_ERROR = "حدث خطأ في الخادم";

const isValidId = (id) => mongoose.isValidObjectId(id);

/* نوع الجائزة لازم يكون موجود ومش جائزة النشر العلمي (اللي من غير فئات) */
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

/* إضافة فئة لنوع جائزة */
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
      return res
        .status(409)
        .json({ success: false, message: "هذه الفئة مضافة بالفعل لنفس الجائزة" });
    }

    const category = await Category.create({ type, title });
    logActivity(req, { action: "addCategory", details: category });

    return res.status(201).json({
      success: true,
      message: "تم إضافة الفئة بنجاح",
      data: category,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ success: false, message: "هذه الفئة مضافة بالفعل" });
    }
    if (error?.name === "ValidationError") {
      const first = Object.values(error.errors || {})[0];
      return res
        .status(400)
        .json({ success: false, message: first?.message || "بيانات غير صالحة" });
    }
    console.error("category addCategory:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
  }
};

/* تعديل فئة (اسمها أو نوع الجائزة التابعة لها) */
const updateCategory = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, type } = req.body;

    if (!isValidId(id)) {
      return res
        .status(400)
        .json({ success: false, message: INVALID_ID });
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
      return res
        .status(409)
        .json({ success: false, message: "هذه الفئة مضافة بالفعل لنفس الجائزة" });
    }

    const category = await Category.findByIdAndUpdate(
      id,
      { title, type },
      { returnDocument: "after", runValidators: true },
    );
    if (!category) {
      return res
        .status(404)
        .json({ success: false, message: NOT_FOUND });
    }

    logActivity(req, { action: "updateCategory", details: category });

    return res.status(200).json({
      success: true,
      message: "تم تحديث الفئة بنجاح",
      data: category,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ success: false, message: "هذه الفئة مضافة بالفعل" });
    }
    if (error?.name === "ValidationError") {
      const first = Object.values(error.errors || {})[0];
      return res
        .status(400)
        .json({ success: false, message: first?.message || "بيانات غير صالحة" });
    }
    console.error("category updateCategory:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
  }
};

/* حذف فئة (ممنوع لو مستخدمة في جوائز موجودة) */
const deleteCategory = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) {
      return res
        .status(400)
        .json({ success: false, message: INVALID_ID });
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
        .json({ success: false, message: NOT_FOUND });
    }

    logActivity(req, { action: "deleteCategory", details: category });

    return res
      .status(200)
      .json({ success: true, message: "تم حذف الفئة بنجاح" });
  } catch (error) {
    console.error("category deleteCategory:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
  }
};

/* كل الفئات (الأحدث أولاً) */
const getCategory = async (req, res) => {
  try {
    const categories = await Category.find()
      .populate("type", "title")
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({ success: true, data: categories });
  } catch (error) {
    console.error("category getCategory:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
  }
};

/* فئة واحدة */
const getCategoryById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) {
      return res
        .status(400)
        .json({ success: false, message: INVALID_ID });
    }

    const category = await Category.findById(id)
      .populate("type", "title")
      .lean();
    if (!category) {
      return res
        .status(404)
        .json({ success: false, message: NOT_FOUND });
    }

    return res.status(200).json({ success: true, data: category });
  } catch (error) {
    console.error("category getCategoryById:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
  }
};

/* فئات نوع جائزة معيّن */
const getCategoryByTypeId = async (req, res) => {
  try {
    const { typeId } = req.params;

    if (!isValidId(typeId)) {
      return res
        .status(400)
        .json({ success: false, message: INVALID_ID });
    }

    const categories = await Category.find({ type: typeId })
      .populate("type", "title")
      .lean();

    return res.status(200).json({ success: true, data: categories });
  } catch (error) {
    console.error("category getCategoryByTypeId:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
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
