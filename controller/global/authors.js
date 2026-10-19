// كنترولر المؤلفين: كل مستخدم بيدير قايمة مؤلفينه (إضافة وتعديل وحذف وعرض)، والإدارة والمحكّم المعيّن يشوفوا مؤلفات صاحب الطلب.

const { logActivity } = require("../../middleware/activityLogger");
const {
  formatZodError,
  buildSummaryMessage,
} = require("../../middleware/validate");
const Author = require("../../models/global/Author");
const Application = require("../../models/scientificPublishing/Application");
const { STATUS } = require("../../utils/applicationStatus");
const {
  authorSchema,
  normalizeAffiliation,
} = require("../../validators/catalogValidators");

const MSG = {
  NOT_FOUND: "المؤلف غير موجود",
  SERVER_ERROR: "حدث خطأ في الخادم",
};

/* الأدوار اللي تشوف مؤلفات أي صاحب طلب */
const FULL_ACCESS_ROLES = new Set(["admin", "supervisor"]);

/* الحقول اللي بتظهر لما تشوف مؤلفات حد تاني (من غير الرقم القومي) */
const OTHER_OWNER_FIELDS =
  "nameAr nameEn email job academicDegree belongsToQU university college department";

/* الحقول اللي بيشتغل عليها البحث (الرقم القومي بس لصاحب المؤلفين نفسه) */
const SEARCH_FIELDS_OWN = ["nameAr", "nameEn", "email", "nationalId"];
const SEARCH_FIELDS_OTHER = ["nameAr", "nameEn", "email"];

/* حقول مبتتحدّثش من الـ document القديم عند التعديل */
const NON_EDITABLE_FIELDS = ["_id", "owner", "createdAt", "updatedAt", "__v"];

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/*
 * هل المستخدم يقدر يشوف مؤلفات صاحب الطلب ده؟
 *  - admin / supervisor: أي حد
 *  - المحكّم: بس لو معيّن على طلب مقدَّم (مش مسودة) للشخص ده
 *  - غير كده: لأ
 */
const canViewOwnerAuthors = async (user, ownerId) => {
  if (FULL_ACCESS_ROLES.has(user.role)) return true;
  if (user.role !== "judge") return false;

  const assigned = await Application.exists({
    applicantId: ownerId,
    judgmentIds: user._id,
    status: { $ne: STATUS.DRAFT },
  });
  return Boolean(assigned);
};

/* مؤلفات مين هتتعرض؟ لو الطلب مش مسموح بيرجع لمؤلفات المستخدم نفسه من غير رسالة */
const resolveOwner = async (user, requestedOwner) => {
  const ownId = String(user._id);
  const requested = requestedOwner ? String(requestedOwner) : ownId;

  if (requested !== ownId && (await canViewOwnerAuthors(user, requested))) {
    return { ownerId: requested, isOtherOwner: true };
  }
  return { ownerId: ownId, isOtherOwner: false };
};

/* إضافة مؤلف لقايمة المستخدم الحالي */
const createAuthor = async (req, res) => {
  try {
    const payload = normalizeAffiliation({ ...req.body });
    const author = await Author.create({ ...payload, owner: req.user._id });

    logActivity(req, { action: "authors_POST", details: author });

    return res.status(201).json({
      success: true,
      message: "تمت إضافة المؤلف بنجاح",
      data: author,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res
        .status(409)
        .json({ success: false, message: "المؤلف ده (بنفس الرقم القومي) مضاف عندك قبل كده" });
    }
    if (error?.name === "ValidationError") {
      const first = Object.values(error.errors || {})[0];
      return res
        .status(400)
        .json({ success: false, message: first?.message || "بيانات غير صالحة" });
    }
    console.error("authors createAuthor:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: MSG.SERVER_ERROR });
  }
};

/*
 * تعديل مؤلف (بتاعك بس).
 * بيدمج البيانات الجديدة مع القديمة ويفحص النتيجة كلها بـ authorSchema،
 * عشان قواعد الانتماء لجامعة قنا تتطبق على الشكل النهائي.
 */
const updateAuthor = async (req, res) => {
  try {
    const author = await Author.findOne({
      _id: req.params.id,
      owner: req.user._id,
    });
    if (!author) {
      return res
        .status(404)
        .json({ success: false, message: MSG.NOT_FOUND });
    }

    const current = author.toObject();
    for (const key of NON_EDITABLE_FIELDS) delete current[key];

    const merged = normalizeAffiliation({ ...current, ...req.body });
    const result = authorSchema.safeParse(merged);

    if (!result.success) {
      const formatted = formatZodError(result.error);
      return res.status(400).json({
        success: false,
        message: buildSummaryMessage(formatted),
        ...formatted,
      });
    }

    // الحقول الاختيارية بتتحط صراحة عشان لو اتشالت (undefined) تتمسح من الـ document
    author.set(result.data);
    author.set({
      university: result.data.university,
      college: result.data.college,
      department: result.data.department,
      nationalId: result.data.nationalId,
    });

    await author.save();

    logActivity(req, { action: "authors_*_PUT", details: author });

    return res.status(200).json({
      success: true,
      message: "تم تحديث بيانات المؤلف بنجاح",
      data: author,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res
        .status(409)
        .json({ success: false, message: "المؤلف ده (بنفس الرقم القومي) مضاف عندك قبل كده" });
    }
    if (error?.name === "ValidationError") {
      const first = Object.values(error.errors || {})[0];
      return res
        .status(400)
        .json({ success: false, message: first?.message || "بيانات غير صالحة" });
    }
    console.error("authors updateAuthor:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: MSG.SERVER_ERROR });
  }
};

/* حذف مؤلف (بتاعك بس). ممنوع لو مستخدم في أي طلب، عشان الطلب متتكسرش بياناته */
const deleteAuthor = async (req, res) => {
  try {
    const author = await Author.findOne({
      _id: req.params.id,
      owner: req.user._id,
    });
    if (!author) {
      return res
        .status(404)
        .json({ success: false, message: MSG.NOT_FOUND });
    }

    const inUse = await Application.exists({
      "internationalResearchEvaluation.researchAuthors": author._id,
    });
    if (inUse) {
      return res.status(409).json({ success: false, message: "لا يمكن حذف مؤلف مستخدم في طلب تقديم" });
    }

    await author.deleteOne();

    logActivity(req, { action: "authors_*_DELETE", details: author });

    return res
      .status(200)
      .json({ success: true, message: "تم حذف المؤلف بنجاح" });
  } catch (error) {
    console.error("authors deleteAuthor:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: MSG.SERVER_ERROR });
  }
};

/*
 * قايمة المؤلفين مع بحث وفلتر قنا وصفحات.
 * ?owner= بيعرض مؤلفات صاحب طلب (لو مسموح)، وبيتخفى منها الرقم القومي ومبيتبحثش بيه.
 */
const getMyAuthors = async (req, res) => {
  try {
    const { search, belongsToQU, page, limit, owner } = req.query;

    const { ownerId, isOtherOwner } = await resolveOwner(req.user, owner);
    const filter = { owner: ownerId };

    if (belongsToQU !== undefined) {
      filter.belongsToQU = belongsToQU === "true";
    }

    if (search) {
      const rx = new RegExp(escapeRegex(search), "i");
      const fields = isOtherOwner ? SEARCH_FIELDS_OTHER : SEARCH_FIELDS_OWN;
      filter.$or = fields.map((field) => ({ [field]: rx }));
    }

    let authorQuery = Author.find(filter);
    if (isOtherOwner) authorQuery = authorQuery.select(OTHER_OWNER_FIELDS);

    const [authors, total] = await Promise.all([
      authorQuery
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Author.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      data: authors,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit) || 0,
      },
    });
  } catch (error) {
    console.error("authors getMyAuthors:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: MSG.SERVER_ERROR });
  }
};

/* مؤلف واحد (بتاعك بس) */
const getAuthor = async (req, res) => {
  try {
    const author = await Author.findOne({
      _id: req.params.id,
      owner: req.user._id,
    }).lean();
    if (!author) {
      return res
        .status(404)
        .json({ success: false, message: MSG.NOT_FOUND });
    }

    return res.status(200).json({ success: true, data: author });
  } catch (error) {
    console.error("authors getAuthor:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: MSG.SERVER_ERROR });
  }
};

module.exports = {
  createAuthor,
  getMyAuthors,
  getAuthor,
  updateAuthor,
  deleteAuthor,
};
