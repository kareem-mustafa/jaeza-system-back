const mongoose = require("mongoose");
const { logActivity } = require("../../middleware/activityLogger");
const University = require("../../models/global/University");
const College = require("../../models/global/College");
const Department = require("../../models/global/Department");
const User = require("../../models/global/User");

const MSG = {
  INVALID_UNIVERSITY_ID: "معرف الجامعة غير صالح",
  INVALID_COLLEGE_ID: "معرّف الكلية غير صالح",
  INVALID_DEPARTMENT_ID: "معرف القسم غير صالح",
  UNIVERSITY_NOT_FOUND: "الجامعة غير موجودة",
  COLLEGE_NOT_FOUND: "الكلية غير موجودة",
  DEPARTMENT_NOT_FOUND: "القسم غير موجود",
  DUPLICATE_UNIVERSITY: "هذه الجامعة مضافة بالفعل",
  DUPLICATE_COLLEGE: "هذه الكلية مضافة بالفعل",
  DUPLICATE_DEPARTMENT: "هذا القسم مضاف بالفعل لنفس الكلية",
  COLLEGE_NOT_IN_UNIVERSITY: "الكلية المحددة لا تتبع هذه الجامعة",
  DEPARTMENT_NOT_IN_COLLEGE: "القسم المحدد لا يتبع هذه الكلية",
  UNIVERSITY_HAS_COLLEGES: "لا يمكن حذف الجامعة لوجود كليات مسجلة بها",
  COLLEGE_HAS_DEPARTMENTS: "لا يمكن حذف الكلية لوجود أقسام مسجلة بها",
  DEPARTMENT_IN_USE: "لا يمكن حذف القسم لارتباطه بمستخدمين",
  COLLEGE_IN_USE: "لا يمكن حذف الكلية لارتباطها بمستخدمين",
  UNIVERSITY_IN_USE: "لا يمكن حذف الجامعة لارتباطها بمستخدمين",
  SERVER_ERROR: "حدث خطأ في الخادم",
};

const SERVER_ERROR = MSG.SERVER_ERROR;

const fail = (res, status, message) =>
  res.status(status).json({ success: false, message });

const isProvided = (value) =>
  value !== undefined && value !== null && String(value).trim() !== "";

const resolveAcademicRefs = async ({
  university,
  college,
  department,
  currentUniversity = null,
  currentCollege = null,
} = {}) => {
  const hasUniversity = isProvided(university);
  const hasCollege = isProvided(college);
  const hasDepartment = isProvided(department);

  if (!hasUniversity && !hasCollege && !hasDepartment) return {};

  let universityDoc = null;

  if (hasUniversity) {
    if (!mongoose.isValidObjectId(university)) {
      return { error: { status: 400, message: MSG.INVALID_UNIVERSITY_ID } };
    }
    universityDoc = await University.findById(university)
      .select("_id title")
      .lean();
    if (!universityDoc) {
      return { error: { status: 404, message: MSG.UNIVERSITY_NOT_FOUND } };
    }
  }

  const effectiveUniversityId = hasUniversity
    ? String(universityDoc._id)
    : isProvided(currentUniversity)
      ? String(currentUniversity)
      : null;

  let collegeDoc = null;

  if (hasCollege) {
    if (!mongoose.isValidObjectId(college)) {
      return { error: { status: 400, message: MSG.INVALID_COLLEGE_ID } };
    }
    collegeDoc = await College.findById(college)
      .select("_id title university")
      .lean();

    if (!collegeDoc) {
      return { error: { status: 404, message: MSG.COLLEGE_NOT_FOUND } };
    }

    if (
      effectiveUniversityId &&
      String(collegeDoc.university) !== effectiveUniversityId
    ) {
      return {
        error: { status: 400, message: MSG.COLLEGE_NOT_IN_UNIVERSITY },
      };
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

    return {
      university: universityDoc,
      college: collegeDoc,
      department: departmentDoc,
    };
  }

  return { university: universityDoc, college: collegeDoc };
};

const sameTitle = (a, b) =>
  String(a || "")
    .trim()
    .toLowerCase() ===
  String(b || "")
    .trim()
    .toLowerCase();

const escapeRegex = (value) =>
  String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const titleRegex = (title) => ({
  $regex: `^${escapeRegex(title)}$`,
  $options: "i",
});

const OTHER_COLLEGE_TITLE = "اخرى";
const OTHER_DEPARTMENT_TITLE = "آخر";

const isOtherCollege = (title) => sameTitle(title, OTHER_COLLEGE_TITLE);
const isOtherDepartment = (title) => sameTitle(title, OTHER_DEPARTMENT_TITLE);

const createDefaultDepartment = (collegeId) =>
  Department.create({ college: collegeId, title: OTHER_DEPARTMENT_TITLE });

const createDefaultCollege = async (universityId) => {
  const college = await College.create({
    university: universityId,
    title: OTHER_COLLEGE_TITLE,
  });

  try {
    await createDefaultDepartment(college._id);
  } catch (error) {
    await College.findByIdAndDelete(college._id);
    throw error;
  }

  return college;
};

/* ------------------------------ Universities ------------------------------ */

const addUniversity = async (req, res) => {
  try {
    const { title } = req.body;

    const duplicate = await University.findOne({
      title: titleRegex(title),
    }).lean();

    if (duplicate) {
      return fail(res, 409, MSG.DUPLICATE_UNIVERSITY);
    }

    const university = await University.create({ title });

    try {
      await createDefaultCollege(university._id);
    } catch (error) {
      await University.findByIdAndDelete(university._id);
      throw error;
    }

    await logActivity(req, { action: "addUniversity", details: university });

    return res.status(201).json({
      success: true,
      message: "تم إضافة الجامعة بنجاح",
      data: university,
    });
  } catch (error) {
    if (error.code === 11000) {
      return fail(res, 409, MSG.DUPLICATE_UNIVERSITY);
    }
    return fail(res, 500, SERVER_ERROR);
  }
};

const updateUniversity = async (req, res) => {
  try {
    const { id } = req.params;
    const { title } = req.body;

    const current = await University.findById(id);
    if (!current) {
      return fail(res, 404, MSG.UNIVERSITY_NOT_FOUND);
    }

    if (!sameTitle(current.title, title)) {
      const duplicate = await University.findOne({
        title: titleRegex(title),
        _id: { $ne: id },
      }).lean();

      if (duplicate) {
        return fail(res, 409, MSG.DUPLICATE_UNIVERSITY);
      }
    }

    const university = await University.findByIdAndUpdate(
      id,
      { title },
      { returnDocument: "after", runValidators: true },
    );

    await logActivity(req, {
      action: "updateUniversity",
      details: university,
    });

    return res.status(200).json({
      success: true,
      message: "تم تحديث الجامعة بنجاح",
      data: university,
    });
  } catch (error) {
    if (error.code === 11000) {
      return fail(res, 409, MSG.DUPLICATE_UNIVERSITY);
    }
    return fail(res, 500, SERVER_ERROR);
  }
};

const deleteUniversity = async (req, res) => {
  try {
    const { id } = req.params;

    const colleges = await College.find({ university: id })
      .select("_id title")
      .lean();

    if (colleges.some((c) => !isOtherCollege(c.title))) {
      return fail(res, 409, MSG.UNIVERSITY_HAS_COLLEGES);
    }

    const collegeIds = colleges.map((c) => c._id);
    if (collegeIds.length) {
      const departments = await Department.find({
        college: { $in: collegeIds },
      })
        .select("title")
        .lean();

      if (departments.some((d) => !isOtherDepartment(d.title))) {
        return fail(res, 409, MSG.COLLEGE_HAS_DEPARTMENTS);
      }
    }

    const usedBy = await User.exists({ university: id });
    if (usedBy) {
      return fail(res, 409, MSG.UNIVERSITY_IN_USE);
    }

    const university = await University.findByIdAndDelete(id);

    if (!university) {
      return fail(res, 404, MSG.UNIVERSITY_NOT_FOUND);
    }

    if (collegeIds.length) {
      await Department.deleteMany({ college: { $in: collegeIds } });
      await College.deleteMany({ university: id });
    }

    await logActivity(req, {
      action: "deleteUniversity",
      details: university,
    });

    return res
      .status(200)
      .json({ success: true, message: "تم حذف الجامعة بنجاح" });
  } catch (error) {
    return fail(res, 500, SERVER_ERROR);
  }
};

const getUniversities = async (req, res) => {
  try {
    const universities = await University.find().sort({ title: 1 }).lean();
    return res.status(200).json({ success: true, data: universities });
  } catch (error) {
    return fail(res, 500, SERVER_ERROR);
  }
};

const getUniversityById = async (req, res) => {
  try {
    const university = await University.findById(req.params.id).lean();

    if (!university) {
      return fail(res, 404, MSG.UNIVERSITY_NOT_FOUND);
    }

    return res.status(200).json({ success: true, data: university });
  } catch (error) {
    return fail(res, 500, SERVER_ERROR);
  }
};

const getAcademicStructureTree = async (req, res) => {
  try {
    const universities = await University.find().sort({ title: 1 }).lean();
    const colleges = await College.find().sort({ title: 1 }).lean();
    const departments = await Department.find().sort({ title: 1 }).lean();

    const departmentsByCollege = new Map();
    for (const department of departments) {
      const key = String(department.college);
      if (!departmentsByCollege.has(key)) departmentsByCollege.set(key, []);
      departmentsByCollege.get(key).push({
        _id: department._id,
        title: department.title,
      });
    }

    const collegesByUniversity = new Map();
    for (const college of colleges) {
      const key = String(college.university);
      if (!collegesByUniversity.has(key)) collegesByUniversity.set(key, []);
      collegesByUniversity.get(key).push({
        _id: college._id,
        title: college.title,
        university: key,
        departments: departmentsByCollege.get(String(college._id)) || [],
      });
    }

    const data = universities.map((university) => ({
      _id: university._id,
      title: university.title,
      createdAt: university.createdAt,
      updatedAt: university.updatedAt,
      colleges: collegesByUniversity.get(String(university._id)) || [],
    }));

    return res.status(200).json({ success: true, data });
  } catch (error) {
    return fail(res, 500, SERVER_ERROR);
  }
};

/* ------------------------------ Colleges ------------------------------ */

const addCollege = async (req, res) => {
  try {
    const { university, title } = req.body;

    const resolved = await resolveAcademicRefs({ university });
    if (resolved.error) {
      return fail(res, resolved.error.status, resolved.error.message);
    }

    const duplicate = await College.findOne({
      university,
      title: titleRegex(title),
    }).lean();

    if (duplicate) {
      return fail(res, 409, MSG.DUPLICATE_COLLEGE);
    }

    const college = await College.create({ university, title });

    try {
      await createDefaultDepartment(college._id);
    } catch (error) {
      await College.findByIdAndDelete(college._id);
      throw error;
    }

    await logActivity(req, {
      action: "addCollege",
      details: { ...college.toObject(), university: resolved.university },
    });

    return res.status(201).json({
      success: true,
      message: "تم إضافة الكلية بنجاح",
      data: { ...college.toObject(), university: resolved.university },
    });
  } catch (error) {
    if (error.code === 11000) {
      return fail(res, 409, MSG.DUPLICATE_COLLEGE);
    }
    return fail(res, 500, SERVER_ERROR);
  }
};

const updateCollege = async (req, res) => {
  try {
    const { id } = req.params;
    const { university, title } = req.body;

    const current = await College.findById(id);
    if (!current) {
      return fail(res, 404, MSG.COLLEGE_NOT_FOUND);
    }

    const resolved = await resolveAcademicRefs({ university });
    if (resolved.error) {
      return fail(res, resolved.error.status, resolved.error.message);
    }

    if (
      !sameTitle(current.title, title) ||
      String(current.university) !== String(university)
    ) {
      const duplicate = await College.findOne({
        university,
        title: titleRegex(title),
        _id: { $ne: id },
      }).lean();

      if (duplicate) {
        return fail(res, 409, MSG.DUPLICATE_COLLEGE);
      }
    }

    const college = await College.findByIdAndUpdate(
      id,
      { university, title },
      { returnDocument: "after", runValidators: true },
    );

    await logActivity(req, {
      action: "updateCollege",
      details: { ...college.toObject(), university: resolved.university },
    });

    return res.status(200).json({
      success: true,
      message: "تم تحديث الكلية بنجاح",
      data: { ...college.toObject(), university: resolved.university },
    });
  } catch (error) {
    if (error.code === 11000) {
      return fail(res, 409, MSG.DUPLICATE_COLLEGE);
    }
    return fail(res, 500, SERVER_ERROR);
  }
};

const deleteCollege = async (req, res) => {
  try {
    const { id } = req.params;

    const departments = await Department.find({ college: id })
      .select("_id title")
      .lean();

    if (departments.some((d) => !isOtherDepartment(d.title))) {
      return fail(res, 409, MSG.COLLEGE_HAS_DEPARTMENTS);
    }

    const usedBy = await User.exists({ college: id });
    if (usedBy) {
      return fail(res, 409, MSG.COLLEGE_IN_USE);
    }

    const college = await College.findByIdAndDelete(id);

    if (!college) {
      return fail(res, 404, MSG.COLLEGE_NOT_FOUND);
    }

    if (departments.length) {
      await Department.deleteMany({ college: id });
    }

    await logActivity(req, { action: "deleteCollege", details: college });

    return res
      .status(200)
      .json({ success: true, message: "تم حذف الكلية بنجاح" });
  } catch (error) {
    return fail(res, 500, SERVER_ERROR);
  }
};

const getColleges = async (req, res) => {
  try {
    const { universityId } = req.query;
    const filter = {};

    if (isProvided(universityId)) {
      if (!mongoose.isValidObjectId(universityId)) {
        return fail(res, 400, MSG.INVALID_UNIVERSITY_ID);
      }

      const university = await University.findById(universityId)
        .select("_id")
        .lean();
      if (!university) {
        return fail(res, 404, MSG.UNIVERSITY_NOT_FOUND);
      }

      filter.university = universityId;
    }

    const colleges = await College.find(filter)
      .populate("university", "title")
      .sort({ title: 1 })
      .lean();

    return res.status(200).json({ success: true, data: colleges });
  } catch (error) {
    return fail(res, 500, SERVER_ERROR);
  }
};

const getCollegeById = async (req, res) => {
  try {
    const college = await College.findById(req.params.id)
      .populate("university", "title")
      .lean();

    if (!college) {
      return fail(res, 404, MSG.COLLEGE_NOT_FOUND);
    }

    return res.status(200).json({ success: true, data: college });
  } catch (error) {
    return fail(res, 500, SERVER_ERROR);
  }
};

const getCollegeDepartmentTree = async (req, res) => {
  try {
    const universities = await University.find().sort({ title: 1 }).lean();
    const colleges = await College.find().sort({ title: 1 }).lean();
    const departments = await Department.find().sort({ title: 1 }).lean();

    const departmentsByCollege = new Map();
    for (const department of departments) {
      const key = String(department.college);
      if (!departmentsByCollege.has(key)) departmentsByCollege.set(key, []);
      departmentsByCollege.get(key).push({
        _id: department._id,
        title: department.title,
        college: key,
      });
    }

    const data = colleges.map((college) => ({
      _id: college._id,
      title: college.title,
      university: college.university ?? null,
      createdAt: college.createdAt,
      updatedAt: college.updatedAt,
      departments: departmentsByCollege.get(String(college._id)) || [],
    }));

    return res.status(200).json({
      success: true,
      data,
      universities: universities.map((u) => ({ _id: u._id, title: u.title })),
    });
  } catch (error) {
    return fail(res, 500, SERVER_ERROR);
  }
};

/* ------------------------------ Departments ------------------------------ */

const addDepartment = async (req, res) => {
  try {
    const { college, title } = req.body;

    const resolved = await resolveAcademicRefs({ college });
    if (resolved.error) {
      return fail(res, resolved.error.status, resolved.error.message);
    }

    const duplicate = await Department.findOne({
      college,
      title: titleRegex(title),
    }).lean();

    if (duplicate) {
      return fail(res, 409, MSG.DUPLICATE_DEPARTMENT);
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
      return fail(res, 409, MSG.DUPLICATE_DEPARTMENT);
    }
    return fail(res, 500, SERVER_ERROR);
  }
};

const updateDepartment = async (req, res) => {
  try {
    const { id } = req.params;
    const { college, title } = req.body;

    const current = await Department.findById(id);
    if (!current) {
      return fail(res, 404, MSG.DEPARTMENT_NOT_FOUND);
    }

    const resolved = await resolveAcademicRefs({ college });
    if (resolved.error) {
      return fail(res, resolved.error.status, resolved.error.message);
    }

    if (
      !sameTitle(current.title, title) ||
      String(current.college) !== String(college)
    ) {
      const duplicate = await Department.findOne({
        college,
        title: titleRegex(title),
        _id: { $ne: id },
      }).lean();

      if (duplicate) {
        return fail(res, 409, MSG.DUPLICATE_DEPARTMENT);
      }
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
      return fail(res, 409, MSG.DUPLICATE_DEPARTMENT);
    }
    return fail(res, 500, SERVER_ERROR);
  }
};

const deleteDepartment = async (req, res) => {
  try {
    const { id } = req.params;

    const usedBy = await User.exists({ department: id });
    if (usedBy) {
      return fail(res, 409, MSG.DEPARTMENT_IN_USE);
    }

    const department = await Department.findByIdAndDelete(id);

    if (!department) {
      return fail(res, 404, MSG.DEPARTMENT_NOT_FOUND);
    }

    await logActivity(req, {
      action: "deleteDepartment",
      details: department,
    });

    return res
      .status(200)
      .json({ success: true, message: "تم حذف القسم بنجاح" });
  } catch (error) {
    return fail(res, 500, SERVER_ERROR);
  }
};

const getDepartments = async (req, res) => {
  try {
    const { collegeId } = req.query;
    const filter = {};

    if (isProvided(collegeId)) {
      if (!mongoose.isValidObjectId(collegeId)) {
        return fail(res, 400, MSG.INVALID_COLLEGE_ID);
      }

      const college = await College.findById(collegeId).select("_id").lean();
      if (!college) {
        return fail(res, 404, MSG.COLLEGE_NOT_FOUND);
      }

      filter.college = collegeId;
    }

    const departments = await Department.find(filter)
      .populate("college", "title")
      .sort({ title: 1 })
      .lean();

    return res.status(200).json({ success: true, data: departments });
  } catch (error) {
    return fail(res, 500, SERVER_ERROR);
  }
};

const getDepartmentById = async (req, res) => {
  try {
    const department = await Department.findById(req.params.id)
      .populate("college", "title")
      .lean();

    if (!department) {
      return fail(res, 404, MSG.DEPARTMENT_NOT_FOUND);
    }

    return res.status(200).json({ success: true, data: department });
  } catch (error) {
    return fail(res, 500, SERVER_ERROR);
  }
};

const getDepartmentsByCollege = async (req, res) => {
  try {
    const { collegeId } = req.params;

    const college = await College.findById(collegeId)
      .select("_id title")
      .lean();
    if (!college) {
      return fail(res, 404, MSG.COLLEGE_NOT_FOUND);
    }

    const departments = await Department.find({ college: collegeId })
      .sort({ title: 1 })
      .lean();

    return res.status(200).json({ success: true, data: departments });
  } catch (error) {
    return fail(res, 500, SERVER_ERROR);
  }
};

module.exports = {
  resolveAcademicRefs,
  addUniversity,
  updateUniversity,
  deleteUniversity,
  getUniversities,
  getUniversityById,
  getAcademicStructureTree,
  addCollege,
  updateCollege,
  deleteCollege,
  getColleges,
  getCollegeById,
  getCollegeDepartmentTree,
  addDepartment,
  updateDepartment,
  deleteDepartment,
  getDepartments,
  getDepartmentById,
  getDepartmentsByCollege,
};