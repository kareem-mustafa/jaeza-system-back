const nodemailer = require("nodemailer");
const crypto = require("crypto");
const Otp = require("../models/global/Otp");
require("dotenv").config();

/* ---------------------------------- Template ---------------------------------- */

const emailTemplate = ({ title, body, accentColor = "#2563eb", otp = null }) => `
<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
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
        <div class="brand">منصة جائزة | SVU</div>
        <h1>${title}</h1>
      </div>
      <div class="content">
        ${body}
        ${
          otp
            ? `<div class="otp-box">
                 <div class="otp-code">${otp}</div>
                 <div class="otp-hint">صالح لمدة 10 دقائق فقط — لا تشاركه مع أي شخص</div>
               </div>`
            : ""
        }
      </div>
      <div class="footer">
        © ${new Date().getFullYear()} منصة جائزة — جامعة جنوب الوادي<br/>
        هذه رسالة تلقائية، يرجى عدم الرد عليها
      </div>
    </div>
  </div>
</body>
</html>
`;

/* --------------------------------- Transport --------------------------------- */

const transport = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.EMAIL_ADMIN,
    pass: process.env.EMAIL_PASSWORD,
  },
});

const generateOTP = () =>
  crypto.randomInt(100000, 1000000).toString();

const saveOtp = async (userId, email, code, type) => {
  await Otp.deleteMany({ userId, type, consumed: false });
  return Otp.create({
    userId,
    email: String(email).toLowerCase().trim(),
    otp: code,
    type,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });
};

const sendOTP = async (to, userId) => {
  const code = generateOTP();
  const email = String(to).toLowerCase().trim();

  const html = emailTemplate({
    title: "رمز التحقق من البريد الإلكتروني",
    otp: code,
    body: `
      <p>نشكر لكم تسجيلكم في <b>منصة جائزة</b> الخاصة بجوائز جامعة جنوب الوادي.</p>
      <p>برجاء استخدام رمز التحقق التالي لاستكمال عملية التسجيل:</p>
    `,
  });

  try {
    await transport.sendMail({
      from: `"منصة جائزة" <${process.env.EMAIL_ADMIN}>`,
      to: email,
      subject: "رمز التحقق الخاص بك - منصة جائزة",
      html,
    });
  } catch (err) {
    console.error("sendOTP mail failed:", err.message);
    throw new Error("فشل إرسال رمز التحقق إلى البريد الإلكتروني");
  }

  await saveOtp(userId, email, code, "email_verification");
  return code;
};

const sendPasswordResetOTP = async (to, userId) => {
  const code = generateOTP();
  const email = String(to).toLowerCase().trim();

  const html = emailTemplate({
    title: "رمز إعادة تعيين كلمة المرور",
    accentColor: "#dc2626",
    otp: code,
    body: `
      <p>ورد إلينا طلب بإعادة تعيين كلمة المرور الخاصة بحسابكم في <b>منصة جائزة</b>.</p>
      <p>برجاء استخدام الرمز التالي للتحقق من ملكية البريد الإلكتروني واستكمال الإجراء:</p>
      <div class="note">في حال عدم تقديمكم لهذا الطلب، يرجى تجاهل هذه الرسالة، وسيبقى حسابكم آمنًا.</div>
    `,
  });

  try {
    await transport.sendMail({
      from: `"منصة جائزة" <${process.env.EMAIL_ADMIN}>`,
      to: email,
      subject: "رمز إعادة تعيين كلمة المرور - منصة جائزة",
      html,
    });
  } catch (err) {
    console.error("sendPasswordResetOTP mail failed:", err.message);
    throw new Error("فشل إرسال رمز إعادة التعيين");
  }

  await saveOtp(userId, email, code, "password_reset");
  return code;
};

module.exports = {
  emailTemplate,
  sendOTP,
  sendPasswordResetOTP,
};
