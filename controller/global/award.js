// كنترولر الجوائز: إضافة وتعديل وحذف وعرض الجوائز وتغيير حالتها، وإشعار المتقدمين والمحكّمين لما جائزة جديدة تتفتح.

const mongoose = require("mongoose");
const { logActivity } = require("../../middleware/activityLogger");
const Award = require("../../models/global/Award");
const Category = require("../../models/global/Category");
const Prize = require("../../models/global/Prize");
const User = require("../../models/global/User");
const { anyApplicationExists } = require("../../utils/applicationModels");
const { sendNotificationToUsers } = require("./notifications");
const {
  AWARD_STATUS,
  AWARD_STATUS_LABELS,
  SCIENTIFIC_PUBLISHING_TITLE,
} = require("../../utils/awardStatus");

/* ================================================================== */
/* الرسائل                                                              */
/* ================================================================== */

const MSG = {
  INVALID_ID: "معرف الجائزة غير صالح",
  INVALID_CATEGORY_ID: "معرف الفئة غير صالح",
  INVALID_TYPE_ID: "معرف النوع غير صالح",
  INVALID_STATUS: "حالة غير صالحة",
  INVALID_DATE_RANGE: "تاريخ البداية لازم يكون قبل تاريخ النهاية",
  INVALID_DATA: "بيانات غير صالحة",
  AWARD_NOT_FOUND: "الجائزة غير موجودة",
  TYPE_NOT_FOUND: "النوع المحدد غير موجود",
  CATEGORY_NOT_FOUND: "الفئة المحددة غير موجودة",
  CATEGORY_NOT_IN_TYPE: "الفئة المحددة لا تنتمي إلى النوع المحدد",
  AWARD_HAS_APPLICATIONS: "لا يمكن حذف جائزة لها طلبات تقديم",
  GRIEVANCE_STATUS_SP_ONLY: "حالة \"قيد تظلم\" متاحة لجوائز النشر العلمي فقط",
  SERVER_ERROR: "حدث خطأ في الخادم",
};

/* ================================================================== */
/* دوال مساعدة                                                          */
/* ================================================================== */

const isValidId = (id) => mongoose.isValidObjectId(id);

/* رد فشل بالشكل الموحّد */
const fail = (res, status, message) =>
  res.status(status).json({ success: false, message });

/*
 * الـ catch المركزي: أخطاء البيانات والـ ID بترجع 400،
 * والباقي 500 برسالة عامة (التفاصيل في الـ console بس).
 */
const serverError = (res, error) => {
  if (error.name === "ValidationError") {
    const first = Object.values(error.errors || {})[0];
    return fail(res, 400, first?.message || MSG.INVALID_DATA);
  }
  if (error.name === "CastError") return fail(res, 400, MSG.INVALID_ID);

  console.error("award:", error.message);
  return fail(res, 500, MSG.SERVER_ERROR);
};

/* هل تاريخ البداية مش قبل تاريخ النهاية؟ */
const hasInvalidDateRange = (startDate, endDate) =>
  new Date(startDate) >= new Date(endDate);

/* populate للنوع والفئة (العنوان بس) */
const populateRefs = (query) =>
  query.populate("category", "title").populate("type", "title");

/* هل نوع الجائزة هو النشر العلمي؟ (حالة "قيد تظلم" مسموحة للنشر العلمي فقط) */
const isScientificPublishingType = async (typeId) => {
  if (!typeId) return false;
  const prizeDoc = await Prize.findById(typeId).select("title");
  return prizeDoc?.title === SCIENTIFIC_PUBLISHING_TITLE;
};

/* ================================================================== */
/* فحص النوع والفئة                                                     */
/* ================================================================== */

/*
 * جائزة النشر العلمي: من غير فئة.
 * أي نوع تاني: الفئة لازم تكون موجودة وتابعة للنوع.
 * بيرجّع { error } أو { isScientificPublishing, category }.
 */
const validateAwardTypeAndCategory = async ({ type, category }) => {
  const prizeDoc = await Prize.findById(type);
  if (!prizeDoc) {
    return { error: { status: 404, message: MSG.TYPE_NOT_FOUND } };
  }

  const isScientificPublishing = prizeDoc.title === SCIENTIFIC_PUBLISHING_TITLE;
  if (isScientificPublishing) {
    return { isScientificPublishing, category: undefined };
  }

  const categoryDoc = await Category.findById(category);
  if (!categoryDoc) {
    return { error: { status: 404, message: MSG.CATEGORY_NOT_FOUND } };
  }

  if (String(categoryDoc.type) !== String(type)) {
    return { error: { status: 400, message: MSG.CATEGORY_NOT_IN_TYPE } };
  }

  return { isScientificPublishing, category };
};

/* ================================================================== */
/* الإشعارات                                                            */
/* ================================================================== */

/*
 * إشعار "جائزة جديدة متاحة" لكل المتقدمين والمحكّمين.
 * بيتبعت بس لما الجائزة تظهر فعلياً (مش مسودة).
 * فشل الإشعارات مبيبوظش العملية الأساسية.
 */
const notifyAwardPublished = async (award) => {
  try {
    const [applicants, judges] = await Promise.all([
      User.find({ role: "applicant" }, "_id"),
      User.find({ role: "judge" }, "_id"),
    ]);

    const base = {
      title: "جائزة جديدة متاحة",
      notificationType: "AWARD_CREATED",
      category: award.category,
      type: award.type,
      awardId: award._id,
    };
    const link = (role) => `${role}/select-award?prizeId=${award.type}`;

    await Promise.allSettled([
      // المتقدمين: يروحوا لصفحة التقديم على الجائزة
      sendNotificationToUsers({
        ...base,
        userIds: applicants.map((user) => user._id),
        message: `تم إضافة جائزة جديدة "${award.title}"، يمكنك التقديم عليها الآن`,
        link: link("applicant"),
      }),
      // المحكّمين: لسه مش معيّنين، فبنعرّفهم بس إن جائزة اتفتحت
      sendNotificationToUsers({
        ...base,
        userIds: judges.map((user) => user._id),
        message: `تم فتح جائزة جديدة "${award.title}" للتقديم`,
        link: link("judge"),
      }),
    ]);
  } catch (error) {
    console.error("award: فشل إرسال إشعارات الجائزة", error.message);
  }
};

/* ================================================================== */
/* إضافة وتعديل وحذف                                                    */
/* ================================================================== */

/* إضافة جائزة (والإشعار بيتبعت بس لو مش مسودة) */
const addAward = async (req, res) => {
  try {
    const { category, type, title, description, startDate, endDate } =
      req.body;
    const status = req.body.status || AWARD_STATUS.DRAFT;

    if (!AWARD_STATUS_LABELS[status]) {
      return fail(res, 400, MSG.INVALID_STATUS);
    }
    if (hasInvalidDateRange(startDate, endDate)) {
      return fail(res, 400, MSG.INVALID_DATE_RANGE);
    }

    const result = await validateAwardTypeAndCategory({ type, category });
    if (result.error) {
      return fail(res, result.error.status, result.error.message);
    }

    // حالة "قيد تظلم" للنشر العلمي بس
    if (status === AWARD_STATUS.GRIEVANCE && !result.isScientificPublishing) {
      return fail(res, 400, MSG.GRIEVANCE_STATUS_SP_ONLY);
    }

    const award = await Award.create({
      category: result.category,
      type,
      title,
      description,
      startDate,
      endDate,
      status,
    });

    logActivity(req, { action: "awards_POST", details: award });

    if (award.status !== AWARD_STATUS.DRAFT) {
      await notifyAwardPublished(award);
    }

    return res.status(201).json({
      success: true,
      message: "تم إضافة الجائزة بنجاح",
      data: award,
    });
  } catch (error) {
    return serverError(res, error);
  }
};

/* تعديل بيانات الجائزة (الحالة بتتغير من updateAwardStatus فقط) */
const updateAward = async (req, res) => {
  try {
    const { id } = req.params;
    const { category, type, title, description, startDate, endDate } =
      req.body;

    if (!isValidId(id)) return fail(res, 400, MSG.INVALID_ID);
    if (hasInvalidDateRange(startDate, endDate)) {
      return fail(res, 400, MSG.INVALID_DATE_RANGE);
    }

    const result = await validateAwardTypeAndCategory({ type, category });
    if (result.error) {
      return fail(res, result.error.status, result.error.message);
    }

    // مينفعش نحوّل جائزة في "قيد تظلم" لنوع مش نشر علمي
    const existing = await Award.findById(id).select("status");
    if (!existing) return fail(res, 404, MSG.AWARD_NOT_FOUND);
    if (
      existing.status === AWARD_STATUS.GRIEVANCE &&
      !result.isScientificPublishing
    ) {
      return fail(res, 400, MSG.GRIEVANCE_STATUS_SP_ONLY);
    }

    // لو النوع جائزة نشر علمي لازم الفئة القديمة تتمسح (undefined لوحدها مبتمسحش حاجة)
    const update = {
      $set: { type, title, description, startDate, endDate },
    };
    if (result.category) {
      update.$set.category = result.category;
    } else {
      update.$unset = { category: 1 };
    }

    const award = await Award.findByIdAndUpdate(id, update, {
      returnDocument: "after",
      runValidators: true,
    });
    if (!award) return fail(res, 404, MSG.AWARD_NOT_FOUND);

    logActivity(req, { action: "awards_*_PUT", details: award });

    return res.status(200).json({
      success: true,
      message: "تم تحديث الجائزة بنجاح",
      data: award,
    });
  } catch (error) {
    return serverError(res, error);
  }
};

/*
 * تغيير حالة الجائزة وتسجيله في statusHistory.
 * لو الجائزة كانت مسودة وبقت أي حالة تانية، ده أول ظهور ليها فبنبعت الإشعار.
 */
const updateAwardStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status: newStatus } = req.body;

    if (!isValidId(id)) return fail(res, 400, MSG.INVALID_ID);
    if (!AWARD_STATUS_LABELS[newStatus]) {
      return fail(res, 400, MSG.INVALID_STATUS);
    }

    const award = await Award.findById(id);
    if (!award) return fail(res, 404, MSG.AWARD_NOT_FOUND);

    const currentStatus = award.status;
    if (currentStatus === newStatus) {
      return fail(
        res,
        400,
        `الجائزة بالفعل في حالة "${AWARD_STATUS_LABELS[currentStatus]}"`,
      );
    }

    // حالة "قيد تظلم" للنشر العلمي بس
    if (
      newStatus === AWARD_STATUS.GRIEVANCE &&
      !(await isScientificPublishingType(award.type))
    ) {
      return fail(res, 400, MSG.GRIEVANCE_STATUS_SP_ONLY);
    }

    award.statusHistory.push({
      from: currentStatus,
      to: newStatus,
      changedAt: new Date(),
      changedBy: req.user?._id,
    });
    award.status = newStatus;
    await award.save();

    logActivity(req, {
      action: "awards_*_status_PATCH",
      event: `تغيير حالة جائزة "${award.title}" من "${AWARD_STATUS_LABELS[currentStatus]}" إلى "${AWARD_STATUS_LABELS[newStatus]}"`,
      details: { awardId: award._id, from: currentStatus, to: newStatus },
    });

    if (
      currentStatus === AWARD_STATUS.DRAFT &&
      newStatus !== AWARD_STATUS.DRAFT
    ) {
      await notifyAwardPublished(award);
    }

    return res.status(200).json({
      success: true,
      message: "تم تحديث حالة الجائزة بنجاح",
      data: award,
    });
  } catch (error) {
    return serverError(res, error);
  }
};

/* حذف جائزة (ممنوع لو عليها طلبات تقديم، عشان الطلبات متبقاش يتيمة) */
const deleteAward = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) return fail(res, 400, MSG.INVALID_ID);

    // الفحص على كل موديلات الطلبات السبعة (مش النشر العلمي بس)
    if (await anyApplicationExists({ awardId: id })) {
      return fail(res, 409, MSG.AWARD_HAS_APPLICATIONS);
    }

    const award = await Award.findByIdAndDelete(id);
    if (!award) return fail(res, 404, MSG.AWARD_NOT_FOUND);

    logActivity(req, { action: "awards_*_DELETE", details: award });

    return res
      .status(200)
      .json({ success: true, message: "تم حذف الجائزة بنجاح" });
  } catch (error) {
    return serverError(res, error);
  }
};

/* ================================================================== */
/* العرض                                                                */
/* ================================================================== */

/* كل الجوائز (الأحدث أولاً) */
const getAward = async (req, res) => {
  try {
    const awards = await populateRefs(Award.find()).sort({ createdAt: -1 });
    return res.status(200).json({ success: true, data: awards });
  } catch (error) {
    return serverError(res, error);
  }
};

/* جائزة واحدة (الرد على شكل { award } زي ما الفرونت متعوّد) */
const getAwardById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) return fail(res, 400, MSG.INVALID_ID);

    const award = await populateRefs(Award.findById(id));
    if (!award) return fail(res, 404, MSG.AWARD_NOT_FOUND);

    return res.status(200).json({ success: true, data: { award } });
  } catch (error) {
    return serverError(res, error);
  }
};

/* الجوائز حسب الفئة */
const getAwardByCategoryId = async (req, res) => {
  try {
    const { categoryId } = req.params;

    if (!isValidId(categoryId)) {
      return fail(res, 400, MSG.INVALID_CATEGORY_ID);
    }

    const awards = await populateRefs(
      Award.find({ category: categoryId }),
    ).sort({ createdAt: -1 });

    return res.status(200).json({ success: true, data: awards });
  } catch (error) {
    return serverError(res, error);
  }
};

/* الجوائز حسب النوع */
const getAwardByTypeId = async (req, res) => {
  try {
    const { typeId } = req.params;

    if (!isValidId(typeId)) return fail(res, 400, MSG.INVALID_TYPE_ID);

    const awards = await populateRefs(Award.find({ type: typeId })).sort({
      createdAt: -1,
    });

    return res.status(200).json({ success: true, data: awards });
  } catch (error) {
    return serverError(res, error);
  }
};

/* ================================================================== */
/* الإحصائيات                                                           */
/* ================================================================== */

/* عدد الجوائز والفئات والأنواع */
const stats = async (req, res) => {
  try {
    const [awardsCount, categoriesCount, prizesCount] = await Promise.all([
      Award.countDocuments(),
      Category.countDocuments(),
      Prize.countDocuments(),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        awards: awardsCount,
        categories: categoriesCount,
        prizes: prizesCount,
        total: awardsCount + categoriesCount + prizesCount,
      },
    });
  } catch (error) {
    return serverError(res, error);
  }
};

module.exports = {
  addAward,
  updateAward,
  updateAwardStatus,
  deleteAward,
  getAward,
  getAwardById,
  getAwardByCategoryId,
  getAwardByTypeId,
  stats,
};