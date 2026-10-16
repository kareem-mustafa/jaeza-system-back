const BASE_URL = (process.env.BASE_URL || "http://www.svu.edu.eg:8095").replace(
  /\/$/,
  "",
);
const TOKEN =
  process.env.TOKEN ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjZhYjAxMTU0YjhhMjNiZWI3MTM5Yjc4NCIsInJvbGUiOiJhZG1pbiIsImVtYWlsIjoiYWRtaW5Ac3Z1LmVkdS5lZyIsImZ1bGxOYW1lIjoi2YXYs9ik2YjZhCDYp9mE2YbYuNin2YUiLCJwaG9uZU51bWJlciI6IjAxMjIyMjIyMjIxIiwic2NpZW50aWZpY0RlZ3JlZSI6Itin2LPYqtin2LAiLCJ1bml2ZXJzaXR5IjoiNmFjMjg2ZGUxOGQ2NjRhNDk1NzkwN2JkIiwiaXNBY3RpdmUiOnRydWUsImlzVmVyaWZpZWQiOnRydWUsImlhdCI6MTc5MjEwNTI1MCwiZXhwIjoxNzkyNzEwMDUwfQ.TdKReAznObxRF48Dq_2d1ad1uwAx7FirYX1pwnShTpc";

// غيّر الـ endpoint ده لو مسار الجوايز عندك مختلف
const AWARDS_PATH = process.env.AWARDS_PATH || "/api/prizes";

const DRY_RUN = process.argv.includes("--dry-run");
const DELAY_MS = 400; // مسافة بين الريكوستات عشان الـ writeLimiter
const MAX_RETRIES = 5;

const AWARDS = [
  { title: "جائزة مساهمة تكليف النشر العلمى" },
  { title: "جائزة الجامعة التشجيعية" },
  { title: "جائزة الجامعة للتفوق" },
  { title: "جائزة الجامعة التقديرية" },

];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const norm = (s) =>
  String(s || "")
    .trim()
    .toLowerCase();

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

const main = async () => {
  if (!TOKEN) {
    console.error("TOKEN env variable is required");
    process.exitCode = 1;
    return;
  }

  // الجوايز الموجودة حالياً عشان منكررش
  const listRes = await request("GET", AWARDS_PATH);
  if (listRes.status !== 200) {
    throw new Error(
      `GET ${AWARDS_PATH} failed (${listRes.status}): ${listRes.body?.message}`,
    );
  }
  const existing = new Set((listRes.body?.data || []).map((a) => norm(a.title)));

  const total = { created: 0, skipped: 0, failed: 0 };

  for (const award of AWARDS) {
    if (existing.has(norm(award.title))) {
      console.log(`= already exists: ${award.title}`);
      total.skipped += 1;
      continue;
    }

    if (DRY_RUN) {
      console.log(`+ ${award.title}`);
      total.created += 1;
      continue;
    }

    const res = await request("POST", AWARDS_PATH, award);
    await sleep(DELAY_MS);

    if (res.status === 201 || res.status === 200) {
      console.log(`+ ${award.title}`);
      total.created += 1;
    } else if (res.status === 409) {
      total.skipped += 1;
    } else {
      console.error(
        `  FAILED ${award.title} (${res.status}): ${res.body?.message}`,
      );
      total.failed += 1;
    }
  }

  console.log(
    `\nDone${DRY_RUN ? " (DRY RUN)" : ""}. Created: ${total.created}, already existed: ${total.skipped}, failed: ${total.failed}.`,
  );
};

main().catch((err) => {
  console.error("Seed awards failed:", err.message);
  process.exitCode = 1;
});