// Due dates are plain "2026-12-14" strings, so time zones can't shift them.
const pad = (number) => String(number).padStart(2, "0");

export const toDay = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const toUTC = (day) => new Date(`${day}T00:00:00Z`);

export function isDay(day) {
  if (!/^20\d\d-\d\d-\d\d$/.test(day)) return false;
  const date = toUTC(day);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day);
}

export function addDays(day, count) {
  const date = toUTC(day);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

export const daysUntil = (day, today) => Math.round((toUTC(day) - toUTC(today)) / 86400000);

export function describeDue(day, today) {
  if (!day) return "No date";
  const days = daysUntil(day, today);
  if (days < 0) return days === -1 ? "1 day late" : `${-days} days late`;
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  const format = days < 7 ? { weekday: "long" } : { day: "numeric", month: "long" };
  if (days >= 7 && day.slice(0, 4) !== today.slice(0, 4)) format.year = "numeric";
  return new Intl.DateTimeFormat("en-GB", { ...format, timeZone: "UTC" }).format(toUTC(day));
}
