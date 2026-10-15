const mongoose = require("mongoose");
const { logActivity } = require("../../middleware/activityLogger");
const Prize = require("../../models/global/prize");
const Award = require("../../models/global/award");

/* ------------------------------ addPrize ------------------------------ */
const addPrize = async (req, res) => {
  try {
    const { title } = req.body;
    const prize = await Prize.create({ title });
    await logActivity(req, { action: "addPrize", details: prize });
    return res.status(201).json({
      success: true,
      message: "تم إضافة الجائزة بنجاح",
      data: prize,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "هذه الجائزة مضافة بالفعل",
      });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ------------------------------ updatePrize ------------------------------ */
const updatePrize = async (req, res) => {
  try {
    const { id } = req.params;
    const { title } = req.body;

    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف الجائزة غير صالح" });
    }

    const prize = await Prize.findByIdAndUpdate(
      id,
      { title },
      { returnDocument: "after", runValidators: true },
    );

    if (!prize) {
      return res
        .status(404)
        .json({ success: false, message: "الجائزة غير موجودة" });
    }

    await logActivity(req, { action: "updatePrize", details: prize });
    return res.status(200).json({
      success: true,
      message: "تم تحديث الجائزة بنجاح",
      data: prize,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "هذه الجائزة مضافة بالفعل",
      });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ------------------------------ deletePrize ------------------------------ */
const deletePrize = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف الجائزة غير صالح" });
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
        .json({ success: false, message: "الجائزة غير موجودة" });
    }

    await logActivity(req, { action: "deletePrize", details: prize });
    return res
      .status(200)
      .json({ success: true, message: "تم حذف الجائزة بنجاح" });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ------------------------------ getPrize ------------------------------ */
const getPrize = async (req, res) => {
  try {
    const prizes = await Prize.find().sort({ createdAt: -1 });
    return res.status(200).json({
      success: true,
      data: prizes,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ------------------------------ getPrizeById ------------------------------ */
const getPrizeById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف الجائزة غير صالح" });
    }

    const prize = await Prize.findById(id);

    if (!prize) {
      return res
        .status(404)
        .json({ success: false, message: "الجائزة غير موجودة" });
    }

    return res.status(200).json({
      success: true,
      data: prize,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ------------------------------ getPrizeByTitle ------------------------------ */
const getPrizeByTitle = async (req, res) => {
  try {
    const { title } = req.params;

    const prizes = await Prize.find({ title }).sort({ createdAt: -1 });

    if (!prizes.length) {
      return res
        .status(404)
        .json({ success: false, message: "الجائزة غير موجودة" });
    }

    return res.status(200).json({
      success: true,
      data: prizes,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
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