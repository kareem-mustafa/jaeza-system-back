// كنترولر الهيكل الأكاديمي: الجامعات والكليات والأقسام (إضافة وتعديل وحذف وعرض)، وكل جامعة بتتعمل لها كلية "اخرى" وقسم "آخر" تلقائياً.

const mongoose = require("mongoose");
const { logActivity } = require("../../middleware/activityLogger");
const University = require("../../models/global/University");
const College = require("../../models/global/College");
const Department = require("../../models/global/Department");
const User = require("../../models/global/User");

/* ================================================================== */
/* الرسائل                                                              */
/* ================================================================== */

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

/* ================================================================== */
/* دوال مساعدة عامة                                                     */
/* ================================================================== */

const isValidId = (id) => mongoose.isValidObjectId(id);

/* رد فشل بالشكل الموحّد */
const fail = (res, status, message) =>
  res.status(status).json({ success: false, message });

/*
 * الـ catch المركزي: لو فيه رسالة تكرار والخطأ تكرار مفتاح (11000) بيرجع 409،
 * وغير كده 500 برسالة عامة (التفاصيل في الـ console بس).
 */
const serverError = (res, error, duplicateMessage) => {
  if (duplicateMessage && error.code === 11000) {
    return fail(res, 409, duplicateMessage);
  }
  console.error("academicStructure:", error.message);
  return fail(res, 500, MSG.SERVER_ERROR);
};

/* هل القيمة مبعوتة وفيها كلام؟ */
const isProvided = (value) =>
  value !== undefined && value !== null && String(value).trim() !== "";

/* ================================================================== */
/* مقارنة العناوين                                                      */
/* ================================================================== */

/* هل العنوانين نفس الكلام (من غير مراعاة المسافات وحالة الحروف)؟ */
const sameTitle = (a, b) =>
  String(a || "")
    .trim()
    .toLowerCase() ===
  String(b || "")
    .trim()
    .toLowerCase();

const escapeRegex = (value) =>
  String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/* شرط بحث بالعنوان بالظبط (من غير مراعاة حالة الحروف) */
const titleRegex = (title) => ({
  $regex: `^${escapeRegex(title)}$`,
  $options: "i",
});

/* ================================================================== */
/* التحقق من الجامعة والكلية والقسم (بيتصدّر لكنترولرات تانية)           */
/* ================================================================== */

/*
 * بيتأكد إن الجامعة والكلية والقسم موجودين وكل واحد تابع للي فوقه.
 * ممكن يتمرر currentUniversity / currentCollege لما حاجة منهم مش مبعوتة (تعديل).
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

  let universityDoc = null;

  if (hasUniversity) {
    if (!isValidId(university)) {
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
    if (!isValidId(college)) {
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
    if (!isValidId(department)) {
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

/* ================================================================== */
/* الكلية والقسم الافتراضيين ("اخرى" / "آخر")                           */
/* ================================================================== */

const OTHER_COLLEGE_TITLE = "اخرى";
const OTHER_DEPARTMENT_TITLE = "آخر";

const isOtherCollege = (title) => sameTitle(title, OTHER_COLLEGE_TITLE);
const isOtherDepartment = (title) => sameTitle(title, OTHER_DEPARTMENT_TITLE);

/* قسم "آخر" لكلية */
const createDefaultDepartment = (collegeId) =>
  Department.create({ college: collegeId, title: OTHER_DEPARTMENT_TITLE });

/* كلية "اخرى" لجامعة (مع قسمها الافتراضي، ولو القسم فشل الكلية بتتمسح) */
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

/* ================================================================== */
/* الجامعات                                                             */
/* ================================================================== */

/* إضافة جامعة (مع كليتها وقسمها الافتراضيين، ولو فشلوا الجامعة بتتمسح) */
const addUniversity = async (req, res) => {
  try {
    const { title } = req.body;

    const duplicate = await University.findOne({
      title: titleRegex(title),
    }).lean();
    if (duplicate) return fail(res, 409, MSG.DUPLICATE_UNIVERSITY);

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
    return serverError(res, error, MSG.DUPLICATE_UNIVERSITY);
  }
};

/* تعديل اسم جامعة */
const updateUniversity = async (req, res) => {
  try {
    const { id } = req.params;
    const { title } = req.body;

    if (!isValidId(id)) return fail(res, 400, MSG.INVALID_UNIVERSITY_ID);

    const current = await University.findById(id);
    if (!current) return fail(res, 404, MSG.UNIVERSITY_NOT_FOUND);

    if (!sameTitle(current.title, title)) {
      const duplicate = await University.findOne({
        title: titleRegex(title),
        _id: { $ne: id },
      }).lean();
      if (duplicate) return fail(res, 409, MSG.DUPLICATE_UNIVERSITY);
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
    return serverError(res, error, MSG.DUPLICATE_UNIVERSITY);
  }
};

/*
 * حذف جامعة. ممنوع لو فيها كليات أو أقسام حقيقية (غير الافتراضية) أو مرتبطة بمستخدمين.
 * الحذف بيبدأ بالأقسام ثم الكليات ثم الجامعة، عشان لو فشل في النص مفيش حاجة تبقى يتيمة.
 */
const deleteUniversity = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) return fail(res, 400, MSG.INVALID_UNIVERSITY_ID);

    const university = await University.findById(id).lean();
    if (!university) return fail(res, 404, MSG.UNIVERSITY_NOT_FOUND);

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

    if (await User.exists({ university: id })) {
      return fail(res, 409, MSG.UNIVERSITY_IN_USE);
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
    return serverError(res, error);
  }
};

/* كل الجامعات (مرتبة بالاسم) */
const getUniversities = async (req, res) => {
  try {
    const universities = await University.find().sort({ title: 1 }).lean();
    return res.status(200).json({ success: true, data: universities });
  } catch (error) {
    return serverError(res, error);
  }
};

/* جامعة واحدة */
const getUniversityById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) return fail(res, 400, MSG.INVALID_UNIVERSITY_ID);

    const university = await University.findById(id).lean();
    if (!university) return fail(res, 404, MSG.UNIVERSITY_NOT_FOUND);

    return res.status(200).json({ success: true, data: university });
  } catch (error) {
    return serverError(res, error);
  }
};

/* ================================================================== */
/* الشجرة (جامعات ← كليات ← أقسام)                                      */
/* ================================================================== */

/* بيجيب الجامعات والكليات والأقسام مرة واحدة، والأقسام متجمّعة حسب الكلية */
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

/* الشجرة بالشكل: جامعة ← كلياتها ← أقسام كل كلية */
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
    return serverError(res, error);
  }
};

/* الشجرة بالشكل: كلية ← أقسامها (ومعاها قايمة الجامعات) */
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
    return serverError(res, error);
  }
};

/* ================================================================== */
/* الكليات                                                              */
/* ================================================================== */

/* إضافة كلية لجامعة (مع قسمها الافتراضي، ولو فشل الكلية بتتمسح) */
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
    if (duplicate) return fail(res, 409, MSG.DUPLICATE_COLLEGE);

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
    return serverError(res, error, MSG.DUPLICATE_COLLEGE);
  }
};

/* تعديل كلية (اسمها أو الجامعة التابعة لها) */
const updateCollege = async (req, res) => {
  try {
    const { id } = req.params;
    const { university, title } = req.body;

    if (!isValidId(id)) return fail(res, 400, MSG.INVALID_COLLEGE_ID);

    const current = await College.findById(id);
    if (!current) return fail(res, 404, MSG.COLLEGE_NOT_FOUND);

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
      if (duplicate) return fail(res, 409, MSG.DUPLICATE_COLLEGE);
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
    return serverError(res, error, MSG.DUPLICATE_COLLEGE);
  }
};

/*
 * حذف كلية. ممنوع لو فيها أقسام حقيقية (غير الافتراضي) أو مرتبطة بمستخدمين.
 * الأقسام بتتمسح قبل الكلية عشان مفيش حاجة تبقى يتيمة لو حصل خطأ.
 */
const deleteCollege = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) return fail(res, 400, MSG.INVALID_COLLEGE_ID);

    const college = await College.findById(id).lean();
    if (!college) return fail(res, 404, MSG.COLLEGE_NOT_FOUND);

    const departments = await Department.find({ college: id })
      .select("_id title")
      .lean();
    if (departments.some((d) => !isOtherDepartment(d.title))) {
      return fail(res, 409, MSG.COLLEGE_HAS_DEPARTMENTS);
    }

    if (await User.exists({ college: id })) {
      return fail(res, 409, MSG.COLLEGE_IN_USE);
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
    return serverError(res, error);
  }
};

/* كل الكليات (ممكن تتفلتر بالجامعة بـ ?universityId=) */
const getColleges = async (req, res) => {
  try {
    const { universityId } = req.query;
    const filter = {};

    if (isProvided(universityId)) {
      if (!isValidId(universityId)) {
        return fail(res, 400, MSG.INVALID_UNIVERSITY_ID);
      }

      const university = await University.findById(universityId)
        .select("_id")
        .lean();
      if (!university) return fail(res, 404, MSG.UNIVERSITY_NOT_FOUND);

      filter.university = universityId;
    }

    const colleges = await College.find(filter)
      .populate("university", "title")
      .sort({ title: 1 })
      .lean();

    return res.status(200).json({ success: true, data: colleges });
  } catch (error) {
    return serverError(res, error);
  }
};

/* كلية واحدة */
const getCollegeById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) return fail(res, 400, MSG.INVALID_COLLEGE_ID);

    const college = await College.findById(id)
      .populate("university", "title")
      .lean();
    if (!college) return fail(res, 404, MSG.COLLEGE_NOT_FOUND);

    return res.status(200).json({ success: true, data: college });
  } catch (error) {
    return serverError(res, error);
  }
};

/* ================================================================== */
/* الأقسام                                                              */
/* ================================================================== */

/* إضافة قسم لكلية */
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
    if (duplicate) return fail(res, 409, MSG.DUPLICATE_DEPARTMENT);

    const department = await Department.create({ college, title });

    logActivity(req, { action: "addDepartment", details: department });

    return res.status(201).json({
      success: true,
      message: "تم إضافة القسم بنجاح",
      data: { ...department.toObject(), college: resolved.college },
    });
  } catch (error) {
    return serverError(res, error, MSG.DUPLICATE_DEPARTMENT);
  }
};

/* تعديل قسم (اسمه أو الكلية التابع لها) */
const updateDepartment = async (req, res) => {
  try {
    const { id } = req.params;
    const { college, title } = req.body;

    if (!isValidId(id)) return fail(res, 400, MSG.INVALID_DEPARTMENT_ID);

    const current = await Department.findById(id);
    if (!current) return fail(res, 404, MSG.DEPARTMENT_NOT_FOUND);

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
      if (duplicate) return fail(res, 409, MSG.DUPLICATE_DEPARTMENT);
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
    return serverError(res, error, MSG.DUPLICATE_DEPARTMENT);
  }
};

/* حذف قسم (ممنوع لو مرتبط بمستخدمين) */
const deleteDepartment = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) return fail(res, 400, MSG.INVALID_DEPARTMENT_ID);

    if (await User.exists({ department: id })) {
      return fail(res, 409, MSG.DEPARTMENT_IN_USE);
    }

    const department = await Department.findByIdAndDelete(id);
    if (!department) return fail(res, 404, MSG.DEPARTMENT_NOT_FOUND);

    logActivity(req, { action: "deleteDepartment", details: department });

    return res
      .status(200)
      .json({ success: true, message: "تم حذف القسم بنجاح" });
  } catch (error) {
    return serverError(res, error);
  }
};

/* كل الأقسام (ممكن تتفلتر بالكلية بـ ?collegeId=) */
const getDepartments = async (req, res) => {
  try {
    const { collegeId } = req.query;
    const filter = {};

    if (isProvided(collegeId)) {
      if (!isValidId(collegeId)) {
        return fail(res, 400, MSG.INVALID_COLLEGE_ID);
      }

      const college = await College.findById(collegeId).select("_id").lean();
      if (!college) return fail(res, 404, MSG.COLLEGE_NOT_FOUND);

      filter.college = collegeId;
    }

    const departments = await Department.find(filter)
      .populate("college", "title")
      .sort({ title: 1 })
      .lean();

    return res.status(200).json({ success: true, data: departments });
  } catch (error) {
    return serverError(res, error);
  }
};

/* قسم واحد */
const getDepartmentById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) return fail(res, 400, MSG.INVALID_DEPARTMENT_ID);

    const department = await Department.findById(id)
      .populate("college", "title")
      .lean();
    if (!department) return fail(res, 404, MSG.DEPARTMENT_NOT_FOUND);

    return res.status(200).json({ success: true, data: department });
  } catch (error) {
    return serverError(res, error);
  }
};

/* أقسام كلية معيّنة (من الـ path) */
const getDepartmentsByCollege = async (req, res) => {
  try {
    const { collegeId } = req.params;

    if (!isValidId(collegeId)) return fail(res, 400, MSG.INVALID_COLLEGE_ID);

    const college = await College.findById(collegeId).select("_id").lean();
    if (!college) return fail(res, 404, MSG.COLLEGE_NOT_FOUND);

    const departments = await Department.find({ college: collegeId })
      .sort({ title: 1 })
      .lean();

    return res.status(200).json({ success: true, data: departments });
  } catch (error) {
    return serverError(res, error);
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