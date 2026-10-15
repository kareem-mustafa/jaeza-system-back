const fs = require("fs");

const fixes = {
  "controller/global/academicStructure.js": [
    ["../../models/global/university", "../../models/global/University"],
    ["../../models/global/college", "../../models/global/College"],
    ["../../models/global/department", "../../models/global/Department"],
    ["../../models/global/user", "../../models/global/User"],
  ],

  "controller/global/auth.js": [
    ["../../models/global/user", "../../models/global/User"],
    ["../../models/global/otp", "../../models/global/Otp"],
  ],

  "controller/global/authors.js": [
    ["../../models/global/author", "../../models/global/Author"],
    ["../../models/scientificPublishing/application", "../../models/scientificPublishing/Application"],
  ],

  "controller/global/award.js": [
    ["../../models/global/award", "../../models/global/Award"],
    ["../../models/global/category", "../../models/global/Category"],
    ["../../models/global/prize", "../../models/global/Prize"],
    ["../../models/global/user", "../../models/global/User"],
  ],

  "controller/global/category.js": [
    ["../../models/global/category", "../../models/global/Category"],
    ["../../models/global/prize", "../../models/global/Prize"],
    ["../../models/global/award", "../../models/global/Award"],
  ],

  "controller/global/notifications.js": [
    ["../../models/global/notification", "../../models/global/Notification"],
    ["../../models/global/fcmRegistration", "../../models/global/FcmRegistration"],
  ],

  "controller/global/prize.js": [
    ["../../models/global/prize", "../../models/global/Prize"],
    ["../../models/global/award", "../../models/global/Award"],
  ],

  "controller/global/reports.js": [
    ["../../models/global/report", "../../models/global/Report"],
    ["../../models/global/award", "../../models/global/Award"],
  ],

  "controller/global/test-notification.js": [
    ["../../models/global/category", "../../models/global/Category"],
    ["../../models/global/prize", "../../models/global/Prize"],
    ["../../models/global/fcmRegistration", "../../models/global/FcmRegistration"],
  ],

  "controller/global/view.js": [
    ["../../models/global/attachment", "../../models/global/Attachment"],
    ["../../models/global/report", "../../models/global/Report"],
  ],

  "controller/scientificPublishing/application.js": [
    ["../../models/scientificPublishing/application", "../../models/scientificPublishing/Application"],
    ["../../models/global/attachment", "../../models/global/Attachment"],
    ["../../models/global/award", "../../models/global/Award"],
    ["../../models/global/counter", "../../models/global/Counter"],
    ["../../models/global/user", "../../models/global/User"],
    ["../../models/global/author", "../../models/global/Author"],
  ],

  "controller/scientificPublishing/GenerateApplicationReportPdf.js": [
    ["../../models/scientificPublishing/application", "../../models/scientificPublishing/Application"],
    ["../../models/global/report", "../../models/global/Report"],
  ],

  "controller/superiority/general/application.js": [
    ["../../../models/global/attachment", "../../../models/global/Attachment"],
    ["../../../models/global/award", "../../../models/global/Award"],
    ["../../../models/global/user", "../../../models/global/User"],
    ["../../../models/global/author", "../../../models/global/Author"],
    ["../../../models/global/counter", "../../../models/global/Counter"],
  ],

  "middleware/activityLogger.js": [
    ["../models/global/activityLog", "../models/global/ActivityLog"],
  ],

  "middleware/loadApplicationForUpdate.js": [
    ["../models/scientificPublishing/application", "../models/scientificPublishing/Application"],
  ],

  "models/global/Award.js": [
    ["./prize", "./Prize"],
  ],

  "models/scientificPublishing/scientificPublishingJournalEntry.js": [
    ["../global/attachment", "../global/Attachment"],
  ],

  "routes/scientificPublishing/application.js": [
    [
      "../../controller/scientificPublishing/generateApplicationReportPdf",
      "../../controller/scientificPublishing/GenerateApplicationReportPdf",
    ],
  ],

  "utils/applicationModels.js": [
    ["../models/scientificPublishing/application", "../models/scientificPublishing/Application"],
  ],

  "utils/files.js": [
    ["../models/global/attachment", "../models/global/Attachment"],
  ],

  "utils/multer.js": [
    ["../models/global/award", "../models/global/Award"],
  ],

  "utils/nodemailer.js": [
    ["../models/global/otp", "../models/global/Otp"],
  ],

  "utils/cron-jobs/awardStatusScheduler.js": [
    ["../../models/global/award", "../../models/global/Award"],
  ],
};

function replaceBytes(buffer, oldText, newText) {
  const oldBuffer = Buffer.from(oldText, "utf8");
  const newBuffer = Buffer.from(newText, "utf8");

  const parts = [];
  let start = 0;
  let changed = false;

  while (true) {
    const index = buffer.indexOf(oldBuffer, start);

    if (index === -1) {
      break;
    }

    parts.push(buffer.subarray(start, index));
    parts.push(newBuffer);

    start = index + oldBuffer.length;
    changed = true;
  }

  if (!changed) {
    return { buffer, changed: false };
  }

  parts.push(buffer.subarray(start));

  return {
    buffer: Buffer.concat(parts),
    changed: true,
  };
}

let totalChanged = 0;

for (const [file, replacements] of Object.entries(fixes)) {
  if (!fs.existsSync(file)) {
    console.error(`❌ File not found: ${file}`);
    continue;
  }

  let buffer = fs.readFileSync(file);
  let fileChanged = false;

  for (const [oldText, newText] of replacements) {
    const result = replaceBytes(buffer, oldText, newText);

    if (result.changed) {
      buffer = result.buffer;
      fileChanged = true;
      console.log(`  ${oldText} -> ${newText}`);
    }
  }

  if (fileChanged) {
    fs.writeFileSync(file, buffer);
    totalChanged++;
    console.log(`✅ Updated: ${file}\n`);
  }
}

console.log(`Finished. Files changed: ${totalChanged}`);