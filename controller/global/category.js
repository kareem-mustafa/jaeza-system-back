// كنترولر الفئات: إضافة وتعديل وحذف وعرض فئات الجائزة، والفئة لازم تنتمي لنوع جائزة موجود (غير جائزة النشر العلمي).

const mongoose = require("mongoose");
const { GLOBAL_ERRORS } = require("../../config/formRules");
const { logActivity } = require("../../middleware/activityLogger");
const Category = require("../../models/global/Category");
const Prize = require("../../models/global/Prize");
const Award = require("../../models/global/Award");
const { SCIENTIFIC_PUBLISHING_TITLE } = require("../../utils/awardStatus");

const isValidId = (id) => mongoose.isValidObjectId(id);

/* نوع الجائزة لازم يكون موجود ومش جائزة النشر العلمي (اللي من غير فئات) */
const validatePrizeForCategory = async (type) => {
  const prize = await Prize.findById(type).select("title").lean();
  if (!prize) {
    return { error: { status: 404, code: "PRIZE_NOT_FOUND" } };
  }

  if (prize.title === SCIENTIFIC_PUBLISHING_TITLE) {
    return {
      error: { status: 400, code: "CATEGORY_NOT_ALLOWED" },
    };
  }

  return { prize };
};

const addCategory = async (req, res, next) => {
  try {
    const { title, type } = req.body;

    const [result, duplicate] = await Promise.all([
      validatePrizeForCategory(type),
      Category.exists({ type, title }),
    ]);
    if (result.error) {
      return res.status(result.error.status).json({ success: false, code: result.error.code, ...GLOBAL_ERRORS[result.error.code] });
    }
    if (duplicate) {
      return res.status(409).json({ success: false, code: "CATEGORY_EXISTS_FOR_PRIZE", ...GLOBAL_ERRORS.CATEGORY_EXISTS_FOR_PRIZE });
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
      return res.status(409).json({ success: false, code: "CATEGORY_EXISTS_FOR_PRIZE", ...GLOBAL_ERRORS.CATEGORY_EXISTS_FOR_PRIZE });
    }
    return next(error);
  }
};

/* تعديل فئة (اسمها أو نوع الجائزة التابعة لها) */
const updateCategory = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { title, type } = req.body;

    if (!isValidId(id)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }

    const [result, duplicate] = await Promise.all([
      validatePrizeForCategory(type),
      Category.exists({ type, title, _id: { $ne: id } }),
    ]);
    if (result.error) {
      return res.status(result.error.status).json({ success: false, code: result.error.code, ...GLOBAL_ERRORS[result.error.code] });
    }
    if (duplicate) {
      return res.status(409).json({ success: false, code: "CATEGORY_EXISTS_FOR_PRIZE", ...GLOBAL_ERRORS.CATEGORY_EXISTS_FOR_PRIZE });
    }

    const category = await Category.findByIdAndUpdate(
      id,
      { title, type },
      { returnDocument: "after", runValidators: true },
    );
    if (!category) {
      return res.status(404).json({ success: false, code: "CATEGORY_NOT_FOUND", ...GLOBAL_ERRORS.CATEGORY_NOT_FOUND });
    }

    logActivity(req, { action: "updateCategory", details: category });

    return res.status(200).json({
      success: true,
      message: "تم تحديث الفئة بنجاح",
      data: category,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ success: false, code: "CATEGORY_EXISTS_FOR_PRIZE", ...GLOBAL_ERRORS.CATEGORY_EXISTS_FOR_PRIZE });
    }
    return next(error);
  }
};

/* حذف فئة (ممنوع لو مستخدمة في جوائز موجودة) */
const deleteCategory = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }

    if (await Award.exists({ category: id })) {
      return res.status(409).json({ success: false, code: "CATEGORY_IN_USE", ...GLOBAL_ERRORS.CATEGORY_IN_USE });
    }

    const category = await Category.findByIdAndDelete(id);
    if (!category) {
      return res.status(404).json({ success: false, code: "CATEGORY_NOT_FOUND", ...GLOBAL_ERRORS.CATEGORY_NOT_FOUND });
    }

    logActivity(req, { action: "deleteCategory", details: category });

    return res
      .status(200)
      .json({ success: true, message: "تم حذف الفئة بنجاح" });
  } catch (error) {
    return next(error);
  }
};

const getCategory = async (req, res, next) => {
  try {
    const categories = await Category.find()
      .populate("type", "title")
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({ success: true, data: categories });
  } catch (error) {
    return next(error);
  }
};

const getCategoryById = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }

    const category = await Category.findById(id)
      .populate("type", "title")
      .lean();
    if (!category) {
      return res.status(404).json({ success: false, code: "CATEGORY_NOT_FOUND", ...GLOBAL_ERRORS.CATEGORY_NOT_FOUND });
    }

    return res.status(200).json({ success: true, data: category });
  } catch (error) {
    return next(error);
  }
};

/* فئات نوع جائزة معيّن */
const getCategoryByTypeId = async (req, res, next) => {
  try {
    const { typeId } = req.params;

    if (!isValidId(typeId)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }

    const categories = await Category.find({ type: typeId })
      .populate("type", "title")
      .lean();

    return res.status(200).json({ success: true, data: categories });
  } catch (error) {
    return next(error);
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