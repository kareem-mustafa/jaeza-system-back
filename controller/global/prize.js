// كنترولر أنواع الجوائز: إضافة وتعديل وحذف وعرض الأنواع (عنوان النوع فريد).

const mongoose = require("mongoose");
const { GLOBAL_ERRORS } = require("../../config/formRules");
const { logActivity } = require("../../middleware/activityLogger");
const Prize = require("../../models/global/Prize");
const Award = require("../../models/global/Award");

const isValidId = (id) => mongoose.isValidObjectId(id);

const addPrize = async (req, res, next) => {
  try {
    const { title } = req.body;

    const prize = await Prize.create({ title });
    logActivity(req, { action: "addPrize", details: prize });

    return res.status(201).json({
      success: true,
      message: "تم إضافة الجائزة بنجاح",
      data: prize,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ success: false, code: "PRIZE_EXISTS", ...GLOBAL_ERRORS.PRIZE_EXISTS });
    }
    return next(error);
  }
};

const updatePrize = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { title } = req.body;

    if (!isValidId(id)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }

    const prize = await Prize.findByIdAndUpdate(
      id,
      { title },
      { returnDocument: "after", runValidators: true },
    );
    if (!prize) {
      return res.status(404).json({ success: false, code: "PRIZE_NOT_FOUND", ...GLOBAL_ERRORS.PRIZE_NOT_FOUND });
    }

    logActivity(req, { action: "updatePrize", details: prize });

    return res.status(200).json({
      success: true,
      message: "تم تحديث الجائزة بنجاح",
      data: prize,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ success: false, code: "PRIZE_EXISTS", ...GLOBAL_ERRORS.PRIZE_EXISTS });
    }
    return next(error);
  }
};

/* حذف نوع جائزة (ممنوع لو مستخدم في جوائز موجودة) */
const deletePrize = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }

    if (await Award.exists({ type: id })) {
      return res.status(409).json({ success: false, code: "PRIZE_TYPE_IN_USE", ...GLOBAL_ERRORS.PRIZE_TYPE_IN_USE });
    }

    const prize = await Prize.findByIdAndDelete(id);
    if (!prize) {
      return res.status(404).json({ success: false, code: "PRIZE_NOT_FOUND", ...GLOBAL_ERRORS.PRIZE_NOT_FOUND });
    }

    logActivity(req, { action: "deletePrize", details: prize });

    return res
      .status(200)
      .json({ success: true, message: "تم حذف الجائزة بنجاح" });
  } catch (error) {
    return next(error);
  }
};

const getPrize = async (req, res, next) => {
  try {
    const prizes = await Prize.find().sort({ createdAt: -1 }).lean();
    return res.status(200).json({ success: true, data: prizes });
  } catch (error) {
    return next(error);
  }
};

const getPrizeById = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }

    const prize = await Prize.findById(id).lean();
    if (!prize) {
      return res.status(404).json({ success: false, code: "PRIZE_NOT_FOUND", ...GLOBAL_ERRORS.PRIZE_NOT_FOUND });
    }

    return res.status(200).json({ success: true, data: prize });
  } catch (error) {
    return next(error);
  }
};

const getPrizeByTitle = async (req, res, next) => {
  try {
    const { title } = req.params;

    const prizes = await Prize.find({ title }).sort({ createdAt: -1 }).lean();
    if (!prizes.length) {
      return res.status(404).json({ success: false, code: "PRIZE_NOT_FOUND", ...GLOBAL_ERRORS.PRIZE_NOT_FOUND });
    }

    return res.status(200).json({ success: true, data: prizes });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  addPrize,
  updatePrize,
  deletePrize,
  getPrize,
  getPrizeById,
  getPrizeByTitle,
};