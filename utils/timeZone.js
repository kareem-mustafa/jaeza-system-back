/**
 * أدوات سنة/تاريخ بمنطقة زمنية محددة (تُستخدم لتحديد سنة التقديم).
 * لا تعتمد على توقيت الخادم المحلي.
 */

const pad = (value) => String(value).padStart(2, "0");

const zonedParts = (date, timeZone) => {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts = Object.fromEntries(
    formatter
      .formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  // بعض المتصفحات/الإصدارات ترجع الساعة 24 منتصف الليل
  const hour = parts.hour === "24" ? "00" : parts.hour;
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
};

/** فرق التوقيت بالدقائق بين المنطقة الزمنية وUTC في لحظة معيّنة */
const offsetMinutesAt = (date, timeZone) => {
  const parts = zonedParts(date, timeZone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return (asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000;
};

/** السنة الميلادية في المنطقة الزمنية المعطاة */
const yearInTimeZone = (date, timeZone) => zonedParts(date, timeZone).year;

/** بداية يوم معيّن بتوقيت المنطقة الزمنية (تُعاد كـ Date بوقت UTC) */
const startOfDayInTimeZone = (year, month, day, timeZone) => {
  const guess = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
  let timestamp = guess - offsetMinutesAt(new Date(guess), timeZone) * 60000;
  // تصحيح ثانٍ لاحتمال تغيّر التوقيت الصيفي عند هذا الحد
  timestamp = guess - offsetMinutesAt(new Date(timestamp), timeZone) * 60000;
  return new Date(timestamp);
};

/** بداية سنة ميلادية بتوقيت المنطقة الزمنية (1 يناير 00:00) */
const startOfYearInTimeZone = (year, timeZone) =>
  startOfDayInTimeZone(year, 1, 1, timeZone);

/** تاريخ/وقت مقروء بالعربية (اختياري للتقارير) */
const formatDateTimeInTimeZone = (date, timeZone) => {
  if (!date) return null;
  const parts = zonedParts(new Date(date), timeZone);
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)} ${pad(parts.hour)}:${pad(
    parts.minute,
  )}`;
};

module.exports = {
  zonedParts,
  offsetMinutesAt,
  yearInTimeZone,
  startOfDayInTimeZone,
  startOfYearInTimeZone,
  formatDateTimeInTimeZone,
};
