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
} = require("../../validators/authorValidators");

/* ================================================================== */
/* الرسائل والثوابت                                                     */
/* ================================================================== */

const MSG = {
  DUPLICATE_NATIONAL_ID: "المؤلف ده (بنفس الرقم القومي) مضاف عندك قبل كده",
  NOT_FOUND: "المؤلف غير موجود",
  INVALID_ID: "معرّف المؤلف غير صالح",
  INVALID_DATA: "بيانات غير صالحة",
  IN_USE: "لا يمكن حذف مؤلف مستخدم في طلب تقديم",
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

/* ================================================================== */
/* دوال مساعدة                                                          */
/* ================================================================== */

/* رد فشل بالشكل الموحّد */
const fail = (res, status, message, extra = {}) =>
  res.status(status).json({ success: false, message, ...extra });

/*
 * الـ catch المركزي: تكرار الرقم القومي (11000) 409، أخطاء البيانات والـ ID 400،
 * والباقي 500 برسالة عامة (التفاصيل في الـ console بس).
 */
const serverError = (res, error) => {
  if (error?.code === 11000) return fail(res, 409, MSG.DUPLICATE_NATIONAL_ID);
  if (error?.name === "ValidationError") {
    const first = Object.values(error.errors || {})[0];
    return fail(res, 400, first?.message || MSG.INVALID_DATA);
  }
  if (error?.name === "CastError") return fail(res, 400, MSG.INVALID_ID);

  console.error("author:", error?.message);
  return fail(res, 500, MSG.SERVER_ERROR);
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/* ================================================================== */
/* مؤلفات صاحب طلب تاني                                                 */
/* ================================================================== */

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

/* ================================================================== */
/* إضافة وتعديل وحذف                                                    */
/* ================================================================== */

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
    return serverError(res, error);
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
    if (!author) return fail(res, 404, MSG.NOT_FOUND);

    const current = author.toObject();
    for (const key of NON_EDITABLE_FIELDS) delete current[key];

    const merged = normalizeAffiliation({ ...current, ...req.body });
    const result = authorSchema.safeParse(merged);

    if (!result.success) {
      const formatted = formatZodError(result.error);
      return fail(res, 400, buildSummaryMessage(formatted), formatted);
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
    return serverError(res, error);
  }
};

/* حذف مؤلف (بتاعك بس). ممنوع لو مستخدم في أي طلب، عشان الطلب متتكسرش بياناته */
const deleteAuthor = async (req, res) => {
  try {
    const author = await Author.findOne({
      _id: req.params.id,
      owner: req.user._id,
    });
    if (!author) return fail(res, 404, MSG.NOT_FOUND);

    const inUse = await Application.exists({
      "internationalResearchEvaluation.researchAuthors": author._id,
    });
    if (inUse) return fail(res, 409, MSG.IN_USE);

    await author.deleteOne();

    logActivity(req, { action: "authors_*_DELETE", details: author });

    return res
      .status(200)
      .json({ success: true, message: "تم حذف المؤلف بنجاح" });
  } catch (error) {
    return serverError(res, error);
  }
};

/* ================================================================== */
/* العرض                                                                */
/* ================================================================== */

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
    return serverError(res, error);
  }
};

/* مؤلف واحد (بتاعك بس) */
const getAuthor = async (req, res) => {
  try {
    const author = await Author.findOne({
      _id: req.params.id,
      owner: req.user._id,
    });
    if (!author) return fail(res, 404, MSG.NOT_FOUND);

    return res.status(200).json({ success: true, data: author });
  } catch (error) {
    return serverError(res, error);
  }
};

module.exports = {
  createAuthor,
  getMyAuthors,
  getAuthor,
  updateAuthor,
  deleteAuthor,
};