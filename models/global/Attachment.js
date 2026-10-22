const mongoose = require("mongoose");

/* فئات مرفقات الأبحاث (النشر العلمي / القطاع العام) */
const RESEARCH_FILE_CATEGORIES = [
  "invoiceFile",
  "confirmationFile",
  "declarationFile",
  "journalFile",
  "certificateFile",
  "other",
];

/* فئات ملفات عناصر الأنشطة المدمجة */
const ITEM_FILE_CATEGORIES = ["pdf", "image"];

const ALLOWED_CATEGORIES = [
  ...RESEARCH_FILE_CATEGORIES,
  ...ITEM_FILE_CATEGORIES,
];

const attachmentSchema = new mongoose.Schema(
  {
    _id: { type: mongoose.Schema.Types.ObjectId, auto: true },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    applicationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ScientificPublishingApplication",
      index: true,
    },
    journalEntryId: {
      type: mongoose.Schema.Types.ObjectId,
      index: true,
    },
    itemId: { type: mongoose.Schema.Types.ObjectId },
    url: { type: String, required: true },
    /* الاسم اللي الملف اتخزن بيه على السيرفر */
    fileName: { type: String, required: true },
    /* الاسم الأصلي اللي المستخدم رفعه (قبل إعادة التسمية) */
    originalName: { type: String },
    /* اسم عربي واضح للبند/المرفق للعرض */
    label: { type: String },
    mimeType: { type: String, required: true },
    category: {
      type: String,
      enum: ALLOWED_CATEGORIES,
      default: "other",
    },
    /* مرفقات الأبحاث (النشر العلمي والقطاع العام) */
    /* مرفقات عناصر الأنشطة المدمجة: اسم الحقل + _id العنصر الفرعي */
    itemType: { type: String },
  },
  { timestamps: true }
);

/* مرفقات الأبحاث: مفتاح البحث (غير فريد لأنه مسموح بأكتر من ملف للعنصر) */
attachmentSchema.index({ applicationId: 1, journalEntryId: 1, category: 1 });

/* مرفقات عناصر الأنشطة المدمجة */
attachmentSchema.index({ applicationId: 1, itemType: 1, itemId: 1 });

module.exports = mongoose.model("Attachment", attachmentSchema);
module.exports.ALLOWED_CATEGORIES = ALLOWED_CATEGORIES;
module.exports.RESEARCH_FILE_CATEGORIES = RESEARCH_FILE_CATEGORIES;
module.exports.ITEM_FILE_CATEGORIES = ITEM_FILE_CATEGORIES;