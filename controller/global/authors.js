const { logActivity } = require("../../middleware/activityLogger");
const { formatZodError } = require("../../middleware/validate");
const Author = require("../../models/global/Author");
const {
  authorSchema,
  normalizeAffiliation,
} = require("../../validators/authorValidators");

const DUPLICATE_NATIONAL_ID = "المؤلف ده (بنفس الرقم القومي) مضاف عندك قبل كده";
const NOT_FOUND = "المؤلف غير موجود";
const SERVER_ERROR = "حدث خطأ في الخادم";

const CAN_VIEW_OTHER_OWNERS = new Set(["judge", "admin", "supervisor"]);

const OTHER_OWNER_FIELDS =
  "nameAr nameEn email job academicDegree belongsToQU university college department";

const isDuplicateNationalId = (error) => error?.code === 11000;

const fail = (res, status, message, extra = {}) =>
  res.status(status).json({ success: false, message, ...extra });

const createAuthor = async (req, res) => {
  try {
    const payload = normalizeAffiliation({ ...req.body });
    const author = await Author.create({ ...payload, owner: req.user._id });

    await logActivity(req, { action: "authors_POST", details: author });

    return res.status(201).json({
      success: true,
      message: "تمت إضافة المؤلف بنجاح",
      data: author,
    });
  } catch (error) {
    if (isDuplicateNationalId(error)) {
      return fail(res, 409, DUPLICATE_NATIONAL_ID);
    }
    return fail(res, 500, SERVER_ERROR);
  }
};

const getMyAuthors = async (req, res) => {
  try {
    const { search, belongsToQU, page, limit, owner } = req.query;

    /**
     * ✅ `owner` = جلب مؤلفات صاحب طلب معيّن (للمحكّم/المشرف/الإدارة).
     *    لو المطلوب مش مسموح نشوفه، بنرجع "مؤلفاتي" بس من غير أي رسالة.
     */
    const requestedOwner = owner ? String(owner) : String(req.user._id);
    const isOtherOwner = requestedOwner !== String(req.user._id);
    const canViewOtherOwner = !isOtherOwner || CAN_VIEW_OTHER_OWNERS.has(req.user.role);

    const filter = {
      owner: canViewOtherOwner ? requestedOwner : req.user._id,
    };

    if (belongsToQU !== undefined) {
      filter.belongsToQU = belongsToQU === "true";
    }

    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = new RegExp(escaped, "i");
      filter.$or = [
        { nameAr: rx },
        { nameEn: rx },
        { email: rx },
        { nationalId: rx },
      ];
    }

    let authorQuery = Author.find(filter);
    if (isOtherOwner && canViewOtherOwner) {
      authorQuery = authorQuery.select(OTHER_OWNER_FIELDS);
    }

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
    return fail(res, 500, SERVER_ERROR);
  }
};

const getAuthor = async (req, res) => {
  try {
    const author = await Author.findOne({
      _id: req.params.id,
      owner: req.user._id,
    });

    if (!author) return fail(res, 404, NOT_FOUND);

    return res.status(200).json({ success: true, data: author });
  } catch (error) {
    return fail(res, 500, SERVER_ERROR);
  }
};

const updateAuthor = async (req, res) => {
  try {
    const author = await Author.findOne({
      _id: req.params.id,
      owner: req.user._id,
    });

    if (!author) return fail(res, 404, NOT_FOUND);

    const current = author.toObject();
    for (const key of ["_id", "owner", "createdAt", "updatedAt", "__v"]) {
      delete current[key];
    }

    const merged = normalizeAffiliation({ ...current, ...req.body });
    const result = authorSchema.safeParse(merged);

    if (!result.success) {
      const formatted = formatZodError(result.error);
      return fail(
        res,
        400,
        formatted.errors.length === 1
          ? formatted.errors[0].replace(/^\[[^\]]*\]:\s*/, "")
          : `بيانات غير صالحة (${formatted.errors.length} أخطاء)`,
        formatted,
      );
    }

    author.set(result.data);
    author.set({
      university: result.data.university,
      college: result.data.college,
      department: result.data.department,
      nationalId: result.data.nationalId,
    });

    await author.save();
    await logActivity(req, { action: "authors_*_PUT", details: author });

    return res.status(200).json({
      success: true,
      message: "تم تحديث بيانات المؤلف بنجاح",
      data: author,
    });
  } catch (error) {
    if (isDuplicateNationalId(error)) {
      return fail(res, 409, DUPLICATE_NATIONAL_ID);
    }
    return fail(res, 500, SERVER_ERROR);
  }
};

const deleteAuthor = async (req, res) => {
  try {
    const author = await Author.findOneAndDelete({
      _id: req.params.id,
      owner: req.user._id,
    });

    if (!author) return fail(res, 404, NOT_FOUND);

    await logActivity(req, { action: "authors_*_DELETE", details: author });

    return res.status(200).json({
      success: true,
      message: "تم حذف المؤلف بنجاح",
    });
  } catch (error) {
    return fail(res, 500, SERVER_ERROR);
  }
};

module.exports = {
  createAuthor,
  getMyAuthors,
  getAuthor,
  updateAuthor,
  deleteAuthor,
};