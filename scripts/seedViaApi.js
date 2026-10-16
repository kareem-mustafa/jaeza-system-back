const BASE_URL = (process.env.BASE_URL || "http://www.svu.edu.eg:8095").replace(
  /\/$/,
  "",
);
const TOKEN =
  process.env.TOKEN ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjZhYjAxMTU0YjhhMjNiZWI3MTM5Yjc4NCIsInJvbGUiOiJhZG1pbiIsImVtYWlsIjoiYWRtaW5Ac3Z1LmVkdS5lZyIsImZ1bGxOYW1lIjoi2YXYs9ik2YjZhCDYp9mE2YbYuNin2YUiLCJwaG9uZU51bWJlciI6IjAxMjIyMjIyMjIxIiwic2NpZW50aWZpY0RlZ3JlZSI6Itin2LPYqtin2LAiLCJ1bml2ZXJzaXR5IjoiNmFjMjg2ZGUxOGQ2NjRhNDk1NzkwN2JkIiwiaXNBY3RpdmUiOnRydWUsImlzVmVyaWZpZWQiOnRydWUsImlhdCI6MTc5MjEwNTI1MCwiZXhwIjoxNzkyNzEwMDUwfQ.TdKReAznObxRF48Dq_2d1ad1uwAx7FirYX1pwnShTpc";
const DRY_RUN = process.argv.includes("--dry-run");
const DELAY_MS = 400; // مسافة بين الريكوستات عشان الـ writeLimiter
const MAX_RETRIES = 5;
const DATA = require("./seedData");

// الـbackend بيضيف كلية "اخرى" وقسم "آخر" تلقائي، فالسكريبت مش بيضيفهم بنفسه.
const OTHER_COLLEGE_TITLE = "اخرى";
const OTHER_DEPARTMENT_TITLE = "آخر";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const norm = (s) =>
  String(s || "")
    .trim()
    .toLowerCase();
const isOtherCollege = (title) => norm(title) === norm(OTHER_COLLEGE_TITLE);
const isOtherDepartment = (title) =>
  norm(title) === norm(OTHER_DEPARTMENT_TITLE);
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
        Authorization: ` ${TOKEN}`,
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

/**
 * يضمن إن العنصر موجود، ويجيب الـ_id بتاعه.
 * @param {string} path مثال: "/api/colleges"
 * @param {object} payload
 * @param {Map<string,string>} cache الـid الموجود لكل title.
 * @returns {Promise<{ id: string|null, created: boolean }>}
 */
const ensure = async (path, payload, cache) => {
  const key = norm(payload.title);
  const existing = cache.get(key);
  if (existing) return { id: existing, created: false };

  if (DRY_RUN) {
    const placeholder = `__dryrun_${cache.size}`;
    cache.set(key, placeholder);
    console.log(`+ ${payload.title}`);
    return { id: placeholder, created: true };
  }

  const res = await request("POST", path, payload);
  await sleep(DELAY_MS);

  if (res.status === 201) {
    const id = res.body.data._id;
    cache.set(key, id);
    console.log(`+ ${payload.title}`);
    return { id, created: true };
  }

  console.error(`  FAILED (${res.status}): ${res.body?.message}`);
  return { id: null, created: false };
};

/**
 * يجيب كليات جامعة معينة من الـAPI (بعد ما الجامعة تتضاف، عشان كلية "اخرى"
 * اللي اتضافت أوتوماتيك تبقى موجودة في الـcache).
 * @returns {Promise<Map<string,string>>}
 */
const fetchCollegeCache = async (universityId) => {
  const res = await request(
    "GET",
    `/api/colleges?universityId=${universityId}`,
  );
  if (res.status !== 200) {
    throw new Error(
      `GET /api/colleges failed (${res.status}): ${res.body?.message}`,
    );
  }
  return new Map((res.body.data || []).map((c) => [norm(c.title), c._id]));
};

const main = async () => {
  if (!TOKEN) {
    console.error("TOKEN env variable is required");
    console.error(
      'مثال (PowerShell):  $env:TOKEN = "<jwt token>";  node scripts/seedViaApi.js',
    );
    process.exitCode = 1;
    return;
  }

  const universitiesRes = await request("GET", "/api/universities");
  if (universitiesRes.status !== 200) {
    throw new Error(
      `GET /api/universities failed (${universitiesRes.status}): ${universitiesRes.body?.message}`,
    );
  }
  const universityCache = new Map(
    (universitiesRes.body.data || []).map((u) => [norm(u.title), u._id]),
  );

  const total = { universities: 0, colleges: 0, departments: 0, skipped: 0 };

  for (const university of DATA.universities) {
    const { id: universityId, created: createdUniversity } = await ensure(
      "/api/universities",
      { title: university.title },
      universityCache,
    );
    if (createdUniversity) total.universities += 1;
    if (!universityId) continue;

    // نفس اسم الكلية ممكن يتكرر في جامعتين، فالـcache لازم يكون لكل جامعة لوحدها.
    // بنجيبه بعد إضافة الجامعة عشان يشمل كلية "اخرى" الأوتوماتيك.
    const collegeCache = isDryRunId(universityId)
      ? new Map()
      : await fetchCollegeCache(universityId);

    for (const college of university.colleges) {
      if (isOtherCollege(college.title)) continue; // بتتضاف أوتوماتيك مع الجامعة

      const { id: collegeId, created: createdCollege } = await ensure(
        "/api/colleges",
        { university: universityId, title: college.title },
        collegeCache,
      );
      if (createdCollege) total.colleges += 1;
      if (!collegeId || isDryRunId(collegeId)) continue;

      // بعد إضافة الكلية، قسم "آخر" بيبقى اتضاف أوتوماتيك وهيظهر في الـGET ده
      const departmentsRes = await request(
        "GET",
        `/api/departments?collegeId=${collegeId}`,
      );
      const departmentIds = new Set(
        (departmentsRes.body?.data || []).map((d) => norm(d.title)),
      );

      for (const depTitle of college.departments) {
        if (isOtherDepartment(depTitle)) continue; // بيتضاف أوتوماتيك مع الكلية

        if (departmentIds.has(norm(depTitle))) {
          total.skipped += 1;
          continue;
        }
        if (DRY_RUN) {
          console.log(`    + department: ${depTitle}`);
          total.departments += 1;
          continue;
        }

        const res = await request("POST", "/api/departments", {
          college: collegeId,
          title: depTitle,
        });
        await sleep(DELAY_MS);

        if (res.status === 201) {
          console.log(`    + department: ${depTitle}`);
          total.departments += 1;
        } else if (res.status === 409) {
          total.skipped += 1;
        } else {
          console.error(
            `    FAILED ${depTitle} (${res.status}): ${res.body?.message}`,
          );
        }
      }
    }
  }

  console.log(
    `\nDone${DRY_RUN ? " (DRY RUN)" : ""}. Universities: ${total.universities}, colleges: ${total.colleges}, departments: ${total.departments}, already existed: ${total.skipped}.`,
  );
};

main().catch((err) => {
  console.error("Seed failed:", err.message);
  process.exitCode = 1;
});
