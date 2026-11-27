// Date helpers. Every date is an ISO "YYYY-MM-DD" string; arithmetic is done in UTC so the
// local time zone can never shift a day.

export const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

const pad = (n) => String(n).padStart(2, '0');

export function isLeap(y) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

function daysInMonth(y, m) {
  return [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}

function build(y, m, d) {
  if (!(y >= 1900 && y <= 2100)) return { ok: false, error: `Year ${y} is outside 1900–2100.` };
  if (!(m >= 1 && m <= 12)) return { ok: false, error: `Month ${m} does not exist.` };
  if (!(d >= 1 && d <= daysInMonth(y, m))) return { ok: false, error: `${d}/${m}/${y} is not a real calendar date.` };
  return { ok: true, iso: `${y}-${pad(m)}-${pad(d)}` };
}

/**
 * Parse a date as typed in an Indian spreadsheet. Numeric dates are read DAY first
 * (DD/MM/YYYY), never reinterpreted. Two-digit years are refused rather than guessed.
 * Returns { ok, iso, ambiguous } or { ok:false, error }.
 */
export function parseDate(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return { ok: false, error: 'Date is empty.', empty: true };
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return build(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})$/);
  if (m) {
    if (m[3].length !== 4) return { ok: false, error: `"${s}" has a two-digit year; enter the full year.` };
    const d = +m[1], mo = +m[2];
    const r = build(+m[3], mo, d);
    if (r.ok) r.ambiguous = d <= 12 && mo <= 12 && d !== mo;
    return r;
  }
  // Written months: "31 March 2025", "31-Mar-2025", "31st March, 2025", "March 31, 2025".
  const FULL = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  // A month name, or a standard short form of one (Mar, Sept); nothing longer than the name itself.
  const month = (w) => { const x = w.toLowerCase(); const i = FULL.findIndex((f) => x.length >= 3 && f.startsWith(x)); return i >= 0 ? i + 1 : null; };
  m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s\-/.]+([A-Za-z]+)\.?[\s\-/,.]+(\d{2,4})$/i) || s.match(/^([A-Za-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{2,4})$/i);
  if (m) {
    const [day, word] = /^\d/.test(m[1]) ? [+m[1], m[2]] : [+m[2], m[1]];
    const mo = month(word);
    if (!mo) return { ok: false, error: `"${s}" has an unknown month name.` };
    if (m[3].length !== 4) return { ok: false, error: `"${s}" has a two-digit year; enter the full year.` };
    return build(+m[3], mo, day);
  }
  return { ok: false, error: `"${s}" is not a recognised date. Use DD/MM/YYYY or YYYY-MM-DD.` };
}

/** Excel 1900 date system serial -> ISO (serial 60 is Excel's fictitious 29-Feb-1900). */
export function excelSerialToIso(serial) {
  const n = Math.floor(Number(serial));
  if (!Number.isFinite(n) || n < 61) return null;
  const ms = Date.UTC(1899, 11, 30) + n * 86400000;
  return new Date(ms).toISOString().slice(0, 10);
}

export function toUTC(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function fromUTC(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(iso, n) {
  return fromUTC(toUTC(iso) + n * 86400000);
}

/** Inclusive day count from a to b (a <= b), e.g. 1 Apr to 1 Apr = 1. */
export function daysInclusive(a, b) {
  return Math.round((toUTC(b) - toUTC(a)) / 86400000) + 1;
}

/** Add whole years; 29 Feb rolls to 28 Feb in a non-leap year. */
export function addYears(iso, years) {
  const [y, m, d] = iso.split('-').map(Number);
  const ny = y + years;
  return `${ny}-${pad(m)}-${pad(Math.min(d, daysInMonth(ny, m)))}`;
}

export const minDate = (a, b) => (a <= b ? a : b);
export const maxDate = (a, b) => (a >= b ? a : b);

/** Indian financial year starting 1 April of startYear. */
export function financialYear(startYear) {
  const start = `${startYear}-04-01`;
  const end = `${startYear + 1}-03-31`;
  return {
    startYear, start, end,
    label: `FY ${startYear}-${String(startYear + 1).slice(2)}`,
    days: daysInclusive(start, end),
  };
}

export function fyStartYearOf(iso) {
  const [y, m] = iso.split('-').map(Number);
  return m >= 4 ? y : y - 1;
}

export function formatDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m - 1];
  return `${d} ${mon} ${y}`;
}

export function todayIso(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
