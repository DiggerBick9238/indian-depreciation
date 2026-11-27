// Amounts are rupees held as numbers and rounded to paise at every stored step.

/**
 * A figure the source calculated (a spreadsheet formula's result), read exactly as stored: a written amount
 * as parseAmount reads it, or a plain stored number with any number of decimals. Never used as an input to a
 * calculation; for figures kept for comparison only. null when unreadable.
 * A plain number with a positive exponent ("1.18E+05", "12E4") is read here, as it was before, though parseAmount
 * refuses it as an entered amount: the intake readers turn a null into 0 (`|| 0`, `?? 0`), and an approximate figure
 * kept for comparison fails its total check visibly where a 0 would drop the line.
 */
export function sourceNumber(raw) {
  const s = String(raw ?? '').trim();
  // A plain stored number first, so its unrounded value is kept (parseAmount rounds to paise).
  if (/^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s)) { const n = Number(s); return Number.isFinite(n) ? n : null; }
  const a = parseAmount(s);
  return a.ok ? a.value : null;
}

export function round2(x) {
  return Math.round((x + (x >= 0 ? Number.EPSILON : -Number.EPSILON)) * 100) / 100;
}

// n / 10^drop rounded half away from zero (n is the unsigned digits).
const half = (n, drop) => { const p = 10n ** BigInt(drop); return n / p + (n % p * 2n >= p ? 1n : 0n); };

// Unsigned decimal text ("1.005", "1.4210854715202e-14", a number's own "1.7e+308") to rupees at paise, rounded half
// away from zero on the written digits, never through a binary float. Text longer than 15 significant digits is a
// double written out in full (=10001.25*1.18 is "11801.474999999999"); Excel holds and shows 15 digits, so it is taken
// to 15 first (11801.4750000000 -> 11801.48), but only where that cut falls beyond paise: written paise are kept.
function toPaise(text, negative) {
  const [, int, frac = '', exp = '0'] = /^(\d+)(?:\.(\d+))?(?:e([-+]?\d+))?$/i.exec(text);
  let n = BigInt(int + frac), scale = frac.length - Number(exp); // value = n / 10^scale
  const sig = String(n).length;
  if (scale - 2 > sig) return 0; // below 0.001: Excel's residue is a real 0.00
  if (sig > 15 && scale - (sig - 15) >= 3) { scale -= sig - 15; n = half(n, sig - 15); }
  const paise = scale > 2 ? half(n, scale - 2) : n * 10n ** BigInt(2 - scale);
  return Number(`${negative ? '-' : ''}${paise}e-2`) + 0; // + 0: a rounded-away negative residue is 0, not -0
}

/**
 * Parse an amount as typed in an Indian spreadsheet: "₹ 1,25,000.50", "Rs. 45000", "(1,200)".
 * Returns { ok, value } or { ok:false, error }. Never guesses at garbled text.
 * Any number of decimals is read and rounded to paise half away from zero on the digits (toPaise): "1.005" is 1.01,
 * "-2.675" is -2.68. Grouped or bracketed text with 3+ decimals ("1,25,000.555") is clear, not garbled, so it is read
 * the same way. A number gets the same rule through its own digits. Excel's residue "1.4210854715202e-14" is a real
 * 0.00, not a missing value. A positive exponent ("1.18E+05", "1.23457E+11") is refused: in typed or CSV text it is
 * Excel's scientific display, which may have dropped digits. The caller keeps the source text when the unrounded
 * figure matters as evidence (the importer's `original`).
 */
export function parseAmount(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? { ok: true, value: toPaise(String(Math.abs(raw)), raw < 0) } : { ok: false, error: 'Not a number.' };
  let s = String(raw ?? '').trim();
  if (!s) return { ok: false, error: 'Amount is empty.', empty: true };
  let negative = false;
  if (/^\(.*\)$/.test(s)) { negative = true; s = s.slice(1, -1); }
  s = s.replace(/^(₹|rs\.?|inr)\s*/i, '').replace(/\s*(₹|rs\.?|inr|\/-)$/i, '').trim();
  if (s.startsWith('-')) { negative = !negative; s = s.slice(1).trim(); }
  const v = /^\d{1,3}(,\d{2,3})*(\.\d+)?$|^\d+(\.\d+)?(e-\d+)?$/i.test(s) ? toPaise(s.replace(/,/g, ''), negative) : NaN;
  if (!Number.isFinite(v)) return { ok: false, error: `"${String(raw).trim()}" is not a readable amount.` };
  return { ok: true, value: v };
}

const inr = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatINR(n, { symbol = true } = {}) {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  return (symbol ? '₹ ' : '') + inr.format(n);
}
