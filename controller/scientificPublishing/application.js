const mongoose = require("mongoose");
const Application = require("../../models/scientificPublishing/Application");
const Attachment = require("../../models/global/Attachment");
const Award = require("../../models/global/Award");
const Counter = require("../../models/global/Counter");
const User = require("../../models/global/User");
const { sendNotificationToUser } = require("../global/notifications");
const {
  getRequestFiles,
  groupFilesByEntryIndex,
  fileToUrl,
  safeUnlinkByUrl,
  deleteMulterFiles,
} = require("../../utils/files");

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

const getRequesterId = (req) => String(req.user._id || req.user.id);

// عكس Map (أو أي كائن) للمرفقات لكائن عادي قابل للتسلسل في JSON
// (كانت مكررة قبل كده باسمين: getAttachmentsObj و toAttachmentsObj)
const getAttachmentsObj = (attachments) => {
  if (!attachments) return {};
  if (attachments instanceof Map) return Object.fromEntries(attachments);
  if (typeof attachments === "object") return { ...attachments };
  return {};
};

// التحقق من البيانات المطلوبة عند التحويل إلى pending (المسودة لا تحتاج أي بيانات إجبارية)
const validatePendingApplicationData = (entries) => {
  const errors = [];

  (entries || []).forEach((entry, idx) => {
    const missing = [];

    if (!entry.journalTitle || !String(entry.journalTitle).trim())
      missing.push("عنوان المجلة");
    if (!entry.researchTitle || !String(entry.researchTitle).trim())
      missing.push("عنوان البحث");

    if (entry.financialDetails?.isPaidByApplicant === true) {
      const p = entry.financialDetails.payment;
      if (!p || p.valueNumber === undefined || p.valueNumber === null)
        missing.push("قيمة الدفع");
      if (!p || !p.currency) missing.push("العملة");
      if (!p || !p.method) missing.push("طريقة الدفع");
      if (!p || !p.date) missing.push("التاريخ");
    }

    if (entry.financialDetails?.isPaidByApplicant === false) {
      const attachments = getAttachmentsObj(entry.attachments);
      if (!attachments.declarationFile)
        missing.push("ملف الإقرار (declarationFile)");
    }

    if (missing.length > 0) {
      errors.push(`البحث رقم ${idx + 1}: ${missing.join("، ")} مطلوبة`);
    }
  });

  return errors;
};

const getNextReferenceCode = async () => {
  const counter = await Counter.findByIdAndUpdate(
    "scientificPublishingApplication",
    { $inc: { seq: 1 } },
    { returnDocument: "after", upsert: true },
  );
  return `SPA-${String(counter.seq).padStart(4, "0")}`;
};

// حقول ملف المتقدم اللي بنرجّعها في كل الاستجابات عشان واجهة التعديل ترجع البيانات كاملة
const APPLICANT_PROFILE_FIELDS =
  "fullName email NID phoneNumber college department";

const populateApplicantProfile = async (application) => {
  await application.populate("applicantId", APPLICANT_PROFILE_FIELDS);
  return application;
};

// تجميع كل المرفقات الخاصة بالطلب (من كولكشن Attachment) بشكل تفهمه الواجهة
const buildAttachmentsList = async (application) => {
  const entries = application.internationalResearchEvaluation || [];
  const entryIndexById = new Map();
  entries.forEach((e, idx) => entryIndexById.set(String(e._id), idx));

  const docs = await Attachment.find({ applicationId: application._id });
  return docs.map((att) => ({
    _id: att._id,
    category: att.category,
    url: att.url,
    originalName: att.fileName,
    mimeType: att.mimeType,
    entryIndex: entryIndexById.get(String(att.journalEntryId)) ?? 0,
  }));
};

// استجابة موحدة للطلب تحتوي على Applicant المزوّد + قائمة المرفقات + عكس الـ Maps
const toApiApplication = async (application) => {
  const data = application.toObject();

  // عكس كل Map جوه entry.attachments لكائن عادي عشان يترسل بشكل سليم في JSON
  for (const entry of data.internationalResearchEvaluation || []) {
    entry.attachments = getAttachmentsObj(entry.attachments);
  }

  data.attachments = await buildAttachmentsList(application);
  return data;
};

/* ------------------------------------------------------------------ */
/* Route handlers                                                       */
/* ------------------------------------------------------------------ */

const createApplication = async (req, res, next) => {
  const uploadedFiles = getRequestFiles(req);
  try {
    const { awardId, status, internationalResearchEvaluation } = req.body;
    const applicantId = getRequesterId(req);

    if (!mongoose.Types.ObjectId.isValid(awardId)) {
      await deleteMulterFiles(uploadedFiles);
      return res
        .status(400)
        .json({ success: false, message: "صيغة الـ ID غير صحيحة" });
    }

    const award = await Award.findById(awardId);
    if (!award) {
      await deleteMulterFiles(uploadedFiles);
      return res
        .status(404)
        .json({ success: false, message: "الجائزة غير موجودة" });
    }
    if (award.status !== "open") {
      await deleteMulterFiles(uploadedFiles);
      return res.status(400).json({
        success: false,
        message:
          "لا يمكن التقديم على هذه الجائزة إلا عندما تكون الحالة متاح للتقديم",
      });
    }

    const filesByEntry = groupFilesByEntryIndex(uploadedFiles);

    const entries = internationalResearchEvaluation.map((entry, idx) => {
      const attachments = {};
      const entryFiles = filesByEntry.get(idx);
      if (entryFiles) {
        for (const [category, file] of entryFiles) {
          attachments[category] = fileToUrl(file);
        }
      }
      return { ...entry, attachments };
    });

    if (status === "pending") {
      const errors = validatePendingApplicationData(entries);
      if (errors.length > 0) {
        await deleteMulterFiles(uploadedFiles);
        return res.status(400).json({
          success: false,
          message: "بيانات الطلب ناقصة للتحويل إلى معلق",
          errors,
        });
      }
    }

    const referenceCode =
      status === "pending" ? await getNextReferenceCode() : undefined;
    const application = new Application({
      awardId,
      applicantId,
      status,
      referenceCode,
      internationalResearchEvaluation: entries,
    });
    await application.save();

    const attachmentDocs = [];
    application.internationalResearchEvaluation.forEach((savedEntry, idx) => {
      const entryFiles = filesByEntry.get(idx);
      if (!entryFiles) return;
      for (const [category, file] of entryFiles) {
        attachmentDocs.push({
          url: fileToUrl(file),
          fileName: file.originalname,
          mimeType: file.mimetype,
          category,
          uploadedBy: applicantId,
          applicationId: application._id,
          journalEntryId: savedEntry._id,
        });
      }
    });
    if (attachmentDocs.length) {
      try {
        await Attachment.insertMany(attachmentDocs);
      } catch (attErr) {
        try {
          await Application.deleteOne({ _id: application._id });
        } catch (_) {}
        throw attErr;
      }
    }

    try {
      const applicant = await User.findById(applicantId).select(
        "fullName username",
      );
      const applicantName =
        applicant?.fullName || applicant?.username || "مستخدم";

      const admins = await User.find({ role: "admin", isActive: true }).select(
        "_id",
      );

      await Promise.allSettled(
        admins.map((admin) =>
          sendNotificationToUser({
            userId: admin._id,
            title: "طلب تقديم جديد",
            message: `قام ${applicantName} بتقديم طلب جديد على جائزة "${award.title}"`,
            notificationType: "NEW_APPLICATION",
            category: award.category,
            type: award.type,
            awardId: application.awardId,
            // ✅ بيودّي الأدمن على طلب التقديم نفسه في وضع العرض، مش الليستة العامة
            link: `admin/applications/${application._id}?mode=view`,
          }),
        ),
      );
    } catch (notifErr) {
      console.error("createApplication: فشل إرسال الإشعارات", notifErr.message);
    }

    let responseData;
    try {
      await populateApplicantProfile(application);
      responseData = await toApiApplication(application);
    } catch (formatErr) {
      console.error(
        "createApplication: فشل تجهيز الاستجابة",
        formatErr.message,
      );
      responseData = application.toObject();
    }
    return res.status(201).json({ success: true, data: responseData });
  } catch (err) {
    await deleteMulterFiles(uploadedFiles);
    if (err.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "لقد قمت بالتقديم على هذه الجائزة من قبل",
      });
    }
    if (err.name === "ValidationError") {
      return res.status(400).json({ success: false, message: err.message });
    }
    return next(err);
  }
};

const updateApplication = async (req, res, next) => {
  const uploadedFiles = getRequestFiles(req);
  const application = req._existingApplication;

  try {
    const { status, internationalResearchEvaluation } = req.body;

    if (status === "draft" && application.status === "pending") {
      await deleteMulterFiles(uploadedFiles);
      return res.status(400).json({
        success: false,
        message: "لا يمكن إرجاع الطلب لحالة مسودة بعد أن أصبح معلقًا",
      });
    }

    const requesterId = getRequesterId(req);
    const filesByEntry = groupFilesByEntryIndex(uploadedFiles);
    const filesToDeleteFromDisk = [];
    let preparedEntries = null;

    // snapshot للحالة قبل التعديل — بيستخدم للتراجع لو فشل أي خطوة بعد الحفظ
    const appSnapshot = application.toObject();
    const attachmentSnapshot = await Attachment.find({
      applicationId: application._id,
    }).lean();

    const restoreSnapshot = async () => {
      try {
        application.internationalResearchEvaluation =
          appSnapshot.internationalResearchEvaluation;
        application.markModified("internationalResearchEvaluation");
        application.status = appSnapshot.status;
        application.referenceCode = appSnapshot.referenceCode;
        application.statusReason = appSnapshot.statusReason;
        await application.save();
      } catch (e) {
        console.error("updateApplication: فشل استرجاع الطلب", e.message);
      }
      try {
        await Attachment.deleteMany({ applicationId: application._id });
        if (attachmentSnapshot.length) {
          await Attachment.insertMany(attachmentSnapshot);
        }
      } catch (e) {
        console.error("updateApplication: فشل استرجاع المرفقات", e.message);
      }
    };

    let removedEntries = [];

    //  الحالة الأصلية للطلب قبل أي تعديل — محتاجينها بعدين عشان نعرف
    // هل ده أول تقديم للطلب ولا بحث إضافي على طلب اتبعت قبل كده
    const applicationWasAlreadySubmitted = application.status === "pending";

    if (Array.isArray(internationalResearchEvaluation)) {
      const oldEntries = application.internationalResearchEvaluation;
      const oldById = new Map(oldEntries.map((e) => [String(e._id), e]));
      const claimedOldIds = new Set();

      const explicitOldIdByIndex = internationalResearchEvaluation.map(
        (entry) => {
          if (entry._id && oldById.has(String(entry._id))) {
            claimedOldIds.add(String(entry._id));
            return String(entry._id);
          }
          return null;
        },
      );

      preparedEntries = internationalResearchEvaluation.map((entry, idx) => {
        const { _id, attachments: attachmentInstructions, ...rest } = entry;

        let oldEntry = null;
        if (explicitOldIdByIndex[idx]) {
          oldEntry = oldById.get(explicitOldIdByIndex[idx]);
        } else if (!_id) {
          const positional = oldEntries[idx];
          if (positional && !claimedOldIds.has(String(positional._id))) {
            oldEntry = positional;
            claimedOldIds.add(String(positional._id));
          }
        }

        const oldAttachments = oldEntry
          ? getAttachmentsObj(oldEntry.attachments)
          : {};
        const finalAttachments = { ...oldAttachments };

        if (attachmentInstructions) {
          for (const [cat, val] of Object.entries(attachmentInstructions)) {
            if (val === "remove") delete finalAttachments[cat];
          }
        }

        const entryFiles = filesByEntry.get(idx);
        if (entryFiles) {
          for (const [cat, file] of entryFiles) {
            finalAttachments[cat] = fileToUrl(file);
          }
        }

        const baseDoc = oldEntry ? oldEntry.toObject() : {};
        const mergedDoc = { ...baseDoc, ...rest };
        delete mergedDoc.attachments;
        delete mergedDoc.status;

        return {
          _id: oldEntry ? oldEntry._id : undefined,
          status: oldEntry ? oldEntry.status : "pending",
          doc: mergedDoc,
          finalAttachments,
          oldAttachments,
          entryFiles,
          //  مفيش oldEntry مطابق => ده بحث جديد اتضاف دلوقتي، مش بحث موجود اتعدّل
          isNew: !oldEntry,
        };
      });

      removedEntries = oldEntries.filter(
        (e) => !claimedOldIds.has(String(e._id)),
      );
      for (const entry of removedEntries) {
        filesToDeleteFromDisk.push(
          ...Object.values(getAttachmentsObj(entry.attachments)),
        );
      }

      for (const { oldAttachments, finalAttachments } of preparedEntries) {
        for (const [category, oldUrl] of Object.entries(oldAttachments)) {
          if (finalAttachments[category] !== oldUrl)
            filesToDeleteFromDisk.push(oldUrl);
        }
      }

      application.internationalResearchEvaluation = preparedEntries.map(
        (e) => ({
          ...e.doc,
          ...(e._id ? { _id: e._id } : {}),
          status: e.status,
          attachments: e.finalAttachments,
        }),
      );
    }

    if (status) {
      const wasDraft = application.status === "draft";
      application.status = status;
      if (status === "pending" && wasDraft && !application.referenceCode) {
        application.referenceCode = await getNextReferenceCode();
      }
    }

    if (application.status === "pending") {
      const errors = validatePendingApplicationData(
        application.internationalResearchEvaluation,
      );
      if (errors.length > 0) {
        await deleteMulterFiles(uploadedFiles);
        return res.status(400).json({
          success: false,
          message: "بيانات الطلب ناقصة للتحويل إلى معلق",
          errors,
        });
      }
    }

    await application.save();

    try {
      if (preparedEntries) {
        for (let idx = 0; idx < preparedEntries.length; idx++) {
          const savedEntry = application.internationalResearchEvaluation[idx];
          const { entryFiles } = preparedEntries[idx];

          if (entryFiles) {
            for (const [category, file] of entryFiles) {
              await Attachment.findOneAndUpdate(
                {
                  applicationId: application._id,
                  journalEntryId: savedEntry._id,
                  category,
                },
                {
                  url: fileToUrl(file),
                  fileName: file.originalname,
                  mimeType: file.mimetype,
                  uploadedBy: requesterId,
                  applicationId: application._id,
                  journalEntryId: savedEntry._id,
                  category,
                },
                { upsert: true, returnDocument: "after" },
              );
            }
          }

          const remainingCategories = Object.keys(
            getAttachmentsObj(savedEntry.attachments),
          );
          await Attachment.deleteMany({
            applicationId: application._id,
            journalEntryId: savedEntry._id,
            category: { $nin: remainingCategories },
          });
        }

        for (const entry of removedEntries) {
          await Attachment.deleteMany({
            applicationId: application._id,
            journalEntryId: entry._id,
          });
        }
      }
    } catch (attachErr) {
      await restoreSnapshot();
      throw attachErr;
    }

    for (const url of filesToDeleteFromDisk) {
      await safeUnlinkByUrl(url);
    }

    //  لو الطلب كان أصلاً معلّق (اتبعت قبل كده) وضيف المتقدم بحث جديد
    // ضمنه، نبعت إشعار للأدمن بنفس منطق createApplication
    try {
      const addedNewEntries = preparedEntries
        ? preparedEntries.filter((e) => e.isNew).length
        : 0;

      if (applicationWasAlreadySubmitted && addedNewEntries > 0) {
        const [applicant, award, admins] = await Promise.all([
          User.findById(application.applicantId).select("fullName username"),
          Award.findById(application.awardId).select("title category type"),
          User.find({ role: "admin", isActive: true }).select("_id"),
        ]);

        const applicantName =
          applicant?.fullName || applicant?.username || "مستخدم";

        const entriesLabel =
          addedNewEntries === 1
            ? "بحث جديد"
            : `${addedNewEntries} أبحاث جديدة`;

        await Promise.allSettled(
          admins.map((admin) =>
            sendNotificationToUser({
              userId: admin._id,
              title: "بحث جديد على طلب سابق",
              message: `قام ${applicantName} بإضافة ${entriesLabel} على طلبه المُقدَّم على جائزة "${award?.title || ""}"`,
              notificationType: "APPLICATION_ENTRY_ADDED",
              category: award?.category,
              type: award?.type,
              awardId: application.awardId,
              link: `admin/applications/${application._id}?mode=view`,
            }),
          ),
        );
      }
    } catch (notifErr) {
      console.error("updateApplication: فشل إرسال الإشعارات", notifErr.message);
    }

    let responseData;
    try {
      await populateApplicantProfile(application);
      responseData = await toApiApplication(application);
    } catch (formatErr) {
      console.error("updateApplication: فشل تجهيز الاستجابة", formatErr.message);
      responseData = application.toObject();
    }
    return res.json({ success: true, data: responseData });
  } catch (err) {
    await deleteMulterFiles(uploadedFiles);
    if (err.name === "ValidationError") {
      return res.status(400).json({ success: false, message: err.message });
    }
    return next(err);
  }
};

const deleteJournalEntry = async (req, res, next) => {
  try {
    if (
      !mongoose.Types.ObjectId.isValid(req.params.id) ||
      !mongoose.Types.ObjectId.isValid(req.params.journalId)
    ) {
      return res
        .status(400)
        .json({ success: false, message: "صيغة الـ ID غير صحيحة" });
    }

    const application = await Application.findById(req.params.id);
    if (!application) {
      return res
        .status(404)
        .json({ success: false, message: "الطلب غير موجود" });
    }

    const requesterId = getRequesterId(req);
    const isOwner = String(application.applicantId) === requesterId;
    const isPrivileged = ["admin", "supervisor"].includes(req.user.role);
    if (!isOwner && !isPrivileged) {
      return res
        .status(403)
        .json({ success: false, message: "غير مسموح لك بحذف هذا البحث" });
    }

    const entry = application.internationalResearchEvaluation.id(
      req.params.journalId,
    );
    if (!entry) {
      return res
        .status(404)
        .json({ success: false, message: "البحث غير موجود" });
    }

    const entryAttachmentsUrls = Object.values(
      getAttachmentsObj(entry.attachments),
    );

    entry.deleteOne();
    application.markModified("internationalResearchEvaluation");
    await application.save();

    try {
      await Attachment.deleteMany({
        applicationId: application._id,
        journalEntryId: entry._id,
      });
      for (const url of entryAttachmentsUrls) {
        await safeUnlinkByUrl(url);
      }
    } catch (cleanupErr) {
      console.error(
        "deleteJournalEntry: فشل تنظيف المرفقات",
        cleanupErr.message,
      );
    }

    return res.json({
      success: true,
      message: "تم حذف البحث بنجاح",
      data: await toApiApplication(application),
    });
  } catch (err) {
    return next(err);
  }
};

const deleteApplication = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res
        .status(400)
        .json({ success: false, message: "صيغة الـ ID غير صحيحة" });
    }

    const application = await Application.findById(req.params.id);
    if (!application) {
      return res
        .status(404)
        .json({ success: false, message: "الطلب غير موجود" });
    }

    const requesterId = getRequesterId(req);
    const isOwner = String(application.applicantId) === requesterId;
    const isPrivileged = ["admin", "supervisor"].includes(req.user.role);
    if (!isOwner && !isPrivileged) {
      return res
        .status(403)
        .json({ success: false, message: "غير مسموح لك بحذف هذا الطلب" });
    }

    const attachments = await Attachment.find({
      applicationId: application._id,
    });

    const urlsToDelete = new Set();
    for (const att of attachments) {
      if (att.url) urlsToDelete.add(att.url);
    }
    for (const entry of application.internationalResearchEvaluation) {
      for (const url of Object.values(getAttachmentsObj(entry.attachments))) {
        if (url) urlsToDelete.add(url);
      }
    }

    await application.deleteOne();

    try {
      await Attachment.deleteMany({ applicationId: application._id });
      for (const url of urlsToDelete) {
        await safeUnlinkByUrl(url);
      }
    } catch (cleanupErr) {
      console.error(
        "deleteApplication: فشل تنظيف المرفقات",
        cleanupErr.message,
      );
    }

    return res.json({
      success: true,
      message: "تم حذف الطلب وكل الملفات المرتبطة به",
    });
  } catch (err) {
    return next(err);
  }
};

const getApplication = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res
        .status(400)
        .json({ success: false, message: "صيغة الـ ID غير صحيحة" });
    }

    const application = await Application.findById(req.params.id)
      .populate("awardId")
      .populate("applicantId", APPLICANT_PROFILE_FIELDS)
      .populate("judgmentIds", "name email");

    if (!application) {
      return res
        .status(404)
        .json({ success: false, message: "الطلب غير موجود" });
    }

    const requesterId = getRequesterId(req);
    const role = req.user.role;
    const ownerId = String(
      application.applicantId?._id || application.applicantId,
    );
    const isOwner = ownerId === requesterId;

    if (application.status === "draft" && !isOwner) {
      return res
        .status(403)
        .json({ success: false, message: "غير مسموح لك بعرض هذا الطلب" });
    }

    if (role === "applicant" && !isOwner) {
      return res
        .status(403)
        .json({ success: false, message: "غير مسموح لك بعرض هذا الطلب" });
    }

    if (role === "judge") {
      const assigned = (application.judgmentIds || []).some(
        (j) => String(j?._id || j) === requesterId,
      );
      if (!assigned) {
        return res
          .status(403)
          .json({ success: false, message: "غير مسموح لك بعرض هذا الطلب" });
      }
    }

    return res.json({
      success: true,
      data: await toApiApplication(application),
    });
  } catch (err) {
    return next(err);
  }
};

const getAllApplications = async (req, res, next) => {
  try {
    const applications = await Application.find({ status: { $ne: "draft" } })
      .populate("awardId")
      .populate("applicantId", APPLICANT_PROFILE_FIELDS)
      .populate("judgmentIds", "name email")
      .sort({ createdAt: -1 });
    const data = await Promise.all(applications.map(toApiApplication));
    return res.json({ success: true, data });
  } catch (err) {
    return next(err);
  }
};

const getJudgeApplications = async (req, res, next) => {
  try {
    const requesterId = getRequesterId(req);
    const applications = await Application.find({
      judgmentIds: requesterId,
      status: { $ne: "draft" },
    })
      .populate("awardId")
      .populate("applicantId", APPLICANT_PROFILE_FIELDS)
      .sort({ createdAt: -1 });
    const data = await Promise.all(applications.map(toApiApplication));
    return res.json({ success: true, data });
  } catch (err) {
    return next(err);
  }
};

const getApplicationByUserId = async (req, res, next) => {
  try {
    const requesterId = getRequesterId(req);
    const targetUserId = req.params.userId || requesterId;
    if (!mongoose.Types.ObjectId.isValid(targetUserId)) {
      return res
        .status(400)
        .json({ success: false, message: "صيغة الـ ID غير صحيحة" });
    }
    const isOwner = targetUserId === requesterId;

    const filter = { applicantId: targetUserId };
    if (!isOwner) filter.status = { $ne: "draft" };

    const applications = await Application.find(filter)
      .populate("awardId")
      .populate("applicantId", APPLICANT_PROFILE_FIELDS)
      .sort({ createdAt: -1 });
    const data = await Promise.all(applications.map(toApiApplication));
    return res.json({ success: true, data });
  } catch (err) {
    return next(err);
  }
};

const assignJudgers = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res
        .status(400)
        .json({ success: false, message: "صيغة الـ ID غير صحيحة" });
    }

    const application = await Application.findById(req.params.id);
    if (!application) {
      return res
        .status(404)
        .json({ success: false, message: "الطلب غير موجود" });
    }

    await application.populate([
      { path: "applicantId", select: "_id" },
      { path: "awardId", select: "title category type" },
    ]);

    const applicantId = String(
      application.applicantId?._id || application.applicantId,
    );

    const judgeIds = req.body.judgeIds;

    if (!Array.isArray(judgeIds) || judgeIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: "لازم تحدد قائمة المحكّمين",
      });
    }

    if (judgeIds.some((j) => String(j) === applicantId)) {
      return res.status(400).json({
        success: false,
        message: "لا يمكن تعيين المتقدم محكمًا على بحثه الخاص",
      });
    }

    application.judgmentIds = judgeIds;
    await application.save();

    await Promise.all(
      judgeIds.map((judgeId) =>
        sendNotificationToUser({
          userId: judgeId,
          title: "تم تعيينك محكمًا على بحث جديد",
          message: `تم تعيينك محكمًا لتقييم بحث مقدَّم على جائزة "${application.awardId?.title || ""}"`,
          notificationType: "JUDGERS_ASSIGNED",
          category: application.awardId?.category,
          type: application.awardId?.type,
          awardId: application.awardId?._id,
          link: `judge/assigned-applications`,
        }),
      ),
    );

    return res.json({
      success: true,
      data: await toApiApplication(application),
    });
  } catch (err) {
    if (err.name === "ValidationError") {
      return res.status(400).json({ success: false, message: err.message });
    }
    return next(err);
  }
};
const updateJournalEntryStatus = async (req, res, next) => {
  try {
    if (
      !mongoose.Types.ObjectId.isValid(req.params.id) ||
      !mongoose.Types.ObjectId.isValid(req.params.journalId)
    ) {
      return res
        .status(400)
        .json({ success: false, message: "صيغة الـ ID غير صحيحة" });
    }

    const application = await Application.findById(req.params.id);
    if (!application) {
      return res
        .status(404)
        .json({ success: false, message: "الطلب غير موجود" });
    }

    if (req.user.role === "judge") {
      const requesterId = getRequesterId(req);
      const assigned = (application.judgmentIds || []).some(
        (j) => String(j) === requesterId,
      );
      if (!assigned) {
        return res.status(403).json({
          success: false,
          message: "غير مسموح لك، لست من المحكمين المعينين على هذا الطلب",
        });
      }
    }

    const entry = application.internationalResearchEvaluation.id(
      req.params.journalId,
    );
    if (!entry) {
      return res
        .status(404)
        .json({ success: false, message: "البحث غير موجود" });
    }

    entry.status = req.body.status;
    if (req.body.status === "rejected") {
      entry.rejectionReason = req.body.reason || null;
    }

    await application.save();

    // إشعار صاحب الطلب بتغيير حالة البحث (لا يوقف الاستجابة لو فشل)
    try {
      const award = await Award.findById(application.awardId).select(
        "title category type",
      );

      const entryStatusLabels = {
        pending: "معلّق",
        approved: "مقبول",
        rejected: "مرفوض",
        // كمّل باقي القيم الحقيقية الموجودة عندك في entry.status enum
      };
      const statusLabel =
        entryStatusLabels[entry.status] || entry.status;

      const entryTitle =
        entry.title || entry.journalTitle || "أحد الأبحاث";

      await sendNotificationToUser({
        userId: application.applicantId,
        title: "تحديث حالة بحث",
        message: `تم تغيير حالة "${entryTitle}" ضمن طلبك على جائزة "${award?.title || ""}" إلى "${statusLabel}"`,
        notificationType: "JOURNAL_ENTRY_STATUS_CHANGED",
        category: award?.category,
        type: award?.type,
        awardId: application.awardId,
        link: `/applicant/scientific-publishing/${application._id}/edit`,
      });
    } catch (notifErr) {
      console.error(
        "updateJournalEntryStatus: فشل إرسال الإشعار",
        notifErr.message,
      );
    }

    return res.json({
      success: true,
      data: await toApiApplication(application),
    });
  } catch (err) {
    if (err.name === "ValidationError") {
      return res.status(400).json({ success: false, message: err.message });
    }
    return next(err);
  }
};

const updateApplicationStatus = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res
        .status(400)
        .json({ success: false, message: "صيغة الـ ID غير صحيحة" });
    }

    const application = await Application.findById(req.params.id);
    if (!application) {
      return res
        .status(404)
        .json({ success: false, message: "الطلب غير موجود" });
    }

    if (req.user.role === "judge") {
      const requesterId = getRequesterId(req);
      const assigned = (application.judgmentIds || []).some(
        (j) => String(j) === requesterId,
      );
      if (!assigned) {
        return res.status(403).json({
          success: false,
          message: "غير مسموح لك، لست من المحكمين المعينين على هذا الطلب",
        });
      }
    }

    const newStatus = req.body.status;
    const oldStatus = application.status;

    if (newStatus === "pending" && application.status === "under_review") {
      application.statusReason = req.body.reason || null;
    }

    if (newStatus === "pending" && !application.referenceCode) {
      application.referenceCode = await getNextReferenceCode();
    }

    application.status = newStatus;

    // نحفظ الطلب الأول، ونبعت الإشعار بعد التأكد من نجاح الحفظ
    await application.save();

    // إشعار صاحب الطلب بتغيير الحالة (لا يوقف الاستجابة لو فشل)
    try {
      const award = await Award.findById(application.awardId).select(
        "title category type",
      );

      const statusLabels = {
        pending: "معلّق",
        under_review: "قيد المراجعة",
        approved: "مقبول",
        rejected: "مرفوض",
        // كمّل باقي الحالات الموجودة عندك فعليًا
      };
      const statusLabel = statusLabels[newStatus] || newStatus;

      await sendNotificationToUser({
        userId: application.applicantId,
        title: "تحديث حالة طلبك",
        message: `تم تغيير حالة طلبك على جائزة "${award?.title || ""}" إلى "${statusLabel}"`,
        notificationType: "APPLICATION_STATUS_CHANGED",
        category: award?.category,
        type: award?.type,
        awardId: application.awardId,
        link: `applicant/my-applications`,
      });
    } catch (notifErr) {
      console.error(
        "updateApplicationStatus: فشل إرسال الإشعار",
        notifErr.message,
      );
    }

    return res.json({
      success: true,
      data: await toApiApplication(application),
    });
  } catch (err) {
    if (err.name === "ValidationError") {
      return res.status(400).json({ success: false, message: err.message });
    }
    return next(err);
  }
};

module.exports = {
  createApplication,
  updateApplication,
  deleteJournalEntry,
  deleteApplication,
  getApplication,
  getAllApplications,
  getJudgeApplications,
  getApplicationByUserId,
  assignJudgers,
  updateJournalEntryStatus,
  updateApplicationStatus,
};