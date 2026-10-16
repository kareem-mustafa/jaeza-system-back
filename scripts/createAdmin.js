const BASE_URL = (process.env.BASE_URL || "http://www.svu.edu.eg:8095").replace(
  /\/$/,
  "",
);
const TOKEN =
  process.env.TOKEN ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjZhYjAxMTU0YjhhMjNiZWI3MTM5Yjc4NCIsInJvbGUiOiJhZG1pbiIsImVtYWlsIjoiYWRtaW5Ac3Z1LmVkdS5lZyIsImZ1bGxOYW1lIjoi2YXYs9ik2YjZhCDYp9mE2YbYuNin2YUiLCJwaG9uZU51bWJlciI6IjAxMjIyMjIyMjIxIiwic2NpZW50aWZpY0RlZ3JlZSI6Itin2LPYqtin2LAiLCJ1bml2ZXJzaXR5IjoiNmFjMjg2ZGUxOGQ2NjRhNDk1NzkwN2JkIiwiaXNBY3RpdmUiOnRydWUsImlzVmVyaWZpZWQiOnRydWUsImlhdCI6MTc5MjEwNTI1MCwiZXhwIjoxNzkyNzEwMDUwfQ.TdKReAznObxRF48Dq_2d1ad1uwAx7FirYX1pwnShTpc";

// غيّر الـ endpoint ده لو مسار إنشاء المستخدم عندك مختلف
const CREATE_USER_PATH = process.env.CREATE_USER_PATH || "/api/admin/admins";

const DRY_RUN = process.argv.includes("--dry-run");
const MAX_RETRIES = 5;

const ADMIN_DATA = {
  email: "admins@svu.edu.eg",
  password: "123456",
  fullName: "مدير النظام",
  role: "admin",
  phoneNumber: "01012345678",
  NID: "29001011234568",
  isActive: true,
  isVerified: true,
};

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

  if (DRY_RUN) {
    console.log(`+ admin: ${ADMIN_DATA.email} (DRY RUN)`);
    return;
  }

  const res = await request("POST", CREATE_USER_PATH, ADMIN_DATA);

  if (res.status === 201 || res.status === 200) {
    const user = res.body?.data ?? {};
    console.log("✅ Admin created successfully");
    console.log({
      id: user._id,
      email: user.email ?? ADMIN_DATA.email,
      fullName: user.fullName ?? ADMIN_DATA.fullName,
      role: user.role ?? ADMIN_DATA.role,
    });
    return;
  }

  if (res.status === 409) {
    console.log(`⚠️ المستخدم موجود بالفعل: ${ADMIN_DATA.email}`);
    return;
  }

  console.error(`❌ FAILED (${res.status}): ${res.body?.message}`);
  process.exitCode = 1;
};

main().catch((err) => {
  console.error("Create admin failed:", err.message);
  process.exitCode = 1;
});