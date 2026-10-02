
const DATA = require("./seedData");

const BASE_URL = (process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const TOKEN = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjZhYjAxMTU0YjhhMjNiZWI3MTM5Yjc4NCIsInJvbGUiOiJhZG1pbiIsImVtYWlsIjoiYWRtaW5Ac3Z1LmVkdS5lZyIsImZ1bGxOYW1lIjoi2YXYs9ik2YjZhCDYp9mE2YbYuNin2YUiLCJwaG9uZU51bWJlciI6IjAxMjIyMjIyMjIxIiwiaXNBY3RpdmUiOnRydWUsImlzVmVyaWZpZWQiOnRydWUsImlhdCI6MTc5MDk1Mzg5OCwiZXhwIjoxNzkxNTU4Njk4fQ.AIpk5M2-pmRP9832IhF9l6VhpDD7eIX8M7zwBaEuuaU";
const DRY_RUN = process.argv.includes("--dry-run");
const DELAY_MS = 400; // مسافة بين الريكوستات عشان الـ writeLimiter
const MAX_RETRIES = 5;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
        // لو الـ auth middleware عندك مش Bearer، عدّل السطر ده
        Authorization: ` ${TOKEN}`,
      },
      body: payload ? JSON.stringify(payload) : undefined,
    });

    if (res.status === 429) {
      const wait = Number(res.headers.get("retry-after")) * 1000 || 5000 * attempt;
      console.warn(`  rate limited, waiting ${Math.round(wait / 1000)}s...`);
      await sleep(wait);
      continue;
    }

    const body = await res.json().catch(() => ({}));
    return { status: res.status, body };
  }
  throw new Error(`Too many 429 responses for ${method} ${path}`);
};

const norm = (s) => String(s || "").trim().toLowerCase();

const main = async () => {
  if (!TOKEN) throw new Error("TOKEN env variable is required");

  // الكليات الموجودة أصلاً: title -> _id
  const existing = await request("GET", "/api/colleges");
  if (existing.status !== 200) {
    throw new Error(`GET /api/colleges failed (${existing.status}): ${existing.body?.message}`);
  }
  const collegeIds = new Map(existing.body.data.map((c) => [norm(c.title), c._id]));

  const total = { colleges: 0, departments: 0, skipped: 0 };

  for (const { title, departments } of DATA) {
    let collegeId = collegeIds.get(norm(title));

    if (!collegeId) {
      console.log(`+ college: ${title}`);
      total.colleges += 1;
      if (DRY_RUN) {
        departments.forEach((d) => console.log(`    + department: ${d}`));
        total.departments += departments.length;
        continue;
      }
      const res = await request("POST", "/api/colleges", { title });
      await sleep(DELAY_MS);
      if (res.status !== 201) {
        console.error(`  FAILED (${res.status}): ${res.body?.message}`);
        continue;
      }
      collegeId = res.body.data._id;
    }

    for (const depTitle of departments) {
      if (DRY_RUN) continue; // تم عدّها فوق للكليات الجديدة بس
      const res = await request("POST", "/api/departments", {
        college: collegeId,
        title: depTitle,
      });
      await sleep(DELAY_MS);

      if (res.status === 201) {
        console.log(`    + department: ${depTitle}`);
        total.departments += 1;
      } else if (res.status === 409) {
        total.skipped += 1; // موجود قبل كده
      } else {
        console.error(`    FAILED ${depTitle} (${res.status}): ${res.body?.message}`);
      }
    }
  }

  console.log(
    `\nDone${DRY_RUN ? " (DRY RUN)" : ""}. Colleges: ${total.colleges}, departments: ${total.departments}, already existed: ${total.skipped}.`,
  );
};

main().catch((err) => {
  console.error("Seed failed:", err.message);
  process.exitCode = 1;
});
