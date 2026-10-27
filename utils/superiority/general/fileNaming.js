// تسمية ملفات القطاع العام (جائزة التفوق - العلوم).
// كل منطق التسمية العربية وإعادة التسمية موجود في الملف المشترك:
// utils/applicationFileNaming.js (الذي يستخدمه النشر العلمي أيضًا).

const {
  labelForField,
  renameUploadedFile,
  renameApplicationFiles,
  buildReadableBaseName,
  sanitizeFileBaseName,
} = require("../../applicationFileNaming");

/**
 * إعادة تسمية كل الملفات المرفوعة لطلب واحد بالاسم العربي المقروء.
 * لو الطلب لسه ماخدش رقم مرجعي → الاسم من غير رقم الطلب.
 */
const renameSuperiorityGeneralFiles = async (files = [], options = {}) => {
  for (const file of files) {
    await renameUploadedFile(file, {
      label: labelForField(file?.fieldname),
      applicationCode: options.applicationCode,
    });
  }
};

module.exports = {
  renameSuperiorityGeneralFiles,
  renameApplicationFiles,
  buildReadableBaseName,
  sanitizeFileBaseName,
};
