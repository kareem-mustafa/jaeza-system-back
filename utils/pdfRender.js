"use strict";

// البنية المشتركة لعرض استمارات التقييم PDF (لا تعرف أي جائزة):
// تشغيل Chrome، تحميل خط Cairo وتضمينه، تحويل HTML لـPDF، ضبط الصفحة الواحدة، وكاش LRU.

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const puppeteer = require("puppeteer");

// ───────── خط Cairo ─────────
// يُحمّل من Google مرة واحدة ويُخزّن في الذاكرة مضمّنًا كـbase64، فكل PDF بعد ذلك
// يستخدمه بدون انتظار شبكة. إذا فشل التحميل نحاول مرة أخرى بعد دقيقة.

const FONT_CSS_URL = "https://fonts.googleapis.com/css2?family=Cairo:wght@200..1000&display=swap";
const FONT_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const FONT_FETCH_TIMEOUT_MS = 8000;
const FONT_RETRY_MS = 60000;
const FONT_URL_PATTERN = /url\((https:[^)]+)\)/g;

let fontCssPromise = null;
let fontFailedAt = 0;

const fetchFontCss = async () => {
  const options = { headers: { "User-Agent": FONT_UA }, signal: AbortSignal.timeout(FONT_FETCH_TIMEOUT_MS) };
  const fetchOk = async (url) => {
    const response = await fetch(url, options);
    if (!response.ok) throw new Error(`HTTP ${response.status} من ${new URL(url).host}`);
    return response;
  };

  const css = await (await fetchOk(FONT_CSS_URL)).text();
  const urls = [...new Set([...css.matchAll(FONT_URL_PATTERN)].map((m) => m[1]))];
  if (!urls.length) throw new Error("لا توجد ملفات خط في رد Google Fonts");

  const dataUris = new Map(
    await Promise.all(
      urls.map(async (url) => {
        const buffer = Buffer.from(await (await fetchOk(url)).arrayBuffer());
        return [url, `data:font/woff2;base64,${buffer.toString("base64")}`];
      }),
    ),
  );
  return css.replace(FONT_URL_PATTERN, (_, url) => `url(${dataUris.get(url)})`);
};

// لا يرفع خطأ أبدًا: إذا فشل يُعاد بإرجاع "" ويعود الـHTML إلى الـlink العادي
const loadFontCss = async () => {
  if (!fontCssPromise && Date.now() - fontFailedAt > FONT_RETRY_MS) {
    fontCssPromise = fetchFontCss().catch((err) => {
      console.warn(`⚠️ فشل تحميل خط Cairo: ${err.message}`);
      fontCssPromise = null;
      fontFailedAt = Date.now();
      return "";
    });
  }
  return fontCssPromise ?? "";
};

loadFontCss(); // تسخين مبكر

// احتياطي في حال فشل تحميل الخط (أبطأ لأن الصفحة تنتظر الشبكة)
const REMOTE_FONT_LINKS = `
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700&display=swap" rel="stylesheet" />`;


// مشغّل المتصفح في البنية المشتركة (utils/pdfBrowser.js).
const { getBrowser, closeBrowser } = require("./pdfBrowser");

// ───────── التحكم في التوازي ─────────

const CONCURRENCY = Math.max(
  1,
  Number.parseInt(process.env.PDF_CONCURRENCY, 10) || Math.min(4, os.cpus().length),
);
const waiting = [];
let running = 0;

// يحدّ عدد الصفحات المفتوحة في الوقت نفسه، وينتظر الباقي في الطابور
const withSlot = async (task) => {
  if (running >= CONCURRENCY) await new Promise((resolve) => waiting.push(resolve));
  else running += 1;

  try {
    return await task();
  } finally {
    // إذا كان هناك مُنتظر نسلّمه الـslot مباشرة بدون تقليل العدّاد
    const next = waiting.shift();
    if (next) next();
    else running -= 1;
  }
};

// ───────── التحويل لـ PDF (صفحة واحدة) + الكاش ─────────

const PAGE_W = 726;
const PAGE_H = 1061;
const MIN_ZOOM = 0.75;

const countPages = (buffer) => (buffer.toString("latin1").match(/\/Type\s*\/Page(?!s)/g) || []).length;

const pageToPdf = async (page, zoom) => {
  await page.evaluate((z) => {
    document.body.style.zoom = String(z);
  }, zoom);
  return Buffer.from(await page.pdf({ printBackground: true, preferCSSPageSize: true }));
};

// يحاول ضغط الاستمارة في صفحة واحدة (زووم حتى MIN_ZOOM) وإلّا يتركها صفحتين
const fitToSinglePage = async (page) => {
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  if (height <= PAGE_H) return pageToPdf(page, 1);

  const zoom = Math.floor((PAGE_H / height) * 0.98 * 100) / 100;
  if (zoom < MIN_ZOOM) return pageToPdf(page, 1);

  const fitted = await pageToPdf(page, zoom);
  if (countPages(fitted) <= 1) return fitted;

  const smallest = await pageToPdf(page, MIN_ZOOM);
  return countPages(smallest) <= 1 ? smallest : pageToPdf(page, 1);
};

// waitForNetwork = true فقط عندما لا يكون الخط مضمّنًا (نحتاج انتظار تحميله من Google)
const renderPdf = (html, waitForNetwork) =>
  withSlot(async () => {
    const browser = await getBrowser();
    const page = await browser.newPage();
    try {
      await page.setViewport({ width: PAGE_W, height: PAGE_H });
      await page.setContent(html, {
        waitUntil: waitForNetwork ? "networkidle2" : "domcontentloaded",
        timeout: 60000,
      });
      await page.evaluate("document.fonts.ready");
      return await fitToSinglePage(page); // الـawait ضروري كي لا تُغلق الصفحة قبل أن ننتهي
    } finally {
      await page.close().catch(() => {});
    }
  });

// كاش LRU: نفس الـHTML = نفس الـPDF (أي تغيير في البيانات أو التاريخ يغيّر المفتاح).
// نخزّن الـpromise نفسه، فتشارك الطلبات المتزامنة على التقرير نفسه عملية render واحدة.
const CACHE_MAX = Math.max(0, Number.parseInt(process.env.PDF_CACHE_MAX, 10) || 50);
const pdfCache = new Map();

const renderPdfCached = (html, waitForNetwork) => {
  if (!CACHE_MAX) return renderPdf(html, waitForNetwork);

  const key = crypto.createHash("sha1").update(html).digest("hex");

  const hit = pdfCache.get(key);
  if (hit) {
    // نحرّكه إلى آخر الـMap ليكون الأحدث استخدامًا
    pdfCache.delete(key);
    pdfCache.set(key, hit);
    return hit;
  }

  const pending = renderPdf(html, waitForNetwork).catch((err) => {
    pdfCache.delete(key);
    throw err;
  });
  pdfCache.set(key, pending);
  if (pdfCache.size > CACHE_MAX) pdfCache.delete(pdfCache.keys().next().value);
  return pending;
};


module.exports = {
  loadFontCss,
  REMOTE_FONT_LINKS,
  getBrowser,
  closeBrowser,
  renderPdf,
  renderPdfCached,
  withSlot,
  PAGE_W,
  PAGE_H,
};
