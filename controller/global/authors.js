// كنترولر المؤلفين: كل مستخدم بيدير قايمة مؤلفينه (إضافة وتعديل وحذف وعرض)، والإدارة والمحكّم المعيّن يشوفوا مؤلفات صاحب الطلب.

const mongoose = require("mongoose");
const { logActivity } = require("../../middleware/activityLogger");
const { GLOBAL_ERRORS } = require("../../config/formRules");
const {
  formatZodError,
} = require("../../middleware/validate");
const Author = require("../../models/global/Author");
const Application = require("../../models/scientificPublishing/Application");
const SuperiorityHumanApplication = require("../../models/superiority/human/application");
const SuperiorityGeneralApplication = require("../../models/superiority/general/application");
const AppreciationHumanApplication = require("../../models/appreciation/human/application");
const AppreciationGeneralApplication = require("../../models/appreciation/general/application");
const EncouragingHumanApplication = require("../../models/encouraging/human/application");
const EncouragingGeneralApplication = require("../../models/encouraging/general/application");
const { STATUS } = require("../../utils/applicationStatus");
const {
  authorSchema,
  normalizeAffiliation,
} = require("../../validators/catalogValidators");

/* الأدوار اللي تشوف مؤلفات أي صاحب طلب */
const FULL_ACCESS_ROLES = new Set(["admin", "supervisor"]);

/* الحقول اللي بتظهر لما تشوف مؤلفات حد تاني (من غير الرقم القومي) */
const OTHER_OWNER_FIELDS =
  "nameAr nameEn email job academicDegree belongsToQU university college department";

/* حقول البحث (الرقم القومي بس لصاحب المؤلفين نفسه) */
const SEARCH_FIELDS_OWN = ["nameAr", "nameEn", "email", "nationalId"];
const SEARCH_FIELDS_OTHER = ["nameAr", "nameEn", "email"];

/* حقول مبتتحدّثش من الـ document القديم عند التعديل */
const NON_EDITABLE_FIELDS = ["_id", "owner", "createdAt", "updatedAt", "__v"];

/* الجلب بالمعرّفات يرجع حقول العرض فقط */
const DISPLAY_AUTHOR_FIELDS = "_id nameAr nameEn";
const MAX_LOOKUP_IDS = 200;

/* كل موديلات الطلبات اللي ممكن تشير لمؤلف */
const APPLICATION_MODELS = [
  Application,
  SuperiorityHumanApplication,
  SuperiorityGeneralApplication,
  AppreciationHumanApplication,
  AppreciationGeneralApplication,
  EncouragingHumanApplication,
  EncouragingGeneralApplication,
];

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/* ids ممكن تيجي "a,b,c" أو array من query */
const parseAuthorIds = (raw) => {
  const parts = Array.isArray(raw) ? raw : String(raw ?? "").split(",");
  const ids = [];
  const seen = new Set();
  for (const part of parts) {
    const value = String(part ?? "").trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    ids.push(value);
  }
  return ids;
};

/* يستخرج معرّفات المؤلفين المطلوبة من طلبات يشوفها المستخدم */
const referencedAuthorIdsForViewer = async (user, ids) => {
  const canLookupOthers = FULL_ACCESS_ROLES.has(user.role) || user.role === "judge";
  if (!canLookupOthers) return new Set();

  const filter = {
    $or: [
      { "internationalResearchEvaluation.researchAuthors": { $in: ids } },
      { "councilApprovedResearch.researchAuthors": { $in: ids } },
    ],
    status: { $ne: STATUS.DRAFT },
  };
  if (user.role === "judge") filter.judgmentIds = user._id;

  const applications = await Promise.all(
    APPLICATION_MODELS.map((model) =>
      model
        .find(filter)
        .select(
          "internationalResearchEvaluation.researchAuthors councilApprovedResearch.researchAuthors",
        )
        .lean(),
    ),
  );

  const wanted = new Set(ids);
  const referenced = new Set();

  for (const docs of applications) {
    for (const application of docs) {
      for (const group of [
        application.internationalResearchEvaluation,
        application.councilApprovedResearch,
      ]) {
        for (const entry of group || []) {
          for (const author of entry?.researchAuthors || []) {
            const authorId = String(author?._id || author || "");
            if (wanted.has(authorId)) referenced.add(authorId);
          }
        }
      }
    }
  }

  return referenced;
};

/* مؤلفات بالمعرّفات: صاحبها يشوف مؤلفاته، والإدارة/المحكّم يشوفوا المشار إليها في طلب مسموح */
const findAuthorsByIds = async (user, ids) => {
  const own = await Author.find({ _id: { $in: ids }, owner: user._id })
    .select(DISPLAY_AUTHOR_FIELDS)
    .lean();
  const allowed = new Set(own.map((doc) => String(doc._id)));

  const referenced = await referencedAuthorIdsForViewer(user, ids);
  for (const id of referenced) allowed.add(id);

  if (allowed.size === 0) return [];

  return Author.find({ _id: { $in: [...allowed] } })
    .select(DISPLAY_AUTHOR_FIELDS)
    .lean();
};

/*
 * هل المستخدم يقدر يشوف مؤلفات صاحب الطلب ده؟
 *  - admin / supervisor: أي حد
 *  - المحكّم: بس لو معيّن على طلب مقدَّم (مش مسودة) للشخص ده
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

/* لو عرض مؤلفات حد تاني مش مسموح بيرجع لمؤلفات المستخدم نفسه من غير رسالة */
const resolveOwner = async (user, requestedOwner) => {
  const ownId = String(user._id);
  const requested = requestedOwner ? String(requestedOwner) : ownId;

  if (requested !== ownId && (await canViewOwnerAuthors(user, requested))) {
    return { ownerId: requested, isOtherOwner: true };
  }
  return { ownerId: ownId, isOtherOwner: false };
};

const createAuthor = async (req, res, next) => {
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
      return res.status(409).json({ success: false, code: "AUTHOR_DUPLICATE", ...GLOBAL_ERRORS.AUTHOR_DUPLICATE });
    }
    return next(error);
  }
};

/*
 * تعديل مؤلف (بتاعك بس).
 * بيدمج البيانات الجديدة مع القديمة ويفحص الشكل النهائي بـ authorSchema،
 * عشان قواعد الانتماء لجامعة قنا تتطبق.
 */
const updateAuthor = async (req, res, next) => {
  try {
    const author = await Author.findOne({
      _id: req.params.id,
      owner: req.user._id,
    });
    if (!author) {
      return res.status(404).json({ success: false, code: "RESOURCE_NOT_FOUND", ...GLOBAL_ERRORS.RESOURCE_NOT_FOUND });
    }

    const current = author.toObject();
    for (const key of NON_EDITABLE_FIELDS) delete current[key];

    const merged = normalizeAffiliation({ ...current, ...req.body });
    const result = authorSchema.safeParse(merged);

    if (!result.success) {
      const formatted = formatZodError(result.error);
      return res.status(400).json({
        success: false,
        code: "INVALID_DATA",
        ...GLOBAL_ERRORS.INVALID_DATA,
        ...formatted,
      });
    }

    // الحقول الاختيارية الناقصة بتتحط undefined عشان تتمسح من الـ document
    author.set({
      university: undefined,
      college: undefined,
      department: undefined,
      nationalId: undefined,
      ...result.data,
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
      return res.status(409).json({ success: false, code: "AUTHOR_DUPLICATE", ...GLOBAL_ERRORS.AUTHOR_DUPLICATE });
    }
    return next(error);
  }
};

/* حذف مؤلف (بتاعك بس). ممنوع لو مستخدم في أي طلب */
const deleteAuthor = async (req, res, next) => {
  try {
    const { id } = req.params;

    const [author, inUse] = await Promise.all([
      Author.findOne({ _id: id, owner: req.user._id }),
      Application.exists({
        "internationalResearchEvaluation.researchAuthors": id,
      }),
    ]);
    if (!author) {
      return res.status(404).json({ success: false, code: "RESOURCE_NOT_FOUND", ...GLOBAL_ERRORS.RESOURCE_NOT_FOUND });
    }
    if (inUse) {
      return res.status(409).json({ success: false, code: "AUTHOR_IN_USE", ...GLOBAL_ERRORS.AUTHOR_IN_USE });
    }

    await author.deleteOne();

    logActivity(req, { action: "authors_*_DELETE", details: author });

    return res
      .status(200)
      .json({ success: true, message: "تم حذف المؤلف بنجاح" });
  } catch (error) {
    return next(error);
  }
};

/*
 * قايمة المؤلفين مع بحث وفلتر قنا وصفحات.
 * ?owner= بيعرض مؤلفات صاحب طلب (لو مسموح)، وبيتخفى منها الرقم القومي ومبيتبحثش بيه.
 */
const getMyAuthors = async (req, res, next) => {
  try {
    const { search, belongsToQU, page, limit, owner, ids } = req.query;

    // ?ids=a,b,c — جلب أسماء محفوظة (كل مؤلف تابع للمستخدم أو مشار إليه في طلب مسموح).
    if (ids !== undefined) {
      const authorIds = parseAuthorIds(ids);

      if (authorIds.length > MAX_LOOKUP_IDS) {
        return res.status(400).json({
          success: false,
          code: "INVALID_DATA",
          ...GLOBAL_ERRORS.INVALID_DATA,
          message: "عدد المعرّفات أكبر من الحد المسموح.",
        });
      }

      if (authorIds.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
        return res
          .status(400)
          .json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
      }

      const authors = await findAuthorsByIds(req.user, authorIds);
      return res.status(200).json({ success: true, data: authors });
    }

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
    return next(error);
  }
};

/* مؤلف واحد (بتاعك بس) */
const getAuthor = async (req, res, next) => {
  try {
    const author = await Author.findOne({
      _id: req.params.id,
      owner: req.user._id,
    }).lean();
    if (!author) {
      return res.status(404).json({ success: false, code: "RESOURCE_NOT_FOUND", ...GLOBAL_ERRORS.RESOURCE_NOT_FOUND });
    }

    return res.status(200).json({ success: true, data: author });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  createAuthor,
  getMyAuthors,
  getAuthor,
  updateAuthor,
  deleteAuthor,
};