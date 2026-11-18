// One-off data migration for legacy "community activity" titles.
//
// The shared community-activity enum was renamed in commit b346f28:
//   "مشاركة في أعمال إنشائية"  →  "مشاركة في أعمال إنسانية"
// Documents created before that rename still carry the old value, so any
// application.save() that runs afterwards fails Mongoose enum validation
// (e.g. PATCH /:id/judges/me/start → 400 INVALID_DATA).
//
// This script is idempotent and dry-run by default:
//   node scripts/migrateLegacyCommunityActivityTitles.js          (report only)
//   node scripts/migrateLegacyCommunityActivityTitles.js --apply  (write)
//
// Scope: superiority human applications (the module this bug was reported on).
// No other collection currently contains the legacy value.
const dns = require("dns");
dns.setServers(["8.8.8.8", "8.8.4.4"]);
require("dotenv").config();

const mongoose = require("mongoose");
const Application = require("../models/superiority/human/application");
const { COMMUNITY_ACTIVITY_TITLES } = require("../utils/communityActivities");

const LEGACY_TITLE = "مشاركة في أعمال إنشائية";
const CANONICAL_TITLE = "مشاركة في أعمال إنسانية";
const APPLY = process.argv.includes("--apply");

const FILTER = { "scientificActivity.communityActivities.title": LEGACY_TITLE };

async function migrate() {
  if (!COMMUNITY_ACTIVITY_TITLES.includes(CANONICAL_TITLE)) {
    throw new Error(`"${CANONICAL_TITLE}" is not in COMMUNITY_ACTIVITY_TITLES anymore`);
  }

  await mongoose.connect(process.env.MONGO_URL);
  const collection = Application.collection;

  const affected = await collection.countDocuments(FILTER);
  console.log(`Collection: ${collection.collectionName}`);
  console.log(`Documents with legacy title "${LEGACY_TITLE}": ${affected}`);

  if (affected === 0) {
    console.log("Nothing to migrate.");
    return;
  }

  if (!APPLY) {
    console.log("Dry run only. Re-run with --apply to write the migration.");
    return;
  }

  const result = await collection.updateMany(
    FILTER,
    {
      $set: {
        "scientificActivity.communityActivities.$[entry].title.$[title]":
          CANONICAL_TITLE,
      },
    },
    {
      arrayFilters: [{ "entry.title": LEGACY_TITLE }, { title: LEGACY_TITLE }],
    },
  );

  console.log(`Matched: ${result.matchedCount}, modified: ${result.modifiedCount}`);

  const remaining = await collection.countDocuments(FILTER);
  console.log(`Documents still holding the legacy title: ${remaining}`);
  if (remaining > 0) throw new Error("Migration incomplete");
}

migrate()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error("Migration failed:", err.message);
    try {
      await mongoose.disconnect();
    } catch {}
    process.exit(1);
  });
