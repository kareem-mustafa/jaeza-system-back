// كنترولر الهيكل الأكاديمي: الجامعات والكليات والأقسام (إضافة وتعديل وحذف وعرض)، وكل جامعة بتتعمل لها كلية "اخرى" وقسم "آخر" تلقائياً.

const mongoose = require("mongoose");
const { logActivity } = require("../../middleware/activityLogger");
const University = require("../../models/global/University");
const College = require("../../models/global/College");
const Department = require("../../models/global/Department");
const User = require("../../models/global/User");
const { GLOBAL_ERRORS } = require("../../config/formRules");


const isValidId = (id) => mongoose.isValidObjectId(id);

const isProvided = (value) =>
  value !== undefined && value !== null && String(value).trim() !== "";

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

/*
 * بيتأكد إن الجامعة والكلية والقسم موجودين وكل واحد تابع للي فوقه.
 * currentUniversity / currentCollege للتعديل لما حاجة منهم مش مبعوتة.
 * بيرجّع { error } أو { university, college, department } (الموجود منهم بس).
 */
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

  // الاستعلامات مستقلة فبتشتغل مع بعض، والفحوصات تحت بنفس ترتيب الأخطاء
  const [universityDoc, collegeDoc, departmentDoc] = await Promise.all([
    hasUniversity && isValidId(university)
      ? University.findById(university).select("_id title").lean()
      : null,
    hasCollege && isValidId(college)
      ? College.findById(college).select("_id title university").lean()
      : null,
    hasDepartment && isValidId(department)
      ? Department.findById(department).select("_id title college").lean()
      : null,
  ]);

  if (hasUniversity) {
    if (!isValidId(university)) {
      return { error: { status: 400, code: "INVALID_ID" } };
    }
    if (!universityDoc) {
      return { error: { status: 404, code: "UNIVERSITY_NOT_FOUND" } };
    }
  }

  const effectiveUniversityId = hasUniversity
    ? String(universityDoc._id)
    : isProvided(currentUniversity)
      ? String(currentUniversity)
      : null;

  if (hasCollege) {
    if (!isValidId(college)) {
      return { error: { status: 400, code: "INVALID_ID" } };
    }
    if (!collegeDoc) {
      return { error: { status: 404, code: "COLLEGE_NOT_FOUND" } };
    }
    if (
      effectiveUniversityId &&
      String(collegeDoc.university) !== effectiveUniversityId
    ) {
      return { error: { status: 400, code: "COLLEGE_NOT_IN_UNIVERSITY" } };
    }
  }

  const effectiveCollegeId = hasCollege
    ? String(collegeDoc._id)
    : isProvided(currentCollege)
      ? String(currentCollege)
      : null;

  if (hasDepartment) {
    if (!isValidId(department)) {
      return { error: { status: 400, code: "INVALID_ID" } };
    }
    if (!departmentDoc) {
      return { error: { status: 404, code: "DEPARTMENT_NOT_FOUND" } };
    }
    if (
      effectiveCollegeId &&
      String(departmentDoc.college) !== effectiveCollegeId
    ) {
      return { error: { status: 400, code: "DEPARTMENT_NOT_IN_COLLEGE" } };
    }

    return {
      university: universityDoc,
      college: collegeDoc,
      department: departmentDoc,
    };
  }

  return { university: universityDoc, college: collegeDoc };
};

const isOtherCollege = (title) => sameTitle(title, "اخرى");
const isOtherDepartment = (title) => sameTitle(title, "آخر");

const createDefaultDepartment = (collegeId) =>
  Department.create({ college: collegeId, title: "آخر" });

// كلية "اخرى" مع قسمها الافتراضي، ولو القسم فشل الكلية بتتمسح
const createDefaultCollege = async (universityId) => {
  const college = await College.create({
    university: universityId,
    title: "اخرى",
  });

  try {
    await createDefaultDepartment(college._id);
  } catch (error) {
    await College.findByIdAndDelete(college._id);
    throw error;
  }

  return college;
};

// لو الكلية أو القسم الافتراضي فشلوا الجامعة بتتمسح
const addUniversity = async (req, res, next) => {
  try {
    const { title } = req.body;

    const duplicate = await University.findOne({
      title: titleRegex(title),
    }).lean();
    if (duplicate) {
      return res.status(409).json({ success: false, code: "DUPLICATE_UNIVERSITY", ...GLOBAL_ERRORS.DUPLICATE_UNIVERSITY });
    }

    const university = await University.create({ title });

    try {
      await createDefaultCollege(university._id);
    } catch (error) {
      await University.findByIdAndDelete(university._id);
      throw error;
    }

    logActivity(req, { action: "addUniversity", details: university });

    return res.status(201).json({
      success: true,
      message: "تم إضافة الجامعة بنجاح",
      data: university,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ success: false, code: "DUPLICATE_UNIVERSITY", ...GLOBAL_ERRORS.DUPLICATE_UNIVERSITY });
    }
    return next(error);
  }
};

const updateUniversity = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { title } = req.body;

    const [current, duplicate] = await Promise.all([
      University.findById(id).lean(),
      University.findOne({ title: titleRegex(title), _id: { $ne: id } }).lean(),
    ]);
    if (!current) {
      return res.status(404).json({ success: false, code: "UNIVERSITY_NOT_FOUND", ...GLOBAL_ERRORS.UNIVERSITY_NOT_FOUND });
    }
    if (duplicate && !sameTitle(current.title, title)) {
      return res.status(409).json({ success: false, code: "DUPLICATE_UNIVERSITY", ...GLOBAL_ERRORS.DUPLICATE_UNIVERSITY });
    }

    const university = await University.findByIdAndUpdate(
      id,
      { title },
      { returnDocument: "after", runValidators: true },
    );

    logActivity(req, { action: "updateUniversity", details: university });

    return res.status(200).json({
      success: true,
      message: "تم تحديث الجامعة بنجاح",
      data: university,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ success: false, code: "DUPLICATE_UNIVERSITY", ...GLOBAL_ERRORS.DUPLICATE_UNIVERSITY });
    }
    return next(error);
  }
};

/*
 * ممنوع حذف جامعة فيها كليات أو أقسام حقيقية (غير الافتراضية) أو مرتبطة بمستخدمين.
 * الحذف أقسام ← كليات ← جامعة، عشان لو فشل في النص مفيش حاجة تبقى يتيمة.
 */
const deleteUniversity = async (req, res, next) => {
  try {
    const { id } = req.params;

    const [university, colleges, hasUsers] = await Promise.all([
      University.findById(id).lean(),
      College.find({ university: id }).select("_id title").lean(),
      User.exists({ university: id }),
    ]);
    if (!university) {
      return res.status(404).json({ success: false, code: "UNIVERSITY_NOT_FOUND", ...GLOBAL_ERRORS.UNIVERSITY_NOT_FOUND });
    }

    if (colleges.some((c) => !isOtherCollege(c.title))) {
      return res.status(409).json({ success: false, code: "UNIVERSITY_HAS_COLLEGES", ...GLOBAL_ERRORS.UNIVERSITY_HAS_COLLEGES });
    }

    const collegeIds = colleges.map((c) => c._id);
    if (collegeIds.length) {
      const departments = await Department.find({
        college: { $in: collegeIds },
      })
        .select("title")
        .lean();
      if (departments.some((d) => !isOtherDepartment(d.title))) {
        return res.status(409).json({ success: false, code: "COLLEGE_HAS_DEPARTMENTS", ...GLOBAL_ERRORS.COLLEGE_HAS_DEPARTMENTS });
      }
    }

    if (hasUsers) {
      return res.status(409).json({ success: false, code: "UNIVERSITY_HAS_USERS", ...GLOBAL_ERRORS.UNIVERSITY_HAS_USERS });
    }

    if (collegeIds.length) {
      await Department.deleteMany({ college: { $in: collegeIds } });
      await College.deleteMany({ university: id });
    }
    await University.findByIdAndDelete(id);

    logActivity(req, { action: "deleteUniversity", details: university });

    return res
      .status(200)
      .json({ success: true, message: "تم حذف الجامعة بنجاح" });
  } catch (error) {
    return next(error);
  }
};

const getUniversities = async (req, res, next) => {
  try {
    const universities = await University.find().sort({ title: 1 }).lean();
    return res.status(200).json({ success: true, data: universities });
  } catch (error) {
    return next(error);
  }
};

const getUniversityById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const university = await University.findById(id).lean();
    if (!university) {
      return res.status(404).json({ success: false, code: "UNIVERSITY_NOT_FOUND", ...GLOBAL_ERRORS.UNIVERSITY_NOT_FOUND });
    }

    return res.status(200).json({ success: true, data: university });
  } catch (error) {
    return next(error);
  }
};

const loadAcademicStructure = async () => {
  const [universities, colleges, departments] = await Promise.all([
    University.find().sort({ title: 1 }).lean(),
    College.find().sort({ title: 1 }).lean(),
    Department.find().sort({ title: 1 }).lean(),
  ]);

  const departmentsByCollege = new Map();
  for (const department of departments) {
    const key = String(department.college);
    if (!departmentsByCollege.has(key)) departmentsByCollege.set(key, []);
    departmentsByCollege.get(key).push(department);
  }

  return { universities, colleges, departmentsByCollege };
};

const getAcademicStructureTree = async (req, res, next) => {
  try {
    const { universities, colleges, departmentsByCollege } =
      await loadAcademicStructure();

    const collegesByUniversity = new Map();
    for (const college of colleges) {
      const key = String(college.university);
      if (!collegesByUniversity.has(key)) collegesByUniversity.set(key, []);
      collegesByUniversity.get(key).push({
        _id: college._id,
        title: college.title,
        university: key,
        departments: (departmentsByCollege.get(String(college._id)) || []).map(
          (department) => ({ _id: department._id, title: department.title }),
        ),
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
    return next(error);
  }
};

const getCollegeDepartmentTree = async (req, res, next) => {
  try {
    const { universities, colleges, departmentsByCollege } =
      await loadAcademicStructure();

    const data = colleges.map((college) => ({
      _id: college._id,
      title: college.title,
      university: college.university ?? null,
      createdAt: college.createdAt,
      updatedAt: college.updatedAt,
      departments: (departmentsByCollege.get(String(college._id)) || []).map(
        (department) => ({
          _id: department._id,
          title: department.title,
          college: String(department.college),
        }),
      ),
    }));

    return res.status(200).json({
      success: true,
      data,
      universities: universities.map((u) => ({ _id: u._id, title: u.title })),
    });
  } catch (error) {
    return next(error);
  }
};

// لو القسم الافتراضي فشل الكلية بتتمسح
const addCollege = async (req, res, next) => {
  try {
    const { university, title } = req.body;

    const resolved = await resolveAcademicRefs({ university });
    if (resolved.error) {
      return res.status(resolved.error.status).json({ success: false, code: resolved.error.code, ...GLOBAL_ERRORS[resolved.error.code] });
    }

    const duplicate = await College.findOne({
      university,
      title: titleRegex(title),
    }).lean();
    if (duplicate) {
      return res.status(409).json({ success: false, code: "DUPLICATE_COLLEGE", ...GLOBAL_ERRORS.DUPLICATE_COLLEGE });
    }

    const college = await College.create({ university, title });

    try {
      await createDefaultDepartment(college._id);
    } catch (error) {
      await College.findByIdAndDelete(college._id);
      throw error;
    }

    const data = { ...college.toObject(), university: resolved.university };
    logActivity(req, { action: "addCollege", details: data });

    return res.status(201).json({
      success: true,
      message: "تم إضافة الكلية بنجاح",
      data,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ success: false, code: "DUPLICATE_COLLEGE", ...GLOBAL_ERRORS.DUPLICATE_COLLEGE });
    }
    return next(error);
  }
};

const updateCollege = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { university, title } = req.body;

    const [current, resolved] = await Promise.all([
      College.findById(id).lean(),
      resolveAcademicRefs({ university }),
    ]);
    if (!current) {
      return res.status(404).json({ success: false, code: "COLLEGE_NOT_FOUND", ...GLOBAL_ERRORS.COLLEGE_NOT_FOUND });
    }
    if (resolved.error) {
      return res.status(resolved.error.status).json({ success: false, code: resolved.error.code, ...GLOBAL_ERRORS[resolved.error.code] });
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
        return res.status(409).json({ success: false, code: "DUPLICATE_COLLEGE", ...GLOBAL_ERRORS.DUPLICATE_COLLEGE });
      }
    }

    const college = await College.findByIdAndUpdate(
      id,
      { university, title },
      { returnDocument: "after", runValidators: true },
    );

    const data = { ...college.toObject(), university: resolved.university };
    logActivity(req, { action: "updateCollege", details: data });

    return res.status(200).json({
      success: true,
      message: "تم تحديث الكلية بنجاح",
      data,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ success: false, code: "DUPLICATE_COLLEGE", ...GLOBAL_ERRORS.DUPLICATE_COLLEGE });
    }
    return next(error);
  }
};

/*
 * ممنوع حذف كلية فيها أقسام حقيقية (غير الافتراضي) أو مرتبطة بمستخدمين.
 * الأقسام بتتمسح قبل الكلية عشان مفيش حاجة تبقى يتيمة لو حصل خطأ.
 */
const deleteCollege = async (req, res, next) => {
  try {
    const { id } = req.params;

    const [college, departments, hasUsers] = await Promise.all([
      College.findById(id).lean(),
      Department.find({ college: id }).select("_id title").lean(),
      User.exists({ college: id }),
    ]);
    if (!college) {
      return res.status(404).json({ success: false, code: "COLLEGE_NOT_FOUND", ...GLOBAL_ERRORS.COLLEGE_NOT_FOUND });
    }

    if (departments.some((d) => !isOtherDepartment(d.title))) {
      return res.status(409).json({ success: false, code: "COLLEGE_HAS_DEPARTMENTS", ...GLOBAL_ERRORS.COLLEGE_HAS_DEPARTMENTS });
    }

    if (hasUsers) {
      return res.status(409).json({ success: false, code: "COLLEGE_HAS_USERS", ...GLOBAL_ERRORS.COLLEGE_HAS_USERS });
    }

    if (departments.length) {
      await Department.deleteMany({ college: id });
    }
    await College.findByIdAndDelete(id);

    logActivity(req, { action: "deleteCollege", details: college });

    return res
      .status(200)
      .json({ success: true, message: "تم حذف الكلية بنجاح" });
  } catch (error) {
    return next(error);
  }
};

const getColleges = async (req, res, next) => {
  try {
    const { universityId } = req.query;
    const hasFilter = isProvided(universityId);

    const [university, colleges] = await Promise.all([
      hasFilter ? University.exists({ _id: universityId }) : true,
      College.find(hasFilter ? { university: universityId } : {})
        .populate("university", "title")
        .sort({ title: 1 })
        .lean(),
    ]);
    if (!university) {
      return res.status(404).json({ success: false, code: "UNIVERSITY_NOT_FOUND", ...GLOBAL_ERRORS.UNIVERSITY_NOT_FOUND });
    }

    return res.status(200).json({ success: true, data: colleges });
  } catch (error) {
    return next(error);
  }
};

const getCollegeById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const college = await College.findById(id)
      .populate("university", "title")
      .lean();
    if (!college) {
      return res.status(404).json({ success: false, code: "COLLEGE_NOT_FOUND", ...GLOBAL_ERRORS.COLLEGE_NOT_FOUND });
    }

    return res.status(200).json({ success: true, data: college });
  } catch (error) {
    return next(error);
  }
};

const addDepartment = async (req, res, next) => {
  try {
    const { college, title } = req.body;

    const resolved = await resolveAcademicRefs({ college });
    if (resolved.error) {
      return res.status(resolved.error.status).json({ success: false, code: resolved.error.code, ...GLOBAL_ERRORS[resolved.error.code] });
    }

    const duplicate = await Department.findOne({
      college,
      title: titleRegex(title),
    }).lean();
    if (duplicate) {
      return res.status(409).json({ success: false, code: "DUPLICATE_DEPARTMENT", ...GLOBAL_ERRORS.DUPLICATE_DEPARTMENT });
    }

    const department = await Department.create({ college, title });

    logActivity(req, { action: "addDepartment", details: department });

    return res.status(201).json({
      success: true,
      message: "تم إضافة القسم بنجاح",
      data: { ...department.toObject(), college: resolved.college },
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ success: false, code: "DUPLICATE_DEPARTMENT", ...GLOBAL_ERRORS.DUPLICATE_DEPARTMENT });
    }
    return next(error);
  }
};

const updateDepartment = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { college, title } = req.body;

    const [current, resolved] = await Promise.all([
      Department.findById(id).lean(),
      resolveAcademicRefs({ college }),
    ]);
    if (!current) {
      return res.status(404).json({ success: false, code: "DEPARTMENT_NOT_FOUND", ...GLOBAL_ERRORS.DEPARTMENT_NOT_FOUND });
    }
    if (resolved.error) {
      return res.status(resolved.error.status).json({ success: false, code: resolved.error.code, ...GLOBAL_ERRORS[resolved.error.code] });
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
        return res.status(409).json({ success: false, code: "DUPLICATE_DEPARTMENT", ...GLOBAL_ERRORS.DUPLICATE_DEPARTMENT });
      }
    }

    const department = await Department.findByIdAndUpdate(
      id,
      { college, title },
      { returnDocument: "after", runValidators: true },
    );

    const data = { ...department.toObject(), college: resolved.college };
    logActivity(req, { action: "updateDepartment", details: data });

    return res.status(200).json({
      success: true,
      message: "تم تحديث القسم بنجاح",
      data,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ success: false, code: "DUPLICATE_DEPARTMENT", ...GLOBAL_ERRORS.DUPLICATE_DEPARTMENT });
    }
    return next(error);
  }
};

const deleteDepartment = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (await User.exists({ department: id })) {
      return res.status(409).json({ success: false, code: "DEPARTMENT_HAS_USERS", ...GLOBAL_ERRORS.DEPARTMENT_HAS_USERS });
    }

    const department = await Department.findByIdAndDelete(id);
    if (!department) {
      return res.status(404).json({ success: false, code: "DEPARTMENT_NOT_FOUND", ...GLOBAL_ERRORS.DEPARTMENT_NOT_FOUND });
    }

    logActivity(req, { action: "deleteDepartment", details: department });

    return res
      .status(200)
      .json({ success: true, message: "تم حذف القسم بنجاح" });
  } catch (error) {
    return next(error);
  }
};

const getDepartments = async (req, res, next) => {
  try {
    const { collegeId } = req.query;
    const hasFilter = isProvided(collegeId);

    const [college, departments] = await Promise.all([
      hasFilter ? College.exists({ _id: collegeId }) : true,
      Department.find(hasFilter ? { college: collegeId } : {})
        .populate("college", "title")
        .sort({ title: 1 })
        .lean(),
    ]);
    if (!college) {
      return res.status(404).json({ success: false, code: "COLLEGE_NOT_FOUND", ...GLOBAL_ERRORS.COLLEGE_NOT_FOUND });
    }

    return res.status(200).json({ success: true, data: departments });
  } catch (error) {
    return next(error);
  }
};

const getDepartmentById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const department = await Department.findById(id)
      .populate("college", "title")
      .lean();
    if (!department) {
      return res.status(404).json({ success: false, code: "DEPARTMENT_NOT_FOUND", ...GLOBAL_ERRORS.DEPARTMENT_NOT_FOUND });
    }

    return res.status(200).json({ success: true, data: department });
  } catch (error) {
    return next(error);
  }
};

const getDepartmentsByCollege = async (req, res, next) => {
  try {
    const { collegeId } = req.params;

    const [college, departments] = await Promise.all([
      College.exists({ _id: collegeId }),
      Department.find({ college: collegeId }).sort({ title: 1 }).lean(),
    ]);
    if (!college) {
      return res.status(404).json({ success: false, code: "COLLEGE_NOT_FOUND", ...GLOBAL_ERRORS.COLLEGE_NOT_FOUND });
    }

    return res.status(200).json({ success: true, data: departments });
  } catch (error) {
    return next(error);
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