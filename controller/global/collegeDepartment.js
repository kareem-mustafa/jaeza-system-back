const mongoose = require("mongoose");
const { logActivity } = require("../../middleware/activityLogger");
const College = require("../../models/global/College");
const Department = require("../../models/global/Department");
const User = require("../../models/global/User");

/* ================================================================== */
/* Messages                                                             */
/* ================================================================== */

const MSG = {
  INVALID_COLLEGE_ID: "معرف الكلية غير صالح",
  INVALID_DEPARTMENT_ID: "معرف القسم غير صالح",
  COLLEGE_NOT_FOUND: "الكلية غير موجودة",
  DEPARTMENT_NOT_FOUND: "القسم غير موجود",
  DUPLICATE_COLLEGE: "هذه الكلية مضافة بالفعل",
  DUPLICATE_DEPARTMENT: "هذا القسم مضاف بالفعل لنفس الكلية",
  DEPARTMENT_NOT_IN_COLLEGE: "القسم المحدد لا يتبع هذه الكلية",
  COLLEGE_HAS_DEPARTMENTS: "لا يمكن حذف الكلية لوجود أقسام مسجلة بها",
  DEPARTMENT_IN_USE: "لا يمكن حذف القسم لارتباطه بمستخدمين",
};

/* ================================================================== */
/* Shared helpers                                                       */
/* ================================================================== */

const isProvided = (value) =>
  value !== undefined && value !== null && String(value).trim() !== "";

/**
 * يتأكد إن college/department ObjectIds صح وم موجودة فعلاً في قاعدة البيانات،
 * وإن القسم بيتبع الكلية لو الاتنين مبعوتين.
 * shared مع controller/global/auth.js عشان التسجيل والتعديل متبعتش نص حر.
 *
 * @param {object} payload
 * @param {string} [payload.college] معرّف الكلية.
 * @param {string} [payload.department] معرّف القسم.
 * @param {string} [payload.currentCollege] كلية المستخدم الحالية (وقت التعديل).
 * @returns {Promise<{ error?: { status: number, message: string }, college?: any, department?: any }>}
 */
const resolveCollegeDepartment = async ({
  college,
  department,
  currentCollege = null,
} = {}) => {
  const hasCollege = isProvided(college);
  const hasDepartment = isProvided(department);

  if (!hasCollege && !hasDepartment) return {};

  let collegeDoc = null;

  if (hasCollege) {
    if (!mongoose.isValidObjectId(college)) {
      return { error: { status: 400, message: MSG.INVALID_COLLEGE_ID } };
    }
    collegeDoc = await College.findById(college).select("_id title").lean();
    if (!collegeDoc) {
      return { error: { status: 404, message: MSG.COLLEGE_NOT_FOUND } };
    }
  }

  const effectiveCollegeId = hasCollege
    ? String(collegeDoc._id)
    : isProvided(currentCollege)
      ? String(currentCollege)
      : null;

  if (hasDepartment) {
    if (!mongoose.isValidObjectId(department)) {
      return { error: { status: 400, message: MSG.INVALID_DEPARTMENT_ID } };
    }

    const departmentDoc = await Department.findById(department)
      .select("_id title college")
      .lean();

    if (!departmentDoc) {
      return { error: { status: 404, message: MSG.DEPARTMENT_NOT_FOUND } };
    }

    if (
      effectiveCollegeId &&
      String(departmentDoc.college) !== effectiveCollegeId
    ) {
      return { error: { status: 400, message: MSG.DEPARTMENT_NOT_IN_COLLEGE } };
    }

    return { college: collegeDoc, department: departmentDoc };
  }

  return { college: collegeDoc };
};

/** يقارن العنوان بدون حساسية لحالة الأحرف والمسافات. */
const sameTitle = (a, b) =>
  String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

/* ================================================================== */
/* Colleges — CRUD                                                       */
/* ================================================================== */

/* -------------------------------- addCollege ------------------------------- */
const addCollege = async (req, res) => {
  try {
    const { title } = req.body;

    const duplicate = await College.findOne({
      title: { $regex: `^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
    }).lean();

    if (duplicate) {
      return res
        .status(409)
        .json({ success: false, message: MSG.DUPLICATE_COLLEGE });
    }

    const college = await College.create({ title });

    await logActivity(req, { action: "addCollege", details: college });

    return res.status(201).json({
      success: true,
      message: "تم إضافة الكلية بنجاح",
      data: college,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res
        .status(409)
        .json({ success: false, message: MSG.DUPLICATE_COLLEGE });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ------------------------------- updateCollege ------------------------------ */
const updateCollege = async (req, res) => {
  try {
    const { id } = req.params;
    const { title } = req.body;

    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: MSG.INVALID_COLLEGE_ID });
    }

    const current = await College.findById(id);
    if (!current) {
      return res
        .status(404)
        .json({ success: false, message: MSG.COLLEGE_NOT_FOUND });
    }

    if (!sameTitle(current.title, title)) {
      const duplicate = await College.findOne({
        title: { $regex: `^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
        _id: { $ne: id },
      }).lean();

      if (duplicate) {
        return res
          .status(409)
          .json({ success: false, message: MSG.DUPLICATE_COLLEGE });
      }
    }

    const college = await College.findByIdAndUpdate(
      id,
      { title },
      { returnDocument: "after", runValidators: true },
    );

    await logActivity(req, { action: "updateCollege", details: college });

    return res.status(200).json({
      success: true,
      message: "تم تحديث الكلية بنجاح",
      data: college,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res
        .status(409)
        .json({ success: false, message: MSG.DUPLICATE_COLLEGE });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ------------------------------- deleteCollege ----------------------------- */
const deleteCollege = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف الجائزة غير صالح" });
    }

    const college = await College.findByIdAndDelete(id);

    if (!college) {
      return res
        .status(404)
        .json({ success: false, message: MSG.COLLEGE_NOT_FOUND });
    }

    await logActivity(req, { action: "deleteCollege", details: college });

    return res
      .status(200)
      .json({ success: true, message: "تم حذف الكلية بنجاح" });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ================================================================== */
/* Colleges — GET                                                        */
/* ================================================================== */

/* -------------------------------- getColleges ------------------------------- */
const getColleges = async (req, res) => {
  try {
    const colleges = await College.find().sort({ title: 1 }).lean();

    return res.status(200).json({ success: true, data: colleges });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ------------------------------ getCollegeById ------------------------------ */
const getCollegeById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: MSG.INVALID_COLLEGE_ID });
    }

    const college = await College.findById(id).lean();

    if (!college) {
      return res
        .status(404)
        .json({ success: false, message: MSG.COLLEGE_NOT_FOUND });
    }

    return res.status(200).json({ success: true, data: college });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* -------------------------- getCollegeDepartmentTree ----------------------- */
/** كل الكليات ومعها أقسامها — ده اللي الـ dropdown في التسجيل بيحتاجه. */
const getCollegeDepartmentTree = async (req, res) => {
  try {
    const colleges = await College.find().sort({ title: 1 }).lean();

    const departments = await Department.find()
      .populate("college", "title")
      .sort({ title: 1 })
      .lean();

    const byCollege = new Map();
    for (const department of departments) {
      const collegeId =
        department.college?._id?.toString() ?? department.college?.toString();

      if (!collegeId) continue;

      if (!byCollege.has(collegeId)) byCollege.set(collegeId, []);
      byCollege.get(collegeId).push({
        _id: department._id,
        title: department.title,
        college: collegeId,
      });
    }

    const data = colleges.map((college) => ({
      _id: college._id,
      title: college.title,
      createdAt: college.createdAt,
      updatedAt: college.updatedAt,
      departments: byCollege.get(String(college._id)) || [],
    }));

    return res.status(200).json({ success: true, data });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ================================================================== */
/* Departments — CRUD                                                     */
/* ================================================================== */

/* ------------------------------- addDepartment ----------------------------- */
const addDepartment = async (req, res) => {
  try {
    const { college, title } = req.body;

    const resolved = await resolveCollegeDepartment({ college });
    if (resolved.error) {
      return res
        .status(resolved.error.status)
        .json({ success: false, message: resolved.error.message });
    }

    const duplicate = await Department.exists({ college, title });
    if (duplicate) {
      return res
        .status(409)
        .json({ success: false, message: MSG.DUPLICATE_DEPARTMENT });
    }

    const department = await Department.create({ college, title });

    await logActivity(req, { action: "addDepartment", details: department });

    return res.status(201).json({
      success: true,
      message: "تم إضافة القسم بنجاح",
      data: { ...department.toObject(), college: resolved.college },
    });
  } catch (error) {
    if (error.code === 11000) {
      return res
        .status(409)
        .json({ success: false, message: MSG.DUPLICATE_DEPARTMENT });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ----------------------------- updateDepartment ---------------------------- */
const updateDepartment = async (req, res) => {
  try {
    const { id } = req.params;
    const { college, title } = req.body;

    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: MSG.INVALID_DEPARTMENT_ID });
    }

    const current = await Department.findById(id);
    if (!current) {
      return res
        .status(404)
        .json({ success: false, message: MSG.DEPARTMENT_NOT_FOUND });
    }

    const resolved = await resolveCollegeDepartment({ college });
    if (resolved.error) {
      return res
        .status(resolved.error.status)
        .json({ success: false, message: resolved.error.message });
    }

    const duplicate = await Department.exists({
      college,
      title,
      _id: { $ne: id },
    });
    if (duplicate) {
      return res
        .status(409)
        .json({ success: false, message: MSG.DUPLICATE_DEPARTMENT });
    }

    const department = await Department.findByIdAndUpdate(
      id,
      { college, title },
      { returnDocument: "after", runValidators: true },
    );

    await logActivity(req, {
      action: "updateDepartment",
      details: { ...department.toObject(), college: resolved.college },
    });

    return res.status(200).json({
      success: true,
      message: "تم تحديث القسم بنجاح",
      data: { ...department.toObject(), college: resolved.college },
    });
  } catch (error) {
    if (error.code === 11000) {
      return res
        .status(409)
        .json({ success: false, message: MSG.DUPLICATE_DEPARTMENT });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ----------------------------- deleteDepartment ---------------------------- */
const deleteDepartment = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: MSG.INVALID_DEPARTMENT_ID });
    }

    const usedBy = await User.exists({ department: id });
    if (usedBy) {
      return res
        .status(409)
        .json({ success: false, message: MSG.DEPARTMENT_IN_USE });
    }

    const department = await Department.findByIdAndDelete(id);

    if (!department) {
      return res
        .status(404)
        .json({ success: false, message: MSG.DEPARTMENT_NOT_FOUND });
    }

    await logActivity(req, { action: "deleteDepartment", details: department });

    return res
      .status(200)
      .json({ success: true, message: "تم حذف القسم بنجاح" });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ================================================================== */
/* Departments — GET                                                     */
/* ================================================================== */

/* ------------------------------- getDepartments ---------------------------- */
/** ?collegeId=... عشان نفلتر بأقسام كلية واحدة. */
const getDepartments = async (req, res) => {
  try {
    const { collegeId } = req.query;

    const filter = {};

    if (isProvided(collegeId)) {
      if (!mongoose.isValidObjectId(collegeId)) {
        return res
          .status(400)
          .json({ success: false, message: MSG.INVALID_COLLEGE_ID });
      }

      const college = await College.findById(collegeId).select("_id").lean();
      if (!college) {
        return res
          .status(404)
          .json({ success: false, message: MSG.COLLEGE_NOT_FOUND });
      }

      filter.college = collegeId;
    }

    const departments = await Department.find(filter)
      .populate("college", "title")
      .sort({ title: 1 })
      .lean();

    return res.status(200).json({ success: true, data: departments });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ----------------------------- getDepartmentById --------------------------- */
const getDepartmentById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: MSG.INVALID_DEPARTMENT_ID });
    }

    const department = await Department.findById(id)
      .populate("college", "title")
      .lean();

    if (!department) {
      return res
        .status(404)
        .json({ success: false, message: MSG.DEPARTMENT_NOT_FOUND });
    }

    return res.status(200).json({ success: true, data: department });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/* ---------------------------- getDepartmentsByCollege --------------------- */
const getDepartmentsByCollege = async (req, res) => {
  try {
    const { collegeId } = req.params;

    if (!mongoose.isValidObjectId(collegeId)) {
      return res
        .status(400)
        .json({ success: false, message: MSG.INVALID_COLLEGE_ID });
    }

    const college = await College.findById(collegeId).select("_id title").lean();
    if (!college) {
      return res
        .status(404)
        .json({ success: false, message: MSG.COLLEGE_NOT_FOUND });
    }

    const departments = await Department.find({ college: collegeId })
      .sort({ title: 1 })
      .lean();

    return res.status(200).json({ success: true, data: departments });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  // shared helper
  resolveCollegeDepartment,
  // colleges
  addCollege,
  updateCollege,
  deleteCollege,
  getColleges,
  getCollegeById,
  getCollegeDepartmentTree,
  // departments
  addDepartment,
  updateDepartment,
  deleteDepartment,
  getDepartments,
  getDepartmentById,
  getDepartmentsByCollege,
};