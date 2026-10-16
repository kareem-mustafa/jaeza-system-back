const BASE_URL = (process.env.BASE_URL || "http://www.svu.edu.eg:8095").replace(
  /\/$/,
  "",
);
const TOKEN =
  process.env.TOKEN ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjZhYjAxMTU0YjhhMjNiZWI3MTM5Yjc4NCIsInJvbGUiOiJhZG1pbiIsImVtYWlsIjoiYWRtaW5Ac3Z1LmVkdS5lZyIsImZ1bGxOYW1lIjoi2YXYs9ik2YjZhCDYp9mE2YbYuNin2YUiLCJwaG9uZU51bWJlciI6IjAxMjIyMjIyMjIxIiwic2NpZW50aWZpY0RlZ3JlZSI6Itin2LPYqtin2LAiLCJ1bml2ZXJzaXR5IjoiNmFjMjg2ZGUxOGQ2NjRhNDk1NzkwN2JkIiwiaXNBY3RpdmUiOnRydWUsImlzVmVyaWZpZWQiOnRydWUsImlhdCI6MTc5MjEwNTI1MCwiZXhwIjoxNzkyNzEwMDUwfQ.TdKReAznObxRF48Dq_2d1ad1uwAx7FirYX1pwnShTpc";

// غيّر الـ endpoints دي لو مسارات الـ backend عندك مختلفة
const AWARDS_PATH = process.env.AWARDS_PATH || "/api/prizes";
const SECTORS_PATH = process.env.SECTORS_PATH || "/api/categories";

const DRY_RUN = process.argv.includes("--dry-run");
const DELAY_MS = 400; // مسافة بين الريكوستات عشان الـ writeLimiter
const MAX_RETRIES = 5;

const AWARD_TITLES = [
  "جائزة الجامعة التشجيعية",
  "جائزة الجامعة للتفوق",
  "جائزة الجامعة التقديرية",
];

const SECTOR_TITLES = [
  "العلوم الإنسانية والتربوية والتجارية",
  "العلوم والبحث العلمى التطبيقى",
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const norm = (s) =>
  String(s || "")
    .trim()
    .toLowerCase();
const isDryRunId = (id) => String(id).startsWith("__dryrun_");

/**
 * ريكوست واحد مع retry لو الـ rate limiter رد بـ 429.
 * @returns {Promise<{ status: number, body: any }>}
 */
const request = async (method, path, payload) => {
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt += 1) {
    const res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${TOKEN}`,
      },
      body: payload ? JSON.stringify(payload) : undefined,
    });

    if (res.status === 429) {
      const wait =
        Number(res.headers.get("retry-after")) * 1000 || 5000 * attempt;
      console.warn(`  rate limited, waiting ${Math.round(wait / 1000)}s...`);
      await sleep(wait);
      continue;
    }

    const body = await res.json().catch(() => ({}));
    return { status: res.status, body };
  }
  throw new Error(`Too many 429 responses for ${method} ${path}`);
};

const fetchList = async (path) => {
  const res = await request("GET", path);
  if (res.status !== 200) {
    throw new Error(`GET ${path} failed (${res.status}): ${res.body?.message}`);
  }
  return res.body?.data || [];
};

const main = async () => {
  if (!TOKEN) {
    console.error("TOKEN env variable is required");
    process.exitCode = 1;
    return;
  }

  // title -> _id للجوايز الموجودة
  const awardCache = new Map(
    (await fetchList(AWARDS_PATH)).map((a) => [norm(a.title), a._id]),
  );

  // "awardId|sectorTitle" للقطاعات الموجودة (type ممكن يرجع id أو object)
  const sectorKeys = new Set(
    (await fetchList(SECTORS_PATH)).map(
      (s) => `${s.type?._id ?? s.type}|${norm(s.title)}`,
    ),
  );

  const total = { awards: 0, sectors: 0, skipped: 0, failed: 0 };

  for (const awardTitle of AWARD_TITLES) {
    let awardId = awardCache.get(norm(awardTitle));

    if (!awardId) {
      if (DRY_RUN) {
        awardId = `__dryrun_${awardCache.size}`;
        awardCache.set(norm(awardTitle), awardId);
        console.log(`+ award: ${awardTitle}`);
        total.awards += 1;
      } else {
        const res = await request("POST", AWARDS_PATH, { title: awardTitle });
        await sleep(DELAY_MS);
        if (res.status !== 201 && res.status !== 200) {
          console.error(
            `  FAILED award ${awardTitle} (${res.status}): ${res.body?.message}`,
          );
          total.failed += 1;
          continue;
        }
        awardId = res.body.data._id;
        awardCache.set(norm(awardTitle), awardId);
        console.log(`+ award: ${awardTitle}`);
        total.awards += 1;
      }
    }

    console.log(awardTitle);

    for (const sectorTitle of SECTOR_TITLES) {
      if (sectorKeys.has(`${awardId}|${norm(sectorTitle)}`)) {
        total.skipped += 1;
        continue;
      }

      if (DRY_RUN || isDryRunId(awardId)) {
        console.log(`    + sector: ${sectorTitle}`);
        total.sectors += 1;
        continue;
      }

      const res = await request("POST", SECTORS_PATH, {
        type: awardId,
        title: sectorTitle,
      });
      await sleep(DELAY_MS);

      if (res.status === 201 || res.status === 200) {
        console.log(`    + sector: ${sectorTitle}`);
        total.sectors += 1;
      } else if (res.status === 409) {
        total.skipped += 1;
      } else {
        console.error(
          `    FAILED ${sectorTitle} (${res.status}): ${res.body?.message}`,
        );
        total.failed += 1;
      }
    }
  }

  console.log(
    `\nDone${DRY_RUN ? " (DRY RUN)" : ""}. Awards: ${total.awards}, sectors: ${total.sectors}, already existed: ${total.skipped}, failed: ${total.failed}.`,
  );
};

main().catch((err) => {
  console.error("Seed sectors failed:", err.message);
  process.exitCode = 1;
});