const qs = require("qs");
const path = require("path");
const User = require("../../models/global/User");
const Application = require("../../models/scientificPublishing/Application");
const Attachment = require("../../models/global/Attachment");
const fs = require("fs");
const { logActivity } = require("../../middleware/activityLogger");

const BASE_URL = process.env.BASE_URL || "http://localhost:3000";
const UPLOADS_DIR = path.join(__dirname, "../../uploads");

const ALLOWED_APPLICANT_FIELDS = ["awardId", "internationalResearchEvaluation"];
const APPLICATION_STATUSES = [
  "draft",
  "pending",
  "under_review",
  "evaluated",
  "rejected",
  "accepted",
];
const JOURNAL_STATUSES = ["pending", "approved", "rejected"];

const FIELD_TO_CATEGORY = {
  invoiceFile: "invoiceFile",
  confirmationFile: "confirmationFile",
  declarationFile: "declarationFile",
};

const pickAllowedFields = (body = {}, allowedFields) =>
  allowedFields.reduce((acc, field) => {
    if (body[field] !== undefined) acc[field] = body[field];
    return acc;
  }, {});

const coerceValue = (value) => {
  if (Array.isArray(value)) return value.map(coerceValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, coerceValue(v)]),
    );
  }
  if (typeof value !== "string") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  if (value.trim() !== "" && !isNaN(value) && !/^0[0-9]/.test(value)) {
    return Number(value);
  }
  return value;
};

const parseNestedBody = (body = {}) => {
  const flatPairs = Object.entries(body).map(
    ([key, value]) => `${key}=${encodeURIComponent(value)}`,
  );
  const parsed = qs.parse(flatPairs.join("&"));
  return coerceValue(parsed);
};

const parseJsonField = (value) => {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
};

const parseBooleanField = (value) => {
  if (value === undefined) return undefined;
  if (typeof value === "boolean") return value;
  return value === "true" || value === "1";
};

const buildFileUrl = (filePath) => {
  const relative = path.relative(UPLOADS_DIR, filePath).replace(/\\/g, "/");
  return `${BASE_URL}/uploads/${relative}`;
};

const saveAttachments = async (
  files,
  { applicationId, uploadedBy, category },
) => {
  if (!files || files.length === 0) return [];

  try {
    const docs = files.map((file) => ({
      originalName: file.originalname,
      storedName: file.filename,
      path: file.path.replace(/\\/g, "/"),
      url: buildFileUrl(file.path),
      mimeType: file.mimetype,
      size: file.size,
      category,
      application: applicationId,
      uploadedBy,
    }));

    return await Attachment.insertMany(docs);
  } catch (error) {
    await Promise.all(
      files.map((file) => fs.promises.unlink(file.path).catch(() => {})),
    );
    throw error;
  }
};

const saveAllFileFields = async (req, applicationId, uploadedBy) => {
  const attachments = [];
  for (const [field, category] of Object.entries(FIELD_TO_CATEGORY)) {
    const files = req.files?.[field];
    if (!files || files.length === 0) continue;

    const saved = await saveAttachments(files, {
      applicationId,
      uploadedBy,
      category,
    });
    attachments.push(...saved);
  }

  if (attachments.length > 0) {
    const urls = attachments.map((a) => ({
      url: a.url,
      category: a.category,
      originalName: a.originalName,
    }));
    await Application.findByIdAndUpdate(applicationId, {
      $push: { attachments: { $each: urls } },
    });
  }

  return attachments;
};

const deleteOldAttachment = async (attachmentId) => {
  if (!attachmentId) return;
  const old = await Attachment.findById(attachmentId);
  if (old) {
    await fs.promises.unlink(old.path).catch(() => {});
    await old.deleteOne();
  }
};

const createApplication = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: "المستخدم غير موجود" });

    const payload = pickAllowedFields(req.body, ALLOWED_APPLICANT_FIELDS);

    if (!payload.awardId) {
      return res.status(400).json({ message: "معرف الجائزة (awardId) مطلوب" });
    }

    const count = await Application.countDocuments();
    const referenceCode = `SPA-${String(count + 1).padStart(4, "0")}`;

    const application = await Application.create({
      ...payload,
      applicantId: req.user._id,
      referenceCode,
      status: "draft",
    });

    const attachments = await saveAllFileFields(req, application._id, req.user._id);

    logActivity(req, {
      action: "scientific-publishing_applications_POST",
      details: {
        applicationId: application._id,
        awardId: payload.awardId,
        attachmentIds: attachments.map((a) => a._id),
      },
    });

    res.status(201).json({ ...application.toObject(), attachments });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const updateApplication = async (req, res) => {
  try {
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ message: "الطلب غير موجود" });
    }

    if (application.applicantId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "غير مصرح لك بتعديل هذا الطلب" });
    }
    if (application.status !== "draft") {
      return res
        .status(400)
        .json({ message: "لا يمكن تعديل الطلب بعد تقديمه للمراجعة" });
    }

    const nestedBody = parseNestedBody(req.body);
    const payload = pickAllowedFields(nestedBody, ALLOWED_APPLICANT_FIELDS);
    Object.assign(application, payload);

    const attachments = await saveAllFileFields(req, application._id, req.user._id);

    await application.save();

    logActivity(req, {
      action: "scientific-publishing_applications_*_PUT",
      details: {
        applicationId: application._id,
        updatedFields: Object.keys(payload),
        attachmentIds: attachments.map((a) => a._id),
      },
    });

    res.status(200).json({ ...application.toObject(), attachments });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const deleteApplication = async (req, res) => {
  try {
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ message: "الطلب غير موجود" });
    }

    if (application.applicantId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "غير مصرح لك بحذف هذا الطلب" });
    }

    const attachments = await Attachment.find({ application: application._id });
    await Promise.all(
      attachments.map((att) => fs.promises.unlink(att.path).catch(() => {})),
    );
    await Attachment.deleteMany({ application: application._id });

    await application.deleteOne();

    logActivity(req, {
      action: "scientific-publishing_applications_*_DELETE",
      details: {
        applicationId: application._id,
        deletedAttachments: attachments.length,
      },
    });

    res.status(200).json(application);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const getApplication = async (req, res) => {
  try {
    const application = await Application.findById(req.params.id)
      .populate("applicantId", "name email")
      .populate("judgmentIds", "name email")
      .populate("judgmentsBy", "name email");

    if (!application) {
      return res.status(404).json({ message: "الطلب غير موجود" });
    }

    const attachments = await Attachment.find({
      application: application._id,
    }).select("originalName url mimeType size category createdAt");

    res.status(200).json({ ...application.toObject(), attachments });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const assignJudgers = async (req, res) => {
  try {
    const { judgeIds } = req.body;

    if (!Array.isArray(judgeIds) || judgeIds.length === 0) {
      return res
        .status(400)
        .json({ message: "يجب اختيار محكم واحد على الأقل (judgeIds)" });
    }

    const judges = await User.find({ _id: { $in: judgeIds } });
    if (judges.length !== judgeIds.length) {
      return res
        .status(404)
        .json({ message: "أحد المحكمين المحددين غير موجود" });
    }

    const application = await Application.findByIdAndUpdate(
      req.params.id,
      {
        $addToSet: { judgmentIds: { $each: judgeIds } },
        status: "under_review",
      },
      { returnDocument: "after" },
    ).populate("judgmentIds", "name email");

    if (!application) {
      return res.status(404).json({ message: "الطلب غير موجود" });
    }

    const attachments = await saveAllFileFields(req, application._id, req.user._id);

    logActivity(req, {
      action: "scientific-publishing_applications_*_judges_PATCH",
      details: { applicationId: application._id, judgeIds, attachmentIds: attachments.map((a) => a._id) },
    });

    res.status(200).json({ ...application.toObject(), attachments });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const updateJournalEntryStatus = async (req, res) => {
  try {
    const { id, journalId } = req.params;
    const { status } = req.body;

    if (!JOURNAL_STATUSES.includes(status)) {
      return res.status(400).json({
        message: `حالة غير صالحة، القيم المسموحة: ${JOURNAL_STATUSES.join(", ")}`,
      });
    }

    const application = await Application.findOneAndUpdate(
      { _id: id, "internationalResearchEvaluation.journals._id": journalId },
      {
        $set: { "internationalResearchEvaluation.journals.$.status": status },
      },
      { returnDocument: "after" },
    );

    if (!application) {
      return res
        .status(404)
        .json({ message: "الطلب أو البحث المحدد غير موجود" });
    }

    const attachments = await saveAllFileFields(req, application._id, req.user._id);

    logActivity(req, {
      action: "scientific-publishing_applications_*_journals_*_PATCH",
      details: { applicationId: id, journalId, status, attachmentIds: attachments.map((a) => a._id) },
    });

    res.status(200).json({ ...application.toObject(), attachments });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const updateApplicationStatus = async (req, res) => {
  try {
    const { status } = req.body;

    if (!APPLICATION_STATUSES.includes(status)) {
      return res.status(400).json({
        message: `حالة غير صالحة، القيم المسموحة: ${APPLICATION_STATUSES.join(", ")}`,
      });
    }

    const application = await Application.findByIdAndUpdate(
      req.params.id,
      { status },
      { returnDocument: "after" },
    );

    if (!application) {
      return res.status(404).json({ message: "الطلب غير موجود" });
    }

    const attachments = await saveAllFileFields(req, application._id, req.user._id);

    logActivity(req, {
      action: "scientific-publishing_applications_*_status_PATCH",
      details: { applicationId: application._id, status, attachmentIds: attachments.map((a) => a._id) },
    });

    res.status(200).json({ ...application.toObject(), attachments });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const updateFinancialInfo = async (req, res) => {
  try {
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ message: "الطلب غير موجود" });
    }

    if (application.applicantId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "غير مصرح لك بتعديل هذا الطلب" });
    }

    const current =
      application.internationalResearchEvaluation.financialDetails?.toObject?.() ||
      {};

    const isPaidByApplicant = parseBooleanField(req.body.isPaidByApplicant);

    const payment = parseJsonField(req.body.payment) || {
      valueNumber:
        req.body.valueNumber !== undefined
          ? Number(req.body.valueNumber)
          : undefined,
      valueWords: req.body.valueWords,
      currency: req.body.currency,
      date: req.body.date,
      name: req.body.name,
      receiptNumber: req.body.receiptNumber,
      method: req.body.method,
    };
    Object.keys(payment).forEach(
      (key) => payment[key] === undefined && delete payment[key],
    );

    const uploadedFiles = { ...current.uploadedFiles };
    const replacedFields = [];

    for (const [field, category] of Object.entries(FIELD_TO_CATEGORY)) {
      const file = req.files?.[field]?.[0];
      if (!file) continue;

      const oldAttachmentId = current.uploadedFiles?.[field];
      if (oldAttachmentId) {
        await deleteOldAttachment(oldAttachmentId);
      }

      const [attachment] = await saveAttachments([file], {
        applicationId: application._id,
        uploadedBy: req.user._id,
        category,
      });

      uploadedFiles[field] = attachment._id;
      replacedFields.push(field);
    }

    application.internationalResearchEvaluation.financialDetails = {
      ...current,
      ...(isPaidByApplicant !== undefined && { isPaidByApplicant }),
      ...(Object.keys(payment).length > 0 && {
        payment: { ...current.payment, ...payment },
      }),
      uploadedFiles,
    };

    await application.save();

    logActivity(req, {
      action: "scientific-publishing_applications_*_financial_PATCH",
      details: { applicationId: application._id, updatedFiles: replacedFields },
    });

    res.status(200).json(application);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

module.exports = {
  createApplication,
  updateApplication,
  deleteApplication,
  getApplication,
  assignJudgers,
  updateJournalEntryStatus,
  updateApplicationStatus,
  updateFinancialInfo,
};
