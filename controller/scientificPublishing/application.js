const Application = require("../../models/scientificPublishing/Application");
const Attachment = require("../../models/global/Attachment");
const Award = require("../../models/global/Award");
const Counter = require("../../models/global/Counter");
const {
  getRequestFiles,
  groupFilesByEntryIndex,
  fileToUrl,
  safeUnlinkByUrl,
  deleteMulterFiles,
} = require("../../utils/scientificPublishingFiles");

const getRequesterId = (req) => String(req.user._id || req.user.id);

const getNextReferenceCode = async () => {
  const counter = await Counter.findByIdAndUpdate(
    "scientificPublishingApplication",
    { $inc: { seq: 1 } },
    { returnDocument: "after", upsert: true },
  );
  return `SPA-${String(counter.seq).padStart(4, "0")}`;
};

const toAttachmentsObj = (att) => {
  if (!att) return {};
  if (att instanceof Map) return Object.fromEntries(att);
  if (typeof att === "object") return { ...att };
  return {};
};

const createApplication = async (req, res, next) => {
  const uploadedFiles = getRequestFiles(req);
  try {
    const { awardId, status, internationalResearchEvaluation } = req.body;
    const applicantId = getRequesterId(req);

    const award = await Award.findById(awardId);
    if (!award) {
      await deleteMulterFiles(uploadedFiles);
      return res.status(404).json({ success: false, message: "الجائزة غير موجودة" });
    }
    if (award.status !== "open") {
      await deleteMulterFiles(uploadedFiles);
      return res.status(400).json({ success: false, message: "لا يمكن التقديم على هذه الجائزة إلا عندما تكون الحالة متاح للتقديم" });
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

    const application = new Application({
      awardId,
      applicantId,
      status,
      internationalResearchEvaluation: entries,
    });
    await application.save();

    if (status === "pending") {
      application.referenceCode = await getNextReferenceCode();
      await application.save();
    }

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
    if (attachmentDocs.length) await Attachment.insertMany(attachmentDocs);

    return res.status(201).json({ success: true, data: application });
  } catch (err) {
    await deleteMulterFiles(uploadedFiles);
    if (err.code === 11000) {
      return res.status(409).json({ success: false, message: "لقد قمت بالتقديم على هذه الجائزة من قبل" });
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

    if (Array.isArray(internationalResearchEvaluation)) {
      const oldEntries = application.internationalResearchEvaluation;
      const oldById = new Map(oldEntries.map((e) => [String(e._id), e]));
      const claimedOldIds = new Set();

      const explicitOldIdByIndex = internationalResearchEvaluation.map((entry) => {
        if (entry._id && oldById.has(String(entry._id))) {
          claimedOldIds.add(String(entry._id));
          return String(entry._id);
        }
        return null;
      });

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

        const oldAttachments = oldEntry ? toAttachmentsObj(oldEntry.attachments) : {};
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
        };
      });

      const removedEntries = oldEntries.filter((e) => !claimedOldIds.has(String(e._id)));
      for (const entry of removedEntries) {
        await Attachment.deleteMany({ applicationId: application._id, journalEntryId: entry._id });
        filesToDeleteFromDisk.push(...Object.values(toAttachmentsObj(entry.attachments)));
      }

      for (const { oldAttachments, finalAttachments } of preparedEntries) {
        for (const [category, oldUrl] of Object.entries(oldAttachments)) {
          if (finalAttachments[category] !== oldUrl) filesToDeleteFromDisk.push(oldUrl);
        }
      }

      application.internationalResearchEvaluation = preparedEntries.map((e) => ({
        ...e.doc,
        ...(e._id ? { _id: e._id } : {}),
        status: e.status,
        attachments: e.finalAttachments,
      }));
    }

    if (status) {
      const wasDraft = application.status === "draft";
      application.status = status;
      if (status === "pending" && wasDraft && !application.referenceCode) {
        application.referenceCode = await getNextReferenceCode();
      }
    }

    await application.save();

    if (preparedEntries) {
      for (let idx = 0; idx < preparedEntries.length; idx++) {
        const savedEntry = application.internationalResearchEvaluation[idx];
        const { entryFiles } = preparedEntries[idx];

        if (entryFiles) {
          for (const [category, file] of entryFiles) {
            await Attachment.findOneAndUpdate(
              { applicationId: application._id, journalEntryId: savedEntry._id, category },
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

        const remainingCategories = Object.keys(toAttachmentsObj(savedEntry.attachments));
        await Attachment.deleteMany({
          applicationId: application._id,
          journalEntryId: savedEntry._id,
          category: { $nin: remainingCategories },
        });
      }
    }

    for (const url of filesToDeleteFromDisk) {
      await safeUnlinkByUrl(url);
    }

    return res.json({ success: true, data: application });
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
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ success: false, message: "الطلب غير موجود" });
    }

    const requesterId = getRequesterId(req);
    const isOwner = String(application.applicantId) === requesterId;
    const isPrivileged = ["admin", "supervisor"].includes(req.user.role);
    if (!isOwner && !isPrivileged) {
      return res.status(403).json({ success: false, message: "غير مسموح لك بحذف هذا البحث" });
    }

    const entry = application.internationalResearchEvaluation.id(req.params.journalId);
    if (!entry) {
      return res.status(404).json({ success: false, message: "البحث غير موجود" });
    }

    await Attachment.deleteMany({ applicationId: application._id, journalEntryId: entry._id });
    for (const url of Object.values(toAttachmentsObj(entry.attachments))) {
      await safeUnlinkByUrl(url);
    }

    entry.deleteOne();
    application.markModified("internationalResearchEvaluation");
    await application.save();

    return res.json({ success: true, message: "تم حذف البحث بنجاح", data: application });
  } catch (err) {
    return next(err);
  }
};

const deleteApplication = async (req, res, next) => {
  try {
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ success: false, message: "الطلب غير موجود" });
    }

    const requesterId = getRequesterId(req);
    const isOwner = String(application.applicantId) === requesterId;
    const isPrivileged = ["admin", "supervisor"].includes(req.user.role);
    if (!isOwner && !isPrivileged) {
      return res.status(403).json({ success: false, message: "غير مسموح لك بحذف هذا الطلب" });
    }

    const attachments = await Attachment.find({ applicationId: application._id });
    for (const att of attachments) await safeUnlinkByUrl(att.url);
    await Attachment.deleteMany({ applicationId: application._id });

    for (const entry of application.internationalResearchEvaluation) {
      for (const url of Object.values(toAttachmentsObj(entry.attachments))) {
        await safeUnlinkByUrl(url);
      }
    }

    await application.deleteOne();
    return res.json({ success: true, message: "تم حذف الطلب وكل الملفات المرتبطة به" });
  } catch (err) {
    return next(err);
  }
};

const getApplication = async (req, res, next) => {
  try {
    const application = await Application.findById(req.params.id)
      .populate("awardId")
      .populate("applicantId", "name email")
      .populate("judgmentIds", "name email");

    if (!application) {
      return res.status(404).json({ success: false, message: "الطلب غير موجود" });
    }

    const requesterId = getRequesterId(req);
    const role = req.user.role;
    const ownerId = String(application.applicantId?._id || application.applicantId);
    const isOwner = ownerId === requesterId;

    if (application.status === "draft" && !isOwner) {
      return res.status(403).json({ success: false, message: "غير مسموح لك بعرض هذا الطلب" });
    }

    if (role === "applicant" && !isOwner) {
      return res.status(403).json({ success: false, message: "غير مسموح لك بعرض هذا الطلب" });
    }

    if (role === "judge") {
      const assigned = (application.judgmentIds || []).some(
        (j) => String(j?._id || j) === requesterId,
      );
      if (!assigned) {
        return res.status(403).json({ success: false, message: "غير مسموح لك بعرض هذا الطلب" });
      }
    }

    return res.json({ success: true, data: application });
  } catch (err) {
    return next(err);
  }
};

const getAllApplications = async (req, res, next) => {
  try {
    const applications = await Application.find({ status: { $ne: "draft" } })
      .populate("awardId")
      .populate("applicantId", "name email")
      .populate("judgmentIds", "name email")
      .sort({ createdAt: -1 });
    return res.json({ success: true, data: applications });
  } catch (err) {
    return next(err);
  }
};

const getJudgeApplications = async (req, res, next) => {
  try {
    const requesterId = getRequesterId(req);
    const applications = await Application.find({ judgmentIds: requesterId, status: { $ne: "draft" } })
      .populate("awardId")
      .populate("applicantId", "name email")
      .sort({ createdAt: -1 });
    return res.json({ success: true, data: applications });
  } catch (err) {
    return next(err);
  }
};

const getApplicationByUserId = async (req, res, next) => {
  try {
    const requesterId = getRequesterId(req);
    const targetUserId = req.params.userId || requesterId;
    const isOwner = targetUserId === requesterId;

    const filter = { applicantId: targetUserId };
    if (!isOwner) filter.status = { $ne: "draft" };

    const applications = await Application.find(filter)
      .populate("awardId")
      .populate("judgmentIds", "name email")
      .sort({ createdAt: -1 });
    return res.json({ success: true, data: applications });
  } catch (err) {
    return next(err);
  }
};

const assignJudgers = async (req, res, next) => {
  try {
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ success: false, message: "الطلب غير موجود" });
    }
    application.judgmentIds = req.body.judgeIds;
    await application.save();
    return res.json({ success: true, data: application });
  } catch (err) {
    if (err.name === "ValidationError") {
      return res.status(400).json({ success: false, message: err.message });
    }
    return next(err);
  }
};

const updateJournalEntryStatus = async (req, res, next) => {
  try {
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ success: false, message: "الطلب غير موجود" });
    }

    if (req.user.role === "judge") {
      const requesterId = getRequesterId(req);
      const assigned = (application.judgmentIds || []).some((j) => String(j) === requesterId);
      if (!assigned) {
        return res.status(403).json({ success: false, message: "غير مسموح لك، لست من المحكمين المعينين على هذا الطلب" });
      }
    }

    const entry = application.internationalResearchEvaluation.id(req.params.journalId);
    if (!entry) {
      return res.status(404).json({ success: false, message: "البحث غير موجود" });
    }

    entry.status = req.body.status;
    if (req.body.status === "rejected") {
      entry.rejectionReason = req.body.reason || null;
    }
    await application.save();
    return res.json({ success: true, data: application });
  } catch (err) {
    if (err.name === "ValidationError") {
      return res.status(400).json({ success: false, message: err.message });
    }
    return next(err);
  }
};

const updateApplicationStatus = async (req, res, next) => {
  try {
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ success: false, message: "الطلب غير موجود" });
    }

    if (req.user.role === "judge") {
      const requesterId = getRequesterId(req);
      const assigned = (application.judgmentIds || []).some((j) => String(j) === requesterId);
      if (!assigned) {
        return res.status(403).json({ success: false, message: "غير مسموح لك، لست من المحكمين المعينين على هذا الطلب" });
      }
    }

    const newStatus = req.body.status;

    if (newStatus === "pending" && application.status === "under_review") {
      application.statusReason = req.body.reason || null;
    }

    if (newStatus === "pending" && !application.referenceCode) {
      application.referenceCode = await getNextReferenceCode();
    }

    application.status = newStatus;
    await application.save();
    return res.json({ success: true, data: application });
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
