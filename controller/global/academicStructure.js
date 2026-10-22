// كنترولر الهيكل الأكاديمي: الجامعات والكليات والأقسام (إضافة وتعديل وحذف وعرض)، وكل جامعة بتتعمل لها كلية "اخرى" وقسم "آخر" تلقائياً.

const mongoose = require("mongoose");
const { logActivity } = require("../../middleware/activityLogger");
const University = require("../../models/global/University");
const College = require("../../models/global/College");
const Department = require("../../models/global/Department");
const User = require("../../models/global/User");

const UNIVERSITY_NOT_FOUND = "الجامعة غير موجودة";
const COLLEGE_NOT_FOUND = "الكلية غير موجودة";
const DEPARTMENT_NOT_FOUND = "القسم غير موجود";
const DUPLICATE_UNIVERSITY = "هذه الجامعة مضافة بالفعل";
const DUPLICATE_COLLEGE = "هذه الكلية مضافة بالفعل";
const DUPLICATE_DEPARTMENT = "هذا القسم مضاف بالفعل لنفس الكلية";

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
      return { error: { status: 400, message: "معرف الجامعة غير صالح" } };
    }
    if (!universityDoc) {
      return { error: { status: 404, message: UNIVERSITY_NOT_FOUND } };
    }
  }

  const effectiveUniversityId = hasUniversity
    ? String(universityDoc._id)
    : isProvided(currentUniversity)
      ? String(currentUniversity)
      : null;

  if (hasCollege) {
    if (!isValidId(college)) {
      return { error: { status: 400, message: "معرّف الكلية غير صالح" } };
    }
    if (!collegeDoc) {
      return { error: { status: 404, message: COLLEGE_NOT_FOUND } };
    }
    if (
      effectiveUniversityId &&
      String(collegeDoc.university) !== effectiveUniversityId
    ) {
      return {
        error: { status: 400, message: "الكلية المحددة لا تتبع هذه الجامعة" },
      };
    }
  }

  const effectiveCollegeId = hasCollege
    ? String(collegeDoc._id)
    : isProvided(currentCollege)
      ? String(currentCollege)
      : null;

  if (hasDepartment) {
    if (!isValidId(department)) {
      return { error: { status: 400, message: "معرف القسم غير صالح" } };
    }
    if (!departmentDoc) {
      return { error: { status: 404, message: DEPARTMENT_NOT_FOUND } };
    }
    if (
      effectiveCollegeId &&
      String(departmentDoc.college) !== effectiveCollegeId
    ) {
      return {
        error: { status: 400, message: "القسم المحدد لا يتبع هذه الكلية" },
      };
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
const addUniversity = async (req, res) => {
  try {
    const { title } = req.body;

    const duplicate = await University.findOne({
      title: titleRegex(title),
    }).lean();
    if (duplicate) {
      return res
        .status(409)
        .json({ success: false, message: DUPLICATE_UNIVERSITY });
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
      return res
        .status(409)
        .json({ success: false, message: DUPLICATE_UNIVERSITY });
    }
    if (error?.name === "ValidationError") {
      const first = Object.values(error.errors || {})[0];
      return res
        .status(400)
        .json({ success: false, message: first?.message || "بيانات غير صالحة" });
    }
    console.error("academicStructure addUniversity:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const updateUniversity = async (req, res) => {
  try {
    const { id } = req.params;
    const { title } = req.body;

    const [current, duplicate] = await Promise.all([
      University.findById(id).lean(),
      University.findOne({ title: titleRegex(title), _id: { $ne: id } }).lean(),
    ]);
    if (!current) {
      return res
        .status(404)
        .json({ success: false, message: UNIVERSITY_NOT_FOUND });
    }
    if (duplicate && !sameTitle(current.title, title)) {
      return res
        .status(409)
        .json({ success: false, message: DUPLICATE_UNIVERSITY });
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
      return res
        .status(409)
        .json({ success: false, message: DUPLICATE_UNIVERSITY });
    }
    if (error?.name === "ValidationError") {
      const first = Object.values(error.errors || {})[0];
      return res
        .status(400)
        .json({ success: false, message: first?.message || "بيانات غير صالحة" });
    }
    console.error("academicStructure updateUniversity:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

/*
 * ممنوع حذف جامعة فيها كليات أو أقسام حقيقية (غير الافتراضية) أو مرتبطة بمستخدمين.
 * الحذف أقسام ← كليات ← جامعة، عشان لو فشل في النص مفيش حاجة تبقى يتيمة.
 */
const deleteUniversity = async (req, res) => {
  try {
    const { id } = req.params;

    const [university, colleges, hasUsers] = await Promise.all([
      University.findById(id).lean(),
      College.find({ university: id }).select("_id title").lean(),
      User.exists({ university: id }),
    ]);
    if (!university) {
      return res
        .status(404)
        .json({ success: false, message: UNIVERSITY_NOT_FOUND });
    }

    if (colleges.some((c) => !isOtherCollege(c.title))) {
      return res.status(409).json({
        success: false,
        message: "لا يمكن حذف الجامعة لوجود كليات مسجلة بها",
      });
    }

    const collegeIds = colleges.map((c) => c._id);
    if (collegeIds.length) {
      const departments = await Department.find({
        college: { $in: collegeIds },
      })
        .select("title")
        .lean();
      if (departments.some((d) => !isOtherDepartment(d.title))) {
        return res.status(409).json({
          success: false,
          message: "لا يمكن حذف الكلية لوجود أقسام مسجلة بها",
        });
      }
    }

    if (hasUsers) {
      return res.status(409).json({
        success: false,
        message: "لا يمكن حذف الجامعة لارتباطها بمستخدمين",
      });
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
    console.error("academicStructure deleteUniversity:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const getUniversities = async (req, res) => {
  try {
    const universities = await University.find().sort({ title: 1 }).lean();
    return res.status(200).json({ success: true, data: universities });
  } catch (error) {
    console.error("academicStructure getUniversities:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const getUniversityById = async (req, res) => {
  try {
    const { id } = req.params;

    const university = await University.findById(id).lean();
    if (!university) {
      return res
        .status(404)
        .json({ success: false, message: UNIVERSITY_NOT_FOUND });
    }

    return res.status(200).json({ success: true, data: university });
  } catch (error) {
    console.error("academicStructure getUniversityById:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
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

const getAcademicStructureTree = async (req, res) => {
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
    console.error("academicStructure getAcademicStructureTree:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const getCollegeDepartmentTree = async (req, res) => {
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
    console.error(
      "academicStructure getCollegeDepartmentTree:",
      error?.message,
    );
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

// لو القسم الافتراضي فشل الكلية بتتمسح
const addCollege = async (req, res) => {
  try {
    const { university, title } = req.body;

    const resolved = await resolveAcademicRefs({ university });
    if (resolved.error) {
      return res
        .status(resolved.error.status)
        .json({ success: false, message: resolved.error.message });
    }

    const duplicate = await College.findOne({
      university,
      title: titleRegex(title),
    }).lean();
    if (duplicate) {
      return res
        .status(409)
        .json({ success: false, message: DUPLICATE_COLLEGE });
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
      return res
        .status(409)
        .json({ success: false, message: DUPLICATE_COLLEGE });
    }
    if (error?.name === "ValidationError") {
      const first = Object.values(error.errors || {})[0];
      return res
        .status(400)
        .json({ success: false, message: first?.message || "بيانات غير صالحة" });
    }
    console.error("academicStructure addCollege:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const updateCollege = async (req, res) => {
  try {
    const { id } = req.params;
    const { university, title } = req.body;

    const [current, resolved] = await Promise.all([
      College.findById(id).lean(),
      resolveAcademicRefs({ university }),
    ]);
    if (!current) {
      return res
        .status(404)
        .json({ success: false, message: COLLEGE_NOT_FOUND });
    }
    if (resolved.error) {
      return res
        .status(resolved.error.status)
        .json({ success: false, message: resolved.error.message });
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
        return res
          .status(409)
          .json({ success: false, message: DUPLICATE_COLLEGE });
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
      return res
        .status(409)
        .json({ success: false, message: DUPLICATE_COLLEGE });
    }
    if (error?.name === "ValidationError") {
      const first = Object.values(error.errors || {})[0];
      return res
        .status(400)
        .json({ success: false, message: first?.message || "بيانات غير صالحة" });
    }
    console.error("academicStructure updateCollege:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

/*
 * ممنوع حذف كلية فيها أقسام حقيقية (غير الافتراضي) أو مرتبطة بمستخدمين.
 * الأقسام بتتمسح قبل الكلية عشان مفيش حاجة تبقى يتيمة لو حصل خطأ.
 */
const deleteCollege = async (req, res) => {
  try {
    const { id } = req.params;

    const [college, departments, hasUsers] = await Promise.all([
      College.findById(id).lean(),
      Department.find({ college: id }).select("_id title").lean(),
      User.exists({ college: id }),
    ]);
    if (!college) {
      return res
        .status(404)
        .json({ success: false, message: COLLEGE_NOT_FOUND });
    }

    if (departments.some((d) => !isOtherDepartment(d.title))) {
      return res
        .status(409)
        .json({ success: false, message: "لا يمكن حذف الكلية لوجود أقسام مسجلة بها" });
    }

    if (hasUsers) {
      return res.status(409).json({
        success: false,
        message: "لا يمكن حذف الكلية لارتباطها بمستخدمين",
      });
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
    console.error("academicStructure deleteCollege:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const getColleges = async (req, res) => {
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
      return res
        .status(404)
        .json({ success: false, message: UNIVERSITY_NOT_FOUND });
    }

    return res.status(200).json({ success: true, data: colleges });
  } catch (error) {
    console.error("academicStructure getColleges:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const getCollegeById = async (req, res) => {
  try {
    const { id } = req.params;

    const college = await College.findById(id)
      .populate("university", "title")
      .lean();
    if (!college) {
      return res
        .status(404)
        .json({ success: false, message: COLLEGE_NOT_FOUND });
    }

    return res.status(200).json({ success: true, data: college });
  } catch (error) {
    console.error("academicStructure getCollegeById:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const addDepartment = async (req, res) => {
  try {
    const { college, title } = req.body;

    const resolved = await resolveAcademicRefs({ college });
    if (resolved.error) {
      return res
        .status(resolved.error.status)
        .json({ success: false, message: resolved.error.message });
    }

    const duplicate = await Department.findOne({
      college,
      title: titleRegex(title),
    }).lean();
    if (duplicate) {
      return res
        .status(409)
        .json({ success: false, message: DUPLICATE_DEPARTMENT });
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
      return res
        .status(409)
        .json({ success: false, message: DUPLICATE_DEPARTMENT });
    }
    if (error?.name === "ValidationError") {
      const first = Object.values(error.errors || {})[0];
      return res
        .status(400)
        .json({ success: false, message: first?.message || "بيانات غير صالحة" });
    }
    console.error("academicStructure addDepartment:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const updateDepartment = async (req, res) => {
  try {
    const { id } = req.params;
    const { college, title } = req.body;

    const [current, resolved] = await Promise.all([
      Department.findById(id).lean(),
      resolveAcademicRefs({ college }),
    ]);
    if (!current) {
      return res
        .status(404)
        .json({ success: false, message: DEPARTMENT_NOT_FOUND });
    }
    if (resolved.error) {
      return res
        .status(resolved.error.status)
        .json({ success: false, message: resolved.error.message });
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
        return res
          .status(409)
          .json({ success: false, message: DUPLICATE_DEPARTMENT });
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
      return res
        .status(409)
        .json({ success: false, message: DUPLICATE_DEPARTMENT });
    }
    if (error?.name === "ValidationError") {
      const first = Object.values(error.errors || {})[0];
      return res
        .status(400)
        .json({ success: false, message: first?.message || "بيانات غير صالحة" });
    }
    console.error("academicStructure updateDepartment:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const deleteDepartment = async (req, res) => {
  try {
    const { id } = req.params;

    if (await User.exists({ department: id })) {
      return res
        .status(409)
        .json({ success: false, message: "لا يمكن حذف القسم لارتباطه بمستخدمين" });
    }

    const department = await Department.findByIdAndDelete(id);
    if (!department) {
      return res
        .status(404)
        .json({ success: false, message: DEPARTMENT_NOT_FOUND });
    }

    logActivity(req, { action: "deleteDepartment", details: department });

    return res
      .status(200)
      .json({ success: true, message: "تم حذف القسم بنجاح" });
  } catch (error) {
    console.error("academicStructure deleteDepartment:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const getDepartments = async (req, res) => {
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
      return res
        .status(404)
        .json({ success: false, message: COLLEGE_NOT_FOUND });
    }

    return res.status(200).json({ success: true, data: departments });
  } catch (error) {
    console.error("academicStructure getDepartments:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const getDepartmentById = async (req, res) => {
  try {
    const { id } = req.params;

    const department = await Department.findById(id)
      .populate("college", "title")
      .lean();
    if (!department) {
      return res
        .status(404)
        .json({ success: false, message: DEPARTMENT_NOT_FOUND });
    }

    return res.status(200).json({ success: true, data: department });
  } catch (error) {
    console.error("academicStructure getDepartmentById:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const getDepartmentsByCollege = async (req, res) => {
  try {
    const { collegeId } = req.params;

    const [college, departments] = await Promise.all([
      College.exists({ _id: collegeId }),
      Department.find({ college: collegeId }).sort({ title: 1 }).lean(),
    ]);
    if (!college) {
      return res
        .status(404)
        .json({ success: false, message: COLLEGE_NOT_FOUND });
    }

    return res.status(200).json({ success: true, data: departments });
  } catch (error) {
    console.error(
      "academicStructure getDepartmentsByCollege:",
      error?.message,
    );
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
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