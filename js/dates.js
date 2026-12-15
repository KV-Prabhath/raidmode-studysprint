// Pure local-calendar date utilities and minute formatters for RAIDMODE.
// Uses YYYY-MM-DD calendar parts and Date.UTC arithmetic so DST shifts never cause off-by-one bugs.

const MS_PER_DAY = 86400000;
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function getTodayLocal(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateParts(dateStr) {
  if (typeof dateStr !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day, utcMs: utc.getTime() };
}

export function isValidDateString(dateStr) {
  return parseDateParts(dateStr) !== null;
}

export function diffDays(dateStrA, dateStrB) {
  const a = parseDateParts(dateStrA);
  const b = parseDateParts(dateStrB);
  if (!a || !b) return NaN;
  return Math.round((a.utcMs - b.utcMs) / MS_PER_DAY);
}

export function addDays(dateStr, deltaDays) {
  const parsed = parseDateParts(dateStr);
  if (!parsed || !Number.isFinite(Number(deltaDays))) return '';
  const utc = new Date(parsed.utcMs + Math.trunc(Number(deltaDays)) * MS_PER_DAY);
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utc.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isFutureDate(dateStr, todayStr) {
  const delta = diffDays(dateStr, todayStr);
  return !Number.isNaN(delta) && delta > 0;
}

// Rolling 7-day window: today (delta = 0) through 6 days ago (delta = 6).
export function isInRollingWeek(dateStr, todayStr) {
  const delta = diffDays(todayStr, dateStr);
  return !Number.isNaN(delta) && delta >= 0 && delta <= 6;
}

export function formatMinutes(totalMinutes) {
  const safe = Math.max(0, Math.round(Number(totalMinutes) || 0));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  return `${hours}h ${mins}m`;
}

export function formatShortDate(dateStr) {
  const parsed = parseDateParts(dateStr);
  if (!parsed) return String(dateStr || '');
  const dd = String(parsed.day).padStart(2, '0');
  const mon = SHORT_MONTHS[parsed.month - 1] || '';
  return `${dd} ${mon} ${parsed.year}`;
}
