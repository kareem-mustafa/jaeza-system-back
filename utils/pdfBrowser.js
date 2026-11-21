"use strict";

// مشغّل Chrome المشترك لكل استمارات التقييم (بنية تحتية لا تعرف أي جائزة):
// تجمع واحد للمتصفحات + الإغلاق عند إيقاف السيرفر + التسخين المبكر.

const fs = require("fs");
const puppeteer = require("puppeteer");

// ───────── Puppeteer: متصفح واحد مشترك ─────────

const CHROME_PATH = [
  process.env.PUPPETEER_EXECUTABLE_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
]
  .filter(Boolean)
  .find((p) => fs.existsSync(p)); // undefined = يختار puppeteer بنفسه (يُنفّذ مرة واحدة عند التحميل)

const BASE_CHROME_ARGS = [
  "--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu",
  "--disable-extensions", "--disable-background-networking", "--font-render-hinting=none",
];

const launchBrowser = async () => {
  const headless = process.env.PUPPETEER_HEADLESS === "shell" ? "shell" : true;
  // المحاولة الثانية بدون pipe ومع --no-zygote للبيئات التي تفشل فيها الأولى
  const attempts = [
    { headless, pipe: true, args: BASE_CHROME_ARGS },
    { headless, pipe: false, args: [...BASE_CHROME_ARGS, "--no-zygote"] },
  ];

  let lastError;
  for (const options of attempts) {
    try {
      return await puppeteer.launch({ ...options, executablePath: CHROME_PATH, timeout: 60000 });
    } catch (err) {
      lastError = err;
      console.warn(`⚠️ فشل تشغيل Chrome (pipe=${options.pipe}): ${err.message}`);
    }
  }
  throw lastError;
};

let browserPromise = null;

const getBrowser = async () => {
  if (!browserPromise) {
    browserPromise = launchBrowser().then(
      (browser) => {
        browser.once("disconnected", () => {
          browserPromise = null;
        });
        return browser;
      },
      (err) => {
        browserPromise = null;
        throw err;
      },
    );
  }
  const browser = await browserPromise;
  if (browser.connected) return browser;

  browserPromise = null;
  return getBrowser();
};

const closeBrowser = async () => {
  const pending = browserPromise;
  browserPromise = null;
  const browser = await pending?.catch(() => null);
  await browser?.close().catch(() => {});
};

// نغلق Chrome عند إيقاف السيرفر (الـguard كي لا يُسجّل الـhot reload الـhooks مرتين)
if (!process.__evaluationPdfShutdownHooked) {
  process.__evaluationPdfShutdownHooked = true;
  const onSignal = (code) => {
    const forceExit = setTimeout(() => process.exit(code), 5000);
    closeBrowser().finally(() => {
      clearTimeout(forceExit);
      process.exit(code);
    });
  };
  process.once("SIGINT", () => onSignal(130));
  process.once("SIGTERM", () => onSignal(143));
}

// تشغيل Chrome مقدمًا (عطّله بـ PDF_PREWARM=0)
if (process.env.PDF_PREWARM !== "0") getBrowser().catch(() => {});


module.exports = { getBrowser, closeBrowser };
