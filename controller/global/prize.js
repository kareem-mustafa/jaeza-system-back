// كنترولر أنواع الجوائز: إضافة وتعديل وحذف وعرض الأنواع (عنوان النوع فريد).

const mongoose = require("mongoose");
const { logActivity } = require("../../middleware/activityLogger");
const Prize = require("../../models/global/Prize");
const Award = require("../../models/global/Award");

const INVALID_ID = "معرف الجائزة غير صالح";
const NOT_FOUND = "الجائزة غير موجودة";
const SERVER_ERROR = "حدث خطأ في الخادم";

const isValidId = (id) => mongoose.isValidObjectId(id);

/* إضافة نوع جائزة */
const addPrize = async (req, res) => {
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
      return res.status(409).json({ success: false, message: "هذه الجائزة مضافة بالفعل" });
    }
    if (error?.name === "ValidationError") {
      const first = Object.values(error.errors || {})[0];
      return res
        .status(400)
        .json({ success: false, message: first?.message || "بيانات غير صالحة" });
    }
    console.error("prize addPrize:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
  }
};

/* تعديل نوع جائزة */
const updatePrize = async (req, res) => {
  try {
    const { id } = req.params;
    const { title } = req.body;

    if (!isValidId(id)) {
      return res
        .status(400)
        .json({ success: false, message: INVALID_ID });
    }

    const prize = await Prize.findByIdAndUpdate(
      id,
      { title },
      { returnDocument: "after", runValidators: true },
    );
    if (!prize) {
      return res
        .status(404)
        .json({ success: false, message: NOT_FOUND });
    }

    logActivity(req, { action: "updatePrize", details: prize });

    return res.status(200).json({
      success: true,
      message: "تم تحديث الجائزة بنجاح",
      data: prize,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ success: false, message: "هذه الجائزة مضافة بالفعل" });
    }
    if (error?.name === "ValidationError") {
      const first = Object.values(error.errors || {})[0];
      return res
        .status(400)
        .json({ success: false, message: first?.message || "بيانات غير صالحة" });
    }
    console.error("prize updatePrize:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
  }
};

/* حذف نوع جائزة (ممنوع لو مستخدم في جوائز موجودة) */
const deletePrize = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) {
      return res
        .status(400)
        .json({ success: false, message: INVALID_ID });
    }

    if (await Award.exists({ type: id })) {
      return res.status(409).json({
        success: false,
        message: "لا يمكن حذف النوع لأنه مستخدم في جوائز موجودة",
      });
    }

    const prize = await Prize.findByIdAndDelete(id);
    if (!prize) {
      return res
        .status(404)
        .json({ success: false, message: NOT_FOUND });
    }

    logActivity(req, { action: "deletePrize", details: prize });

    return res
      .status(200)
      .json({ success: true, message: "تم حذف الجائزة بنجاح" });
  } catch (error) {
    console.error("prize deletePrize:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
  }
};

/* كل الأنواع (الأحدث أولاً) */
const getPrize = async (req, res) => {
  try {
    const prizes = await Prize.find().sort({ createdAt: -1 }).lean();
    return res.status(200).json({ success: true, data: prizes });
  } catch (error) {
    console.error("prize getPrize:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
  }
};

/* نوع واحد */
const getPrizeById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) {
      return res
        .status(400)
        .json({ success: false, message: INVALID_ID });
    }

    const prize = await Prize.findById(id).lean();
    if (!prize) {
      return res
        .status(404)
        .json({ success: false, message: NOT_FOUND });
    }

    return res.status(200).json({ success: true, data: prize });
  } catch (error) {
    console.error("prize getPrizeById:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
  }
};

/* الأنواع حسب العنوان */
const getPrizeByTitle = async (req, res) => {
  try {
    const { title } = req.params;

    const prizes = await Prize.find({ title }).sort({ createdAt: -1 }).lean();
    if (!prizes.length) {
      return res
        .status(404)
        .json({ success: false, message: NOT_FOUND });
    }

    return res.status(200).json({ success: true, data: prizes });
  } catch (error) {
    console.error("prize getPrizeByTitle:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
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
