// أدوات مشترك: zonedParts، offsetMinutesAt، yearInTimeZone، startOfDayInTimeZone، startOfYearInTimeZone، formatDateTimeInTimeZone.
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

 
const yearInTimeZone = (date, timeZone) => zonedParts(date, timeZone).year;

 
const startOfDayInTimeZone = (year, month, day, timeZone) => {
  const guess = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
  let timestamp = guess - offsetMinutesAt(new Date(guess), timeZone) * 60000;
  
  timestamp = guess - offsetMinutesAt(new Date(timestamp), timeZone) * 60000;
  return new Date(timestamp);
};

 
const startOfYearInTimeZone = (year, timeZone) =>
  startOfDayInTimeZone(year, 1, 1, timeZone);

 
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
