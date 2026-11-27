// Structural rules for two books inputs: balances carried forward from the books, and a recorded
// depreciation rate. They are the single source for both callers: validation reports them as errors
// on the record, and the Companies Act calculation refuses to run while any applies, so it is safe
// when called directly. Rules that depend on today's date or that are about evidence (the basis for a
// rate, the source of the balances) are not calculation-safety rules and stay in validate.js.

import { round2 } from './money.js';

const isSet = (v) => v !== null && v !== undefined && v !== '';
const LABEL = { openingWdv: 'Opening WDV', openingAccDep: 'Opening accumulated depreciation' };
const problem = (field, code, message) => ({ field, code, message });

/**
 * Problems that make carried-forward balances unusable, in the order they are reported.
 * Empty when none are recorded, or when they are usable. A recorded 0 is a value, not a gap.
 */
export function openingBalanceProblems(a) {
  const hasW = isSet(a.openingWdv), hasA = isSet(a.openingAccDep);
  if (!isSet(a.openingAsAt)) {
    return hasW || hasA ? [problem('openingAsAt', 'missing', 'Opening balances are recorded without the date they are at. Record the 1 April they apply from.')] : [];
  }
  const out = [];
  if (!/^\d{4}-04-01$/.test(a.openingAsAt)) out.push(problem('openingAsAt', 'not_fy_start', 'Carried-forward balances must be at the start of a financial year (1 April).'));
  if (!hasW && !hasA) out.push(problem('openingWdv', 'missing', 'A carried-forward date is recorded but no opening WDV or accumulated depreciation.'));
  if (a.acquisitionDate && a.openingAsAt <= a.acquisitionDate) {
    out.push(problem('openingAsAt', 'not_after_acquisition', 'Carried-forward balances must be at a date after the asset was acquired.'));
  }
  const usable = {};
  for (const [k, has] of [['openingWdv', hasW], ['openingAccDep', hasA]]) {
    if (!has) continue;
    const v = a[k];
    if (typeof v !== 'number' || !Number.isFinite(v)) out.push(problem(k, 'not_a_number', `${LABEL[k]} is not an amount.`));
    else if (v < 0) out.push(problem(k, 'negative', `${LABEL[k]} must be zero or more.`));
    else if (a.cost > 0 && v > a.cost + 0.005) out.push(problem(k, 'above_cost', `${LABEL[k]} cannot exceed the cost.`));
    else usable[k] = v;
  }
  if ('openingWdv' in usable && 'openingAccDep' in usable && a.cost > 0 && Math.abs(round2(usable.openingWdv + usable.openingAccDep) - a.cost) > 0.01) {
    out.push(problem('openingWdv', 'inconsistent', `Opening WDV ${usable.openingWdv} + accumulated depreciation ${usable.openingAccDep} does not equal cost ${a.cost}. Record the one taken from the books, or correct the other.`));
  }
  return out;
}

/**
 * Problems that make a recorded rate (a fraction: 0.19 is 19% a year; 0 is a recorded nil rate)
 * unusable. Empty when no rate is recorded. Plain SLM spreads cost − residual over the useful life
 * and has no rate to replace.
 */
export function rateProblems(a) {
  if (!isSet(a.rateOverride)) return [];
  const r = a.rateOverride;
  if (typeof r !== 'number' || !Number.isFinite(r) || r < 0 || r > 1) return [problem('rateOverride', 'invalid', 'The recorded rate must be between 0% and 100% a year.')];
  if (a.method === 'SLM') return [problem('rateOverride', 'not_applicable', 'SLM over the useful life has no rate to replace. Choose "SLM at a fixed rate on cost" (or WDV) to use a recorded rate.')];
  return [];
}
