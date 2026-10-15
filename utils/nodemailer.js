require("dotenv").config();
const nodemailer = require("nodemailer");
const crypto = require("crypto");
const Otp = require("../models/global/Otp");

const BRAND_NAME = "منصة جائزة";
const OTP_TTL_MINUTES = 10;
const OTP_RESEND_COOLDOWN_SECONDS = 60;
const MAIL_TIMEOUT_MS = 10_000;

const OTP_TYPES = {
  EMAIL_VERIFICATION: "email_verification",
  PASSWORD_RESET: "password_reset",
};

// 429 للـ cooldown و503 لفشل الإرسال، والكنترولر بيحوّلهم لـ HttpError بنفس الرسالة والحالة
class OtpError extends Error {
  constructor(message, status = 429) {
    super(message);
    this.name = "OtpError";
    this.status = status;
  }
}

const HTML_ESCAPES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);

const normalizeEmail = (email) => String(email).toLowerCase().trim();

/* ---------------------------------- Template ---------------------------------- */

// body HTML جاهز (مقصود)، أما title وotp فبيتعملهم escape
const emailTemplate = ({
  title,
  body,
  accentColor = "#2563eb",
  otp = null,
}) => {
  const safeTitle = escapeHtml(title);

  return `
<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: #eef2f7;
      font-family: "Segoe UI", Tahoma, Arial, sans-serif;
      padding: 24px 12px;
      color: #1f2937;
      direction: rtl;
      text-align: right;
    }
    .wrap { max-width: 560px; margin: 0 auto; }
    .card {
      background: #ffffff;
      border-radius: 16px;
      overflow: hidden;
      box-shadow: 0 10px 30px rgba(15, 23, 42, 0.10);
      border: 1px solid #e5e7eb;
    }
    .header {
      background: linear-gradient(135deg, ${accentColor} 0%, #1e3a8a 100%);
      color: #ffffff;
      padding: 28px 24px;
      text-align: center;
    }
    .brand {
      display: inline-block;
      font-size: 13px;
      letter-spacing: 1px;
      background: rgba(255,255,255,0.18);
      border: 1px solid rgba(255,255,255,0.35);
      padding: 4px 14px;
      border-radius: 999px;
      margin-bottom: 10px;
    }
    .header h1 { font-size: 22px; font-weight: 700; line-height: 1.4; }
    .content { padding: 32px 28px; line-height: 1.9; font-size: 15px; color: #374151; }
    .content p { margin: 0 0 14px; }
    .content b { color: #111827; }
    .otp-box {
      background: #f8fafc;
      border: 2px dashed ${accentColor};
      border-radius: 12px;
      text-align: center;
      padding: 18px 12px;
      margin: 20px 0;
    }
    .otp-code {
      font-size: 32px;
      font-weight: 800;
      letter-spacing: 8px;
      color: ${accentColor};
      direction: ltr;
      font-family: Consolas, monospace;
    }
    .otp-hint { font-size: 13px; color: #6b7280; margin-top: 8px; }
    .note {
      background: #fefce8;
      border: 1px solid #fde68a;
      color: #92400e;
      font-size: 13px;
      border-radius: 10px;
      padding: 10px 14px;
      margin-top: 16px;
    }
    .footer {
      background: #f8fafc;
      padding: 18px 24px;
      text-align: center;
      font-size: 12px;
      color: #6b7280;
      border-top: 1px solid #e5e7eb;
      line-height: 1.8;
    }
    @media only screen and (max-width: 480px) {
      .content { padding: 24px 20px; }
      .otp-code { font-size: 26px; letter-spacing: 6px; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <div class="header">
        <div class="brand">${BRAND_NAME} | SVU</div>
        <h1>${safeTitle}</h1>
      </div>
      <div class="content">
        ${body}
        ${
          otp
            ? `<div class="otp-box">
                 <div class="otp-code">${escapeHtml(otp)}</div>
                 <div class="otp-hint">صالح لمدة ${OTP_TTL_MINUTES} دقائق فقط — لا تشاركه مع أي شخص</div>
               </div>`
            : ""
        }
      </div>
      <div class="footer">
        © ${new Date().getFullYear()} ${BRAND_NAME} — جامعة قنا<br/>
        هذه رسالة تلقائية، يرجى عدم الرد عليها
      </div>
    </div>
  </div>
</body>
</html>
`;
};

/* --------------------------------- Transport --------------------------------- */

const transport = nodemailer.createTransport({
  service: "gmail",
  pool: true,
  auth: {
    user: process.env.EMAIL_ADMIN,
    pass: process.env.EMAIL_PASSWORD,
  },
  connectionTimeout: MAIL_TIMEOUT_MS,
  greetingTimeout: MAIL_TIMEOUT_MS,
  socketTimeout: MAIL_TIMEOUT_MS,
});

const deliver = async ({ to, subject, html, text }) => {
  if (!process.env.EMAIL_ADMIN || !process.env.EMAIL_PASSWORD) {
    throw new Error("إعدادات البريد الإلكتروني غير مكتملة");
  }
  await transport.sendMail({
    from: `"${BRAND_NAME}" <${process.env.EMAIL_ADMIN}>`,
    to,
    subject,
    html,
    text,
  });
};

/* ----------------------------------- OTP ------------------------------------ */

const generateOTP = () => crypto.randomInt(100000, 1000000).toString();

// بيمنع إرسال رمز جديد قبل ما الـ cooldown يخلص (حماية من email bombing)
const assertResendAllowed = async (userId, type) => {
  const last = await Otp.findOne({ userId, type })
    .sort({ createdAt: -1 })
    .select("createdAt")
    .lean();
  if (!last) return;

  const elapsedSeconds =
    (Date.now() - new Date(last.createdAt).getTime()) / 1000;
  const remaining = Math.ceil(OTP_RESEND_COOLDOWN_SECONDS - elapsedSeconds);
  if (remaining > 0) {
    throw new OtpError(
      `برجاء الانتظار ${remaining} ثانية قبل طلب رمز جديد`,
      429,
    );
  }
};

// بيمسح كل رموز النوع ده للمستخدم (حتى المستهلكة) فأي رمز/توكن قديم يبطل
const saveOtp = async (userId, email, code, type) => {
  await Otp.deleteMany({ userId, type });
  return Otp.create({
    userId,
    email,
    otp: code,
    type,
    expiresAt: new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000),
  });
};

// بيحفظ الرمز الأول وبعدين يبعته. لو الإرسال فشل بيتمسح الرمز عشان الـ cooldown مايمنعش إعادة المحاولة
const issueOtp = async ({
  to,
  userId,
  type,
  subject,
  title,
  body,
  accentColor,
  failureMessage,
}) => {
  const email = normalizeEmail(to);
  await assertResendAllowed(userId, type);

  const code = generateOTP();
  const record = await saveOtp(userId, email, code, type);

  try {
    await deliver({
      to: email,
      subject,
      html: emailTemplate({ title, body, accentColor, otp: code }),
      text: `${title}\n\n${code}\n\nصالح لمدة ${OTP_TTL_MINUTES} دقائق فقط، ولا تشاركه مع أي شخص.`,
    });
  } catch (err) {
    console.error(`${type} mail failed:`, err.message);
    await Otp.deleteOne({ _id: record._id }).catch(() => {});
    throw new OtpError(failureMessage, 503);
  }
};

const sendOTP = (to, userId) =>
  issueOtp({
    to,
    userId,
    type: OTP_TYPES.EMAIL_VERIFICATION,
    subject: `رمز التحقق الخاص بك - ${BRAND_NAME}`,
    title: "رمز التحقق من البريد الإلكتروني",
    failureMessage: "فشل إرسال رمز التحقق إلى البريد الإلكتروني",
    body: `
      <p>نشكر لكم تسجيلكم في <b>${BRAND_NAME}</b> الخاصة بجوائز جامعة قنا.</p>
      <p>برجاء استخدام رمز التحقق التالي لاستكمال عملية التسجيل:</p>
    `,
  });

const sendPasswordResetOTP = (to, userId) =>
  issueOtp({
    to,
    userId,
    type: OTP_TYPES.PASSWORD_RESET,
    subject: `رمز إعادة تعيين كلمة المرور - ${BRAND_NAME}`,
    title: "رمز إعادة تعيين كلمة المرور",
    accentColor: "#dc2626",
    failureMessage: "فشل إرسال رمز إعادة التعيين",
    body: `
      <p>ورد إلينا طلب بإعادة تعيين كلمة المرور الخاصة بحسابكم في <b>${BRAND_NAME}</b>.</p>
      <p>برجاء استخدام الرمز التالي للتحقق من ملكية البريد الإلكتروني واستكمال الإجراء:</p>
      <div class="note">في حال عدم تقديمكم لهذا الطلب، يرجى تجاهل هذه الرسالة، وسيبقى حسابكم آمنًا.</div>
    `,
  });

module.exports = {
  emailTemplate,
  sendOTP,
  sendPasswordResetOTP,
  OtpError,
  OTP_TYPES,
};
