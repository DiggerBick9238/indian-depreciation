// Depreciation previews. Companies Act (books) and Income-tax (tax computation) are computed by
// two separate functions with separate inputs, rules and assumptions; neither reads the other.
// Both are SIMPLIFIED DEMO CALCULATIONS and have not been professionally validated.

import { categoryById, BOOK_METHODS } from './categories.js';
import { openingBalanceProblems, rateProblems } from './bookinputs.js';
import { round2, formatINR } from './money.js';
import { ruleSetFor } from './statutes.js';
import {
  financialYear, fyStartYearOf, daysInclusive, addDays, addYears, maxDate, minDate, formatDate,
} from './dates.js';

export const DEFAULT_RESIDUAL_PCT = 0.05;

/** WDV rate that writes cost down to residual over `life` years: 1 - (R/C)^(1/n). */
export function wdvRate(cost, residual, life) {
  return 1 - Math.pow(residual / cost, 1 / life);
}

/** The inputs that, if changed, make an accepted calculation stale. */
export function calcInputsKey(a) {
  return JSON.stringify([a.category, a.cost, a.residualValue ?? null, a.usefulLifeYears ?? null, a.method,
    a.acquisitionDate, a.putToUseDate ?? null, a.status, a.disposalDate ?? null, a.disposalProceeds ?? null,
    ...(a.rateOverride != null || a.openingAsAt != null || a.openingWdv != null || a.openingAccDep != null
      ? [['books-v2', a.rateOverride ?? null, a.openingAsAt ?? null, a.openingWdv ?? null, a.openingAccDep ?? null]] : []),
    ...(a.disposalChargeTo ? [['charge-to', a.disposalChargeTo]] : [])]);
}

// "The file's figure differs" answers the file's figures against one year's calculation, so it is kept per year.
// "The opening WDV implies another rate" answers the file's figures whatever the year. The other acknowledgments state
// a fact about the record ("they are capital assets") and hold for every year and every figure in the file.
export const YEAR_ACKS = ['calcDiffers'];
const FIGURE_ACKS = ['calcDiffers', 'openingRate'];

/**
 * The inputs that, if changed, make a person's acknowledgment stale: the calculation inputs; for FIGURE_ACKS, also the
 * file's own figures it answered; for YEAR_ACKS, also the year it was made for. Acceptance of Orthic Flow's
 * calculation keeps calcInputsKey.
 */
export function ackInputsKey(a, key, fyStartYear) {
  if (!FIGURE_ACKS.includes(key)) return calcInputsKey(a);
  return JSON.stringify([YEAR_ACKS.includes(key) ? fyStartYear ?? null : null, calcInputsKey(a),
    (a.sourceFigures || []).map((f) => [f.kind, f.origin ?? null, f.column ?? null, f.value ?? null])]);
}

/**
 * Balances carried forward from the books at the start of a financial year, or null when none are
 * recorded. Opening WDV and accumulated depreciation are kept apart from cost; when only one is
 * recorded the other is derived from cost and labelled as derived. Returns { problem } if unusable.
 */
export function carriedOpening(a) {
  const set = (v) => v !== null && v !== undefined && v !== '';
  if (!set(a.openingAsAt) && !set(a.openingWdv) && !set(a.openingAccDep)) return null;
  const problems = openingBalanceProblems(a);
  if (problems.length) return { problem: problems[0].message };
  const wdv = set(a.openingWdv) ? a.openingWdv : round2(a.cost - a.openingAccDep);
  const acc = set(a.openingAccDep) ? a.openingAccDep : round2(a.cost - a.openingWdv);
  return { asAt: a.openingAsAt, fyStartYear: Number(a.openingAsAt.slice(0, 4)), wdv, acc,
    wdvDerived: !set(a.openingWdv), accDerived: !set(a.openingAccDep), source: a.openingSource || '' };
}

/**
 * Companies Act, 2013 (Schedule II) depreciation for ONE asset and ONE financial year.
 * Without carried-forward balances, the year-by-year schedule is rebuilt from the put-to-use date so
 * the opening carrying amount is derived, not assumed. With them, the schedule starts from the
 * recorded opening WDV at that date and earlier years are not computed.
 * Methods: SLM (cost − residual over the useful life), SLM_RATE (a fixed rate on cost each year until
 * residual value is reached) and WDV (a fixed rate on the opening carrying amount). A recorded rate
 * (rateOverride) replaces the derived rate for SLM_RATE and WDV.
 */
// Every field of a record the books calculation reads. The result is kept per record and year and worked out again
// only when one of these changes, so every screen, check and export reads the same result without recomputing it.
const BOOK_FIELDS = ['id', 'category', 'cost', 'residualValue', 'usefulLifeYears', 'method', 'acquisitionDate', 'putToUseDate', 'status', 'disposalDate',
  'disposalChargeTo', 'rateOverride', 'rateSource', 'openingAsAt', 'openingWdv', 'openingAccDep', 'openingSource'];
const booksCache = new WeakMap();
const deepFreeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); } return o; };

/** The books (Companies Act) calculation for a record and year; the same frozen result for the same inputs. */
export function companiesActCalc(a, fyStartYear) {
  if (!a || typeof a !== 'object') return computeCompaniesAct(a, fyStartYear);
  const key = `${fyStartYear}|${JSON.stringify(BOOK_FIELDS.map((f) => a[f] ?? null))}`;
  let m = booksCache.get(a);
  if (!m) booksCache.set(a, (m = new Map()));
  if (!m.has(key)) { if (m.size > 8) m.clear(); m.set(key, deepFreeze(computeCompaniesAct(a, fyStartYear))); }
  return m.get(key);
}

function computeCompaniesAct(a, fyStartYear) {
  const fy = financialYear(fyStartYear);
  const cat = categoryById(a.category);
  const r = {
    act: 'companies', basisLabel: 'Companies Act, 2013 — Schedule II (books)', fy, assetId: a.id,
    status: 'computed', message: '', method: a.method || null, inputs: [], assumptions: [], warnings: [],
    schedule: [], period: null, opening: null, depreciation: 0, closing: null, rate: null, annual: null,
    useDate: null, lifeYears: null, lifeEnd: null, residual: null, caReview: [], openingBasis: 'rebuilt', carried: null, rateBasis: null,
  };
  const blocked = (msg) => Object.assign(r, { status: 'blocked', message: msg });

  if (!cat) return blocked('Category is missing or unsupported, so no Schedule II rule can be selected.');
  if (cat.companiesAct.depreciable === false) return Object.assign(r, { status: 'not_depreciable', message: cat.companiesAct.reason, depreciation: 0 });
  if (cat.companiesAct.depreciable === null) return Object.assign(r, { status: 'unsupported', message: cat.companiesAct.reason });
  if (!(a.cost > 0)) return blocked('Acquisition cost is missing or not positive.');
  if (!a.acquisitionDate) return blocked('Acquisition date is missing.');
  if (!['SLM', 'SLM_RATE', 'WDV'].includes(a.method)) return blocked('Depreciation method (SLM, SLM at a fixed rate, or WDV) is not set.');
  if (a.status === 'under_installation') {
    return Object.assign(r, { status: 'not_started', message: 'Asset is under installation (capital work-in-progress); depreciation starts only when it is available for use.' });
  }
  const hasRate = a.rateOverride !== null && a.rateOverride !== undefined && a.rateOverride !== '';
  const rateProblem = rateProblems(a)[0];
  if (rateProblem) return blocked(rateProblem.message);
  const carried = carriedOpening(a);
  if (carried?.problem) return blocked(`Carried-forward balances cannot be used: ${carried.problem}`);
  if (carried && fyStartYear < carried.fyStartYear) {
    return blocked(`Balances are carried forward from ${formatDate(carried.asAt)}. ${fy.label} is earlier, and the prototype does not rebuild years before the carried-forward balances.`);
  }

  const useDate = a.putToUseDate || a.acquisitionDate;
  r.inputs.push({ label: 'Acquisition cost', value: a.cost, kind: 'amount', source: 'Register' });
  r.inputs.push({ label: 'Available-for-use date', value: useDate, kind: 'date', source: a.putToUseDate ? 'Register (put-to-use date)' : 'Assumed = acquisition date (put-to-use date missing)' });
  if (!a.putToUseDate) r.warnings.push('Put-to-use date is missing; depreciation is assumed to start on the acquisition date.');

  const life = a.usefulLifeYears || cat.companiesAct.lifeYears;
  r.inputs.push({ label: 'Useful life', value: `${life} years`, kind: 'text', source: a.usefulLifeYears ? (a.usefulLifeYears === cat.companiesAct.lifeYears ? 'Register (matches Schedule II)' : 'Register (differs from Schedule II)') : `Schedule II default (${cat.companiesAct.ref})` });
  if (a.usefulLifeYears && a.usefulLifeYears !== cat.companiesAct.lifeYears) {
    r.warnings.push(`Useful life of ${a.usefulLifeYears} years differs from the Schedule II indicative ${cat.companiesAct.lifeYears} years. Under Schedule II, Part A, para 3 the justification is disclosed, and companies outside the prescribed accounting standards may not use a longer life.`);
  }

  const residual = a.residualValue ?? round2(a.cost * DEFAULT_RESIDUAL_PCT);
  r.inputs.push({ label: 'Residual value', value: residual, kind: 'amount', source: a.residualValue != null ? 'Register' : 'Default: 5% of cost (Schedule II ceiling used as the default)' });
  if (residual >= a.cost) return blocked('Residual value is not lower than cost.');
  if (a.method === 'WDV' && residual <= 0 && !hasRate) return blocked('A WDV rate cannot be derived from a nil residual value. Enter a residual value, record a rate, or use SLM.');

  const pct = (x) => `${(x * 100).toFixed(4)}%`;
  r.inputs.push({ label: 'Method', value: BOOK_METHODS[a.method], kind: 'text', source: 'Register' });
  if (a.method === 'SLM') {
    r.annual = round2((a.cost - residual) / life);
    r.inputs.push({ label: 'Annual SLM charge', value: r.annual, kind: 'amount', source: `(Cost − residual) ÷ ${life}` });
  } else {
    r.rate = hasRate ? a.rateOverride : a.method === 'WDV' ? wdvRate(a.cost, residual, life) : (a.cost - residual) / a.cost / life;
    r.rateBasis = hasRate ? 'recorded' : 'derived';
    r.inputs.push({ label: a.method === 'WDV' ? 'WDV rate' : 'Rate on cost', value: pct(r.rate), kind: 'text',
      source: hasRate ? `Recorded on the register${a.rateSource ? ` (${a.rateSource})` : ''}; used as recorded`
        : a.method === 'WDV' ? `1 − (residual ÷ cost)^(1/${life}), used unrounded` : `(Cost − residual) ÷ cost ÷ ${life}, used unrounded` });
    if (hasRate) r.warnings.push(`The rate of ${pct(r.rate)} a year is recorded on the register${a.rateSource ? ` (${a.rateSource})` : ''}, not derived from the useful life and residual value.`);
    if (a.method === 'SLM_RATE') r.annual = round2(a.cost * r.rate);
  }

  const lifeEnd = addDays(addYears(useDate, life), -1);
  // In the year of sale the charge runs to the sale date, or, where a person chose to follow a working that does not
  // charge the day of sale (days = sale date − start), to the day before it.
  const disposal = a.status === 'disposed' && a.disposalDate ? (a.disposalChargeTo === 'day_before' ? addDays(a.disposalDate, -1) : a.disposalDate) : null;
  Object.assign(r, { useDate, lifeYears: life, lifeEnd, residual });
  r.caReview = booksReviewPoints(a, { method: a.method, lifeDefaulted: !a.usefulLifeYears, residualDefaulted: a.residualValue == null, useDateAssumed: !a.putToUseDate, disposal, carried, rateRecorded: hasRate });
  if (a.status === 'disposed' && !a.disposalDate) return blocked('Asset is marked disposed but has no disposal date.');

  if (carried) {
    r.openingBasis = 'carried';
    r.carried = carried;
    r.inputs.push({ label: `Opening WDV at ${formatDate(carried.asAt)}`, value: carried.wdv, kind: 'amount',
      source: carried.wdvDerived ? 'Derived: cost − recorded accumulated depreciation' : `Carried forward from the books${carried.source ? ` (${carried.source})` : ''}` });
    r.inputs.push({ label: `Accumulated depreciation at ${formatDate(carried.asAt)}`, value: carried.acc, kind: 'amount',
      source: carried.accDerived ? 'Derived: cost − recorded opening WDV' : `Carried forward from the books${carried.source ? ` (${carried.source})` : ''}` });
    if (carried.wdv < residual) r.warnings.push(`The carried-forward WDV ${formatINR(carried.wdv)} is already below the residual value ${formatINR(residual)}; no further depreciation is charged.`);
  }

  r.assumptions.push('Depreciation is charged pro rata by days from the available-for-use date (days used ÷ days in the financial year).');
  r.assumptions.push('Each year\'s charge is rounded to the paisa and the rounded figure is carried forward.');
  r.assumptions.push(carried
    ? `The opening carrying amount is the WDV carried forward from the books at ${formatDate(carried.asAt)}; the prototype does not rebuild it. Years before that date are not computed.`
    : 'The opening carrying amount is rebuilt by this prototype from the register; it is not taken from the books. Impairment, revaluation and changes in estimate are not reflected.');
  if (a.method === 'SLM_RATE') r.assumptions.push('Each year\'s charge is the rate × cost, limited so the carrying amount does not fall below residual value. There is no separate end-of-life step: the charge stops when residual value is reached.');
  else r.assumptions.push(`In the year the useful life ends (${formatDate(lifeEnd)}), the remaining amount above residual value is charged so the carrying amount equals residual value.`);
  if (disposal) r.assumptions.push(a.disposalChargeTo === 'day_before'
    ? 'In the year of disposal, depreciation is charged up to the day before the disposal date, as a person chose to follow the working\'s day count. Profit or loss on disposal is not computed.'
    : 'In the year of disposal, depreciation is charged up to and including the disposal date. Profit or loss on disposal is not computed.');

  if (useDate > fy.end) {
    return Object.assign(r, { status: 'not_started', message: `Asset was put to use on ${formatDate(useDate)}, after ${fy.label}.`, opening: null, closing: null });
  }

  let carrying = carried ? carried.wdv : a.cost;
  const firstYear = carried ? Math.max(carried.fyStartYear, fyStartYearOf(useDate)) : fyStartYearOf(useDate);
  let charged = 0;
  for (let y = firstYear; y <= fyStartYear; y++) {
    const F = financialYear(y);
    const start = maxDate(F.start, useDate);
    let end = a.method === 'SLM_RATE' ? F.end : minDate(F.end, lifeEnd);
    if (disposal) end = minDate(end, disposal);
    const opening = carrying;
    const row = { fy: F.label, start, end, days: 0, fyDays: F.days, opening, charge: 0, closing: opening, note: '', carried: !!carried && y === carried.fyStartYear };
    const headroom = round2(Math.max(0, opening - residual));
    if (disposal && disposal < F.start) {
      row.note = 'Disposed in an earlier year.';
    } else if (start > end) {
      row.note = 'Useful life already ended.';
    } else if (a.method === 'SLM_RATE' && headroom === 0) {
      row.days = daysInclusive(start, end);
      row.note = 'Already at residual value; nothing further is charged.';
    } else {
      row.days = daysInclusive(start, end);
      const fraction = row.days / F.days;
      let charge = a.method === 'SLM' ? round2(r.annual * fraction)
        : a.method === 'SLM_RATE' ? round2(a.cost * r.rate * fraction)
        : round2(opening * r.rate * fraction);
      if (a.method !== 'SLM_RATE' && end === lifeEnd) { charge = headroom; row.note = 'Final year of useful life: written down to residual value.'; }
      if (charge > headroom) { charge = headroom; if (!row.note) row.note = 'Limited so the carrying amount does not fall below residual value.'; }
      charge = Math.max(0, charge);
      row.charge = charge;
      row.closing = round2(opening - charge);
      if (row.days < F.days && !row.note) row.note = `Part year: ${row.days} of ${F.days} days.`;
      if (disposal && end === disposal) row.note = `Disposed on ${formatDate(disposal)}; charged to that date.`;
    }
    if (row.carried) row.note = `Opening carried forward from the books at ${formatDate(carried.asAt)}.${row.note ? ` ${row.note}` : ''}`;
    carrying = row.closing;
    charged = round2(charged + row.charge);
    r.schedule.push(row);
  }

  const last = r.schedule[r.schedule.length - 1];
  r.period = last.days ? { start: last.start, end: last.end, days: last.days, fyDays: last.fyDays } : null;
  r.opening = last.opening;
  r.depreciation = last.charge;
  r.closing = last.closing;
  // Accumulated depreciation is carried apart from cost when balances were carried forward.
  r.accumulatedClosing = carried ? round2(carried.acc + charged) : round2(a.cost - last.closing);
  r.remainingDepreciable = round2(Math.max(0, last.closing - residual));
  if (disposal && disposal < fy.start) Object.assign(r, { status: 'disposed', message: `Disposed on ${formatDate(disposal)}, before ${fy.label}.` });
  else if (!last.days && !last.note.includes('residual')) r.message = 'Useful life ended before this year; no depreciation is charged.';
  return r;
}

/**
 * Conventions a books result relied on that a Chartered Accountant should confirm. These describe
 * what the code does; listing them does not make them correct.
 */
export function booksReviewPoints(a, { method, lifeDefaulted, residualDefaulted, useDateAssumed, disposal, carried = null, rateRecorded = false }) {
  const out = [
    'Pro rata by days from the available-for-use date, divided by the days in the financial year (366 in a leap year).',
    'Each year\'s charge is rounded to the paisa and the rounded closing amount is carried forward.',
    method === 'SLM_RATE' ? 'The charge stops when the carrying amount reaches residual value; there is no separate final-year step at the end of the useful life.'
      : 'The final year of useful life charges whatever remains above residual value.',
    carried ? `The opening WDV at ${formatDate(carried.asAt)} is taken as carried forward from the books${carried.wdvDerived ? ' (derived as cost − the recorded accumulated depreciation)' : ''}; the prototype does not check how it was arrived at.`
      : 'The opening carrying amount is rebuilt from the register as if the current useful life, residual value and method had applied from first use. A change in estimate is not applied prospectively.',
  ];
  if (method === 'SLM') out.push('The annual SLM charge is rounded to the paisa before the part-year fraction is applied.');
  if (method === 'SLM_RATE') out.push(rateRecorded ? 'The rate on cost is the rate recorded on the register, used exactly as recorded (not re-derived from the useful life).' : 'The rate on cost is derived as (cost − residual) ÷ cost ÷ useful life and used unrounded.');
  if (method === 'WDV') out.push(rateRecorded ? 'The WDV rate is the rate recorded on the register, used exactly as recorded.' : 'The WDV rate is derived as 1 − (residual ÷ cost)^(1/life) and used unrounded.');
  if (lifeDefaulted) out.push('Useful life is the category default transcribed from Schedule II for this prototype, not a life the company has assessed.');
  if (residualDefaulted) out.push('Residual value defaults to 5% of cost because none is recorded. Enter 0 on the record if the company expects nil residual value.');
  if (useDateAssumed) out.push('Depreciation starts on the purchase date because no put-to-use date is recorded.');
  if (disposal) out.push('In the year of disposal, depreciation runs up to and including the disposal date.');
  return out;
}

/** Days put to use (inclusive, to 31 March) below which an addition gets half the block rate. */
export const TAX_FULL_RATE_DAYS = 180;

/** The last put-to-use date in the year that still gets the full block rate on this prototype's count. */
export function taxFullRateCutoff(fyStartYear) {
  return addDays(financialYear(fyStartYear).end, -(TAX_FULL_RATE_DAYS - 1));
}

/**
 * The income-tax actual cost of one asset, with its working.
 *
 * Income-tax Act, 2025, s.39(1)(b): actual cost is reduced by "goods and services tax paid in respect
 * of which credit of input tax has been claimed and allowed under the relevant law". The prototype
 * deducts GST only when a person has recorded BOTH the GST amount inside the recorded cost and that
 * its credit was claimed and allowed. Anything less leaves the recorded cost unchanged and says why;
 * an unknown credit status is never treated as claimed.
 * Returns { cost, recordedCost, itcDeducted, basis, state } where state is
 * 'none' | 'deducted' | 'not_claimed' | 'unknown' | 'amount_missing' | 'invalid'.
 */
export function taxActualCost(a) {
  const recordedCost = a.cost;
  const gst = a.gstInCost;
  const keep = (state, basis) => ({ cost: recordedCost, recordedCost, itcDeducted: 0, state, basis });
  const hasGst = typeof gst === 'number' && Number.isFinite(gst) && gst > 0;
  if (gst != null && (typeof gst !== 'number' || !Number.isFinite(gst) || gst < 0 || gst >= recordedCost)) {
    return keep('invalid', 'Recorded cost used: the GST amount recorded in cost is not valid.');
  }
  if (a.itcStatus === 'claimed_allowed') {
    if (!hasGst) return keep('amount_missing', 'Recorded cost used: input tax credit is recorded as claimed, but the GST amount in cost is not recorded.');
    const cost = round2(recordedCost - gst);
    return { cost, recordedCost, itcDeducted: round2(gst), state: 'deducted',
      basis: 'Recorded cost less GST whose input tax credit was claimed and allowed (Income-tax Act, 2025, s.39(1)(b)).' };
  }
  if (!hasGst) return keep('none', 'Recorded cost: no GST is recorded as included in it.');
  if (a.itcStatus === 'not_claimed') return keep('not_claimed', 'Recorded cost, including GST on which no input tax credit was claimed.');
  return keep('unknown', 'Recorded cost, including GST: whether its input tax credit was claimed and allowed is not recorded.');
}

/**
 * Everything a block's result depends on. A person's review of the block is out of date once
 * this changes, so it can never silently carry over to different figures.
 */
export function taxBlockKey(b) {
  return JSON.stringify([b.block, b.rate, b.openingSupplied ? b.opening : null,
    b.additionsFull.map((x) => [x.assetId, x.cost, x.useDate]), b.additionsHalf.map((x) => [x.assetId, x.cost, x.useDate]),
    b.deletions.map((x) => [x.assetId, x.proceeds, x.date]), b.depreciation, b.closing,
    ...(b.additional && (b.additional.allowed.length || b.additional.pending.length || b.additional.ineligible.length)
      ? [['additional', b.additional.allowed.map((x) => [x.assetId, x.year, x.rate, x.actualCost, x.amount]),
        b.additional.pending.map((x) => [x.assetId, x.reason]), b.additional.ineligible.map((x) => [x.assetId, x.reason])]]
      : [])]);
}

/** First tax year under the Income-tax Act, 2025, whose s.33(8)-(9) text this prototype implements. */
export const ADDL_FIRST_YEAR = 2026;
export const ADDL_FULL_RATE = 0.20;
export const ADDL_HALF_RATE = 0.10;

/**
 * Additional depreciation for ONE asset in ONE tax year (Income-tax Act, 2025, s.33(8)-(9)).
 *
 * s.33(9): (a) 20% of actual cost in the tax year when the new machinery or plant is acquired and put
 * to use; (b) 10% if it is acquired and put to use for less than 180 days in that year, and 10% "in the
 * immediately succeeding tax year". Granted only when a person has recorded that the asset meets
 * s.33(8)(b)-(d) AND that the business qualifies for the year (s.33(8)(a), and a regime that does not
 * compute income without s.33(8): ss.202, 205). Unknown facts hold it; nothing is assumed.
 * Rules the text leaves open are isolated as 'pending' with the reason, never guessed.
 *
 * Returns null when the asset is outside the s.33(9) window for this year, else
 * { kind: 'allowed' | 'pending' | 'ineligible', assetId, name, reason?, year?, rate?, actualCost?, amount?, working? }.
 */
export function additionalDepreciationFor(a, fyStartYear, taxpayerStatus) {
  const cat = categoryById(a.category);
  if (!cat?.incomeTax?.depreciable || fyStartYear < ADDL_FIRST_YEAR) return null;
  if (a.status === 'under_installation' || !(a.cost > 0) || !a.acquisitionDate) return null;
  const useDate = a.putToUseDate || a.acquisitionDate;
  const useYear = fyStartYearOf(useDate);
  const daysFirst = daysInclusive(useDate, financialYear(useYear).end);
  const halfFirst = daysFirst < TAX_FULL_RATE_DAYS;
  let year;
  if (useYear === fyStartYear) year = 'first';
  else if (useYear === fyStartYear - 1 && halfFirst) year = 'second';
  else return null;

  const base = { assetId: a.id, name: a.name };
  const out = (kind, reason) => ({ ...base, kind, year, reason });
  const possible = cat.incomeTax.additionalDep?.possible === true;
  if (!possible) return a.addlDepAsset === 'qualifies' ? out('ineligible', cat.incomeTax.additionalDep?.reason || 'This category is not new machinery or plant.') : null;
  if (a.addlDepAsset === 'not_qualifying') return out('ineligible', 'Recorded as not meeting s.33(8)(b)–(d) (for example, not new, used by someone else before, installed in an office or home, or wholly written off).');
  if (taxpayerStatus === 'not_eligible') return out('ineligible', `The business is recorded as not eligible for ${financialYear(fyStartYear).label} (s.33(8)(a), or a tax regime that computes income without s.33(8)).`);
  if (!a.addlDepAsset) return out('pending', 'Whether the asset meets s.33(8)(b)–(d) is not recorded.');
  if (taxpayerStatus !== 'eligible') return out('pending', `Whether the business qualifies for ${financialYear(fyStartYear).label} (s.33(8)(a) and its tax regime) is not recorded.`);
  if (!a.putToUseDate) return out('pending', 'The put-to-use date is not recorded; s.33(9) depends on the date the asset was first put to use.');
  if (fyStartYearOf(a.acquisitionDate) !== useYear) {
    return out('pending', `Acquired in ${financialYear(fyStartYearOf(a.acquisitionDate)).label} but first put to use in ${financialYear(useYear).label}. s.33(9) refers to the tax year in which it is acquired and put to use; CA to confirm the treatment.`);
  }
  if (year === 'second' && useYear < ADDL_FIRST_YEAR) {
    return out('pending', `The first year (${financialYear(useYear).label}) fell under the Income-tax Act, 1961. Whether the remaining 10% is allowed in ${financialYear(fyStartYear).label}, and under which Act, is not computed; CA to confirm.`);
  }
  if (a.status === 'disposed' && a.disposalDate && a.disposalDate <= financialYear(fyStartYear).end) {
    return out('pending', `Disposed on ${formatDate(a.disposalDate)}. Whether additional depreciation is allowed for a year in which, or after which, the asset is disposed of is not settled here; CA to confirm.`);
  }
  const ac = taxActualCost(a);
  if (['unknown', 'amount_missing', 'invalid'].includes(ac.state)) {
    return out('pending', `The actual cost is not settled: ${ac.basis}`);
  }
  const rate = year === 'second' || halfFirst ? ADDL_HALF_RATE : ADDL_FULL_RATE;
  const amount = round2(ac.cost * rate);
  const clause = year === 'second' ? 's.33(9)(b), balance in the immediately succeeding tax year'
    : halfFirst ? `s.33(9)(b), put to use for ${daysFirst} days (under ${TAX_FULL_RATE_DAYS})` : `s.33(9)(a), put to use for ${daysFirst} days`;
  return { ...base, kind: 'allowed', year, rate, actualCost: ac.cost, amount, useDate,
    working: `${(rate * 100).toFixed(0)}% × actual cost ${formatINR(ac.cost)} = ${formatINR(amount)} (${clause})`,
    costBasis: ac.basis, secondYearDue: year === 'first' && halfFirst ? round2(ac.cost * ADDL_HALF_RATE) : 0 };
}

/**
 * Income-tax depreciation for ONE financial year, computed per BLOCK of assets (WDV), never
 * per asset. Opening block WDV must be supplied from the previous tax computation; this
 * prototype does not derive it from the register.
 *   openingWdv: { [blockName]: number }  (missing = not supplied)
 *   blockRemains: { [blockName]: boolean }  a person's answer, for a block that may have ceased, to whether any asset
 *     remains in it at the year end (true = the block continues, false = it has ceased; anything else = not answered)
 */
export function incomeTaxCalc(assets, fyStartYear, openingWdv = {}, { additionalTaxpayer, blockRemains = {} } = {}) {
  const fy = financialYear(fyStartYear);
  const blocks = new Map();
  const excluded = [];
  const getBlock = (name, rate) => {
    if (!blocks.has(name)) {
      blocks.set(name, { block: name, rate, additionsFull: [], additionsHalf: [], deletions: [], warnings: [], notes: [] });
    }
    return blocks.get(name);
  };

  for (const a of assets) {
    const cat = categoryById(a.category);
    if (!cat) { excluded.push({ assetId: a.id, reason: 'Category missing or unsupported.' }); continue; }
    if (!cat.incomeTax.depreciable) { excluded.push({ assetId: a.id, reason: cat.incomeTax.reason }); continue; }
    const b = getBlock(cat.incomeTax.block, cat.incomeTax.rate);
    // Known to be in the block at the year end: acquired by then, not under installation, not disposed of by then (date parts only).
    const disposedOn = a.status === 'disposed' ? a.disposalDate?.slice(0, 10) : undefined;
    if (a.acquisitionDate?.slice(0, 10) <= fy.end && a.status !== 'under_installation' && !(a.status === 'disposed' && !(disposedOn > fy.end))) b.heldAtEnd = true;
    if (disposedOn >= fy.start && disposedOn <= fy.end) (b.disposedInYear ??= []).push(a.id);
    if (!(a.cost > 0) || !a.acquisitionDate) { excluded.push({ assetId: a.id, reason: 'Cost or acquisition date missing.' }); continue; }
    if (a.status === 'under_installation') {
      excluded.push({ assetId: a.id, reason: 'Not put to use; excluded from this year. CA to confirm whether its cost enters the block.' });
      continue;
    }
    const useDate = a.putToUseDate || a.acquisitionDate;
    if (useDate >= fy.start && useDate <= fy.end) {
      const days = daysInclusive(useDate, fy.end);
      const ac = taxActualCost(a);
      const item = { assetId: a.id, name: a.name, cost: ac.cost, recordedCost: ac.recordedCost, itcDeducted: ac.itcDeducted,
        costState: ac.state, costBasis: ac.basis, useDate, days, useDateAssumed: !a.putToUseDate };
      if (ac.state === 'unknown') b.warnings.push(`${a.id}: cost includes GST of ${formatINR(a.gstInCost)}, but whether its input tax credit was claimed and allowed is not recorded. The GST is kept in the actual cost until a person records it, so depreciation may be overstated.`);
      if (ac.state === 'amount_missing') b.warnings.push(`${a.id}: input tax credit is recorded as claimed, but the GST amount in cost is not recorded, so nothing was deducted from the actual cost.`);
      if (ac.state === 'invalid') b.warnings.push(`${a.id}: the GST amount recorded in cost is not valid; the recorded cost was used.`);
      if (ac.state === 'deducted' && fyStartYear < 2026) b.warnings.push(`${a.id}: GST credit was deducted from the actual cost using the Income-tax Act, 2025 rule; ${fy.label} falls under the Income-tax Act, 1961, whose equivalent rule this prototype has not verified. CA to confirm.`);
      if (!a.putToUseDate) b.warnings.push(`${a.id}: put-to-use date missing; acquisition date used for the 180-day test.`);
      if (days >= 178 && days <= 181) b.warnings.push(`${a.id}: used for ${days} days, close to the 180-day threshold. Confirm the day-count convention.`);
      (days < TAX_FULL_RATE_DAYS ? b.additionsHalf : b.additionsFull).push(item);
    }
    if (a.status === 'disposed' && a.disposalDate && a.disposalDate >= fy.start && a.disposalDate <= fy.end) {
      const known = typeof a.disposalProceeds === 'number' && Number.isFinite(a.disposalProceeds);
      b.deletions.push({ assetId: a.id, name: a.name, proceeds: known ? a.disposalProceeds : null, proceedsKnown: known, date: a.disposalDate });
    }
  }
  for (const name of Object.keys(openingWdv)) {
    if (!blocks.has(name)) {
      const cat = [...new Set(assets.map((x) => categoryById(x.category)))].find((c) => c?.incomeTax.block === name);
      if (cat) getBlock(name, cat.incomeTax.rate);
    }
  }

  const sum = (xs, k) => round2(xs.reduce((s, x) => s + x[k], 0));
  for (const b of blocks.values()) {
    b.openingSupplied = typeof openingWdv[b.block] === 'number' && Number.isFinite(openingWdv[b.block]);
    b.opening = b.openingSupplied ? openingWdv[b.block] : null;
    b.sumFull = sum(b.additionsFull, 'cost');
    b.sumHalf = sum(b.additionsHalf, 'cost');
    // A missing input is never treated as zero: the block is listed but not computed until it is
    // recorded. A recorded 0 (a new block, or an asset scrapped for nothing) is a real value.
    b.missingInputs = [];
    if (!b.openingSupplied) b.missingInputs.push({ kind: 'opening', message: `Opening WDV of this block at ${formatDate(fy.start)} is not supplied. Enter it from last year's tax computation, or 0 if the block starts this year.` });
    for (const d of b.deletions.filter((x) => !x.proceedsKnown)) {
      b.missingInputs.push({ kind: 'proceeds', assetId: d.assetId, message: `${d.assetId} was disposed of on ${formatDate(d.date)} without recorded proceeds. Record them, or 0 if it was scrapped for nothing.` });
    }
    b.sumDeletions = b.deletions.every((x) => x.proceedsKnown) ? sum(b.deletions, 'proceeds') : null;
    if (b.missingInputs.length) {
      b.status = 'incomplete';
      b.message = `Not computed: ${b.missingInputs.map((m) => m.message).join(' ')}`;
      b.depreciationFull = null; b.depreciationHalf = null; b.depreciation = null; b.closing = null;
      b.baseFull = null; b.baseHalf = null;
      continue;
    }
    const base = round2(b.opening + b.sumFull - b.sumDeletions);
    if (base >= 0) {
      b.baseFull = base;
      b.baseHalf = b.sumHalf;
    } else {
      b.baseFull = 0;
      b.baseHalf = round2(b.sumHalf + base);
      b.notes.push('Deductions exceed the opening WDV and full-year additions; the excess reduces the half-rate additions.');
    }
    if (b.baseHalf < 0) {
      b.status = 'unsupported';
      b.message = 'Sale proceeds exceed the whole block. The block may cease or give rise to a capital gain (s.50, 1961 Act); this prototype does not compute that.';
      b.depreciationFull = 0; b.depreciationHalf = 0; b.depreciation = 0;
      b.closing = 0;
      continue;
    }
    // No asset of the block in this computation is known to be held at the year end, and a balance is left. If nothing else
    // is in the block it has ceased: no depreciation, and the balance falls under the capital-gains provision. The opening
    // WDV may cover assets not in the register, so that is a fact for a person (blockRemains); until it is recorded the
    // block waits on it like any missing input.
    if (b.disposedInYear && !b.heldAtEnd && b.baseFull + b.baseHalf > 0) {
      const law = ruleSetFor('income_tax', fyStartYear);
      const refs = ({ 'Income-tax Act, 1961': ['s.32(1)(ii)', 's.50'], 'Income-tax Act, 2025': ['s.33(1), (3)(a)', 's.74'] }[law?.act] || [])
        .filter((ref) => law.provisions.some((p) => p.ref === ref && p.status === 'checked'));
      const cite = refs.length ? `${law.act}, ${refs.join(' and ')}` : 'provision to be confirmed';
      const left = formatINR(round2(b.baseFull + b.baseHalf));
      const answer = blockRemains[b.block];
      if (answer === false) {
        b.status = 'computed';
        b.depreciationFull = 0; b.depreciationHalf = 0; b.depreciation = 0; b.closing = 0;
        b.ceasedBalance = round2(b.baseFull + b.baseHalf);
        b.notes.push(`A person recorded that no asset remains in the block at ${formatDate(fy.end)}: the block has ceased, so no depreciation is allowed and nothing is carried forward. The balance of ${left} falls under the capital-gains provision (${cite}); that capital loss is not computed here.`);
        continue;
      }
      if (answer === true) {
        b.notes.push(`No asset of the block in this computation is held at ${formatDate(fy.end)}, but a person recorded that other assets remain in the block, so it continues and depreciation is computed on the balance.`);
      } else {
        const unused = b.disposedInYear.filter((id) => !b.deletions.some((d) => d.assetId === id));
        const message = `The block may have ceased: no asset of it in this computation is known to be held at ${formatDate(fy.end)} (each one was disposed of by then, has no acquisition date, or is not yet put to use; records left out of the computation are not counted), and ${left} is left in it${unused.length ? ` (the proceeds of ${unused.join(', ')}, disposed of in the year but left out of this computation, are not deducted)` : ' after the proceeds'}. If no other asset remains in the block, no depreciation is allowed and that balance falls under the capital-gains provision instead (${cite}). The opening WDV may include assets not in the register, so depreciation is not computed until a person confirms whether any remain in the block.`;
        b.missingInputs.push({ kind: 'block_ceased', message });
        b.status = 'incomplete';
        b.message = `Not computed: ${message}`;
        b.depreciationFull = null; b.depreciationHalf = null; b.depreciation = null; b.closing = null;
        continue;
      }
    }
    b.status = 'computed';
    b.depreciationFull = round2(b.baseFull * b.rate);
    b.depreciationHalf = round2(b.baseHalf * b.rate / 2);
    b.depreciation = round2(b.depreciationFull + b.depreciationHalf);
    b.closing = round2(b.baseFull + b.baseHalf - b.depreciation);
  }

  // Additional depreciation (s.33(8)-(9)) is computed apart from the block's ordinary depreciation
  // (s.33(3)), on each asset's actual cost, so it is never counted twice. Ordinary figures are untouched.
  if (fyStartYear >= ADDL_FIRST_YEAR) {
    for (const a of assets) {
      const x = additionalDepreciationFor(a, fyStartYear, additionalTaxpayer);
      if (!x) continue;
      const b = blocks.get(categoryById(a.category).incomeTax.block);
      if (!b) continue;
      b.additional ??= { allowed: [], pending: [], ineligible: [], total: 0 };
      if (x.kind === 'allowed' && b.status !== 'computed') {
        b.additional.pending.push({ ...x, kind: 'pending', reason: 'The block itself is not computed, so its additional depreciation is held.' });
      } else b.additional[x.kind].push(x);
    }
    for (const b of blocks.values()) {
      b.additional ??= { allowed: [], pending: [], ineligible: [], total: 0 };
      b.additional.total = round2(b.additional.allowed.reduce((s, x) => s + x.amount, 0));
      b.depreciationWithAdditional = b.status === 'computed' ? round2(b.depreciation + b.additional.total) : null;
      if (b.additional.total > 0) {
        b.closingIfAdditionalReducesWdv = round2(b.closing - b.additional.total);
        b.warnings.push(`Closing WDV is shown before additional depreciation. Whether s.41(1)(c)'s "depreciation actually allowed" includes additional depreciation is not settled here; if it does, the closing WDV would be ${formatINR(b.closingIfAdditionalReducesWdv)}. CA to confirm before carrying it forward.`);
      }
      if (b.additional.pending.length) {
        b.warnings.push(`Additional depreciation (s.33(8)–(9)) is held for ${b.additional.pending.length} asset(s) until the missing facts are recorded or a CA confirms the treatment. Nothing is granted for them.`);
      }
    }
  }

  const assumptions = [
    'Depreciation is computed on each block\'s written-down value, not per asset.',
    'Assets put to use for less than 180 days in the year get half the block rate. Days are counted inclusively from the put-to-use date to 31 March.',
    'Amounts deducted for disposals are the recorded disposal proceeds.',
    'A block is not computed while its opening WDV or any disposal\'s proceeds are missing; a missing value is never treated as ₹0. A recorded 0 is used as 0.',
    'A block with a disposal in the year, a balance left and no asset in this computation known to be held at the year end is not computed until a person records whether other assets remain in it: if they do, it is computed as usual; if not, the block has ceased, with no depreciation and nothing carried forward.',
    'An addition\'s actual cost is its recorded cost, less GST included in it only where a person has recorded that the input tax credit was claimed and allowed (Income-tax Act, 2025, s.39(1)(b)). An unknown credit status deducts nothing and is flagged.',
    fyStartYear >= 2026
      ? 'Rates are those in Appendix I to the Income-tax Rules, 2026 (Rule 25), checked against the Gazette text on 30 October 2026.'
      : 'Rates are those in Appendix I to the Income-tax Rules, 1962, as transcribed; the 1962 text was not available to check them, and they agree with Appendix I to the Income-tax Rules, 2026.',
  ];
  if (fyStartYear >= ADDL_FIRST_YEAR) {
    assumptions.push('Additional depreciation (Income-tax Act, 2025, s.33(8)–(9)) is 20% of actual cost in the year the new machinery or plant is acquired and put to use, or 10% if used for under 180 days that year with 10% in the next year. It is granted only where a person has recorded that the asset meets s.33(8)(b)–(d) and that the business qualifies for the year; it is shown apart from the block\'s ordinary depreciation.');
  }
  const notComputed = [
    fyStartYear >= ADDL_FIRST_YEAR
      ? 'Additional depreciation where the asset was acquired and first put to use in different years, where the first year fell under the 1961 Act, or where the asset was disposed of (each held for a CA), and the s.33(11) limit to available profits'
      : 'Additional depreciation (s.32(1)(iia), 1961 Act)',
    'Effect of concessional tax regimes on depreciation (e.g. s.115BAA)',
    'Short-term capital gain or terminal loss when a block ceases',
    'Assets acquired from related parties, subsidy or grant adjustments, and Explanation 5 cases',
  ];
  const warnings = [];
  if (fyStartYear >= 2026) {
    warnings.push(`${fy.label} falls under the Income-tax Act, 2025 (effective 1 April 2026). This preview still uses the 1961 Act's Appendix I rates and rules; a CA must confirm they carry over.`);
  }
  return { act: 'income_tax', basisLabel: 'Income-tax — block of assets, WDV (tax computation, not books)', fy, blocks: [...blocks.values()], excluded, assumptions, notComputed, warnings };
}
