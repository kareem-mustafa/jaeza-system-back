const fs = require("fs");

const fixes = {
  "controller/global/award.js": [["../../models/global/prize", "../../models/global/Prize"]],
  "controller/global/category.js": [["../../models/global/prize", "../../models/global/Prize"]],
  "controller/global/prize.js": [["../../models/global/prize", "../../models/global/Prize"]],
  "controller/global/notifications.js": [["../../models/global/fcmRegistration", "../../models/global/FcmRegistration"]],
  "controller/global/view.js": [["../../models/global/attachment", "../../models/global/Attachment"]],
  "controller/scientificPublishing/application.js": [["../../models/global/attachment", "../../models/global/Attachment"]],
  "controller/superiority/general/application.js": [["../../../models/global/attachment", "../../../models/global/Attachment"]],
  "models/global/Award.js": [["./prize", "./Prize"]],
  "models/scientificPublishing/scientificPublishingJournalEntry.js": [["../global/attachment", "../global/Attachment"]],
  "utils/files.js": [["../models/global/attachment", "../models/global/Attachment"]],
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