// Ported from Orthic Flow (engine-only tests).
// Additional depreciation, Income-tax Act, 2025, s.33(8)-(9) (Gazette of India, 21 Aug 2025, Act 30 of 2025):
//   (9)(a) 20% of actual cost in the tax year when new machinery or plant is acquired and put to use;
//   (9)(b) 10% if acquired and put to use for less than 180 days in that year, and 10% in the
//          immediately succeeding tax year.
// Expected figures are worked by hand below. Actual cost is after s.39(1)(b) (GST credit), from the
// previous slice. Ordinary block depreciation (s.33(3)) is 15% for this block and is unchanged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { additionalDepreciationFor, companiesActCalc, incomeTaxCalc, taxBlockKey, ruleSetFor } from "../src/index.js";

const PM = 'Plant and machinery (general rate)';
const TODAY = '2026-10-18';
const machine = (o) => ({ id: 'N-1', name: 'Injection moulder', category: 'plant', status: 'in_use', method: 'SLM', residualValue: null,
  usefulLifeYears: null, cost: 1000000, acquisitionDate: '2026-04-10', putToUseDate: '2026-04-15', addlDepAsset: 'qualifies', ...o });
const calc = (assets, fy, opening = { [PM]: 0 }, additionalTaxpayer = 'eligible') => incomeTaxCalc(assets, fy, opening, { additionalTaxpayer });
const pm = (r) => r.blocks.find((b) => b.block === PM);

test('1. full year, confirmed: 20% × ₹10,00,000 = ₹2,00,000, beside ordinary 15% = ₹1,50,000', () => {
  // 15 Apr 2026 to 31 Mar 2027 inclusive = 351 days (>= 180), so s.33(9)(a).
  const b = pm(calc([machine({})], 2026));
  assert.equal(b.depreciation, 150000, 'ordinary block depreciation unchanged');
  assert.equal(b.additional.allowed.length, 1);
  const x = b.additional.allowed[0];
  assert.deepEqual([x.rate, x.actualCost, x.amount, x.year, x.secondYearDue], [0.2, 1000000, 200000, 'first', 0]);
  assert.match(x.working, /20% × actual cost ₹\s?10,00,000\.00 = ₹\s?2,00,000\.00 \(s\.33\(9\)\(a\), put to use for 351 days\)/);
  assert.equal(b.additional.total, 200000);
  assert.equal(b.depreciationWithAdditional, 350000);
});

test('2. under 180 days: 4 Oct 2026 is 179 days → 10% = ₹1,00,000 now, ₹1,00,000 due next year', () => {
  const b = pm(calc([machine({ acquisitionDate: '2026-10-01', putToUseDate: '2026-10-04' })], 2026));
  assert.equal(b.depreciation, 75000, 'ordinary: 15% ÷ 2 × ₹10,00,000');
  const x = b.additional.allowed[0];
  assert.deepEqual([x.rate, x.amount, x.secondYearDue], [0.1, 100000, 100000]);
  assert.match(x.working, /s\.33\(9\)\(b\), put to use for 179 days \(under 180\)/);
});

test('180-day boundary: 3 Oct 2026 is exactly 180 days → full 20%', () => {
  const x = pm(calc([machine({ acquisitionDate: '2026-10-01', putToUseDate: '2026-10-03' })], 2026)).additional.allowed[0];
  assert.deepEqual([x.rate, x.amount], [0.2, 200000]);
});

test('3. following year: the remaining 10% (₹1,00,000) is allowed in FY 2027-28, and nothing after', () => {
  const a = machine({ acquisitionDate: '2026-10-01', putToUseDate: '2026-10-04' });
  // Opening WDV for 2027-28 supplied as 10,00,000 − 75,000 = 9,25,000; ordinary 15% = 1,38,750.
  const b = pm(calc([a], 2027, { [PM]: 925000 }));
  assert.equal(b.depreciation, 138750);
  assert.equal(b.additionsFull.length + b.additionsHalf.length, 0, 'not an addition in the second year');
  const x = b.additional.allowed[0];
  assert.deepEqual([x.year, x.rate, x.amount], ['second', 0.1, 100000]);
  assert.equal(additionalDepreciationFor(a, 2028, 'eligible'), null, 'no third year');
  // Cap: the two years together are 20% of actual cost, never more.
  assert.equal(pm(calc([a], 2026)).additional.total + b.additional.total, 200000);
  // A full-year asset gets nothing in the following year.
  assert.equal(additionalDepreciationFor(machine({}), 2027, 'eligible'), null);
});

test('5. unknown eligibility holds the benefit and flags it, for the asset and for the business', () => {
  const r1 = pm(calc([machine({ addlDepAsset: null })], 2026));
  assert.deepEqual([r1.additional.total, r1.additional.pending.length], [0, 1]);
  assert.match(r1.additional.pending[0].reason, /s\.33\(8\)\(b\)–\(d\) is not recorded/);
  assert.ok(r1.warnings.some((w) => /held for 1 asset/.test(w)));
  const r2 = pm(calc([machine({})], 2026, { [PM]: 0 }, null));
  assert.equal(r2.additional.total, 0);
  assert.match(r2.additional.pending[0].reason, /business qualifies/);
});

test('7. GST credit claimed and allowed: 20% × (₹11,80,000 − ₹1,80,000) = ₹2,00,000', () => {
  const x = pm(calc([machine({ cost: 1180000, gstInCost: 180000, itcStatus: 'claimed_allowed' })], 2026)).additional.allowed[0];
  assert.deepEqual([x.actualCost, x.amount], [1000000, 200000]);
  assert.match(x.costBasis, /s\.39\(1\)\(b\)/);
});

test('8. GST credit not claimed: 20% × ₹11,80,000 = ₹2,36,000', () => {
  const x = pm(calc([machine({ cost: 1180000, gstInCost: 180000, itcStatus: 'not_claimed' })], 2026)).additional.allowed[0];
  assert.deepEqual([x.actualCost, x.amount], [1180000, 236000]);
});

test('9. GST credit status missing: actual cost is unsettled, so additional depreciation is held', () => {
  const b = pm(calc([machine({ cost: 1180000, gstInCost: 180000, itcStatus: null })], 2026));
  assert.equal(b.additional.total, 0);
  assert.match(b.additional.pending[0].reason, /actual cost is not settled/);
  assert.equal(b.depreciation, 177000, 'ordinary depreciation keeps the previous GST behaviour: 15% × ₹11,80,000');
});

test('10. no double counting: ordinary depreciation and closing WDV are identical with or without the benefit', () => {
  const opening = { [PM]: 500000 };
  const without = pm(calc([machine({ addlDepAsset: null })], 2026, opening));
  const withIt = pm(calc([machine({})], 2026, opening));
  // Ordinary: 15% × (5,00,000 + 10,00,000) = 2,25,000; closing 12,75,000.
  assert.deepEqual([without.depreciation, without.closing], [225000, 1275000]);
  assert.deepEqual([withIt.depreciation, withIt.closing], [225000, 1275000]);
  assert.equal(withIt.depreciationWithAdditional, 425000);
  // The WDV question (s.41(1)(c)) is isolated: the alternative closing figure is shown, not applied.
  assert.equal(withIt.closingIfAdditionalReducesWdv, 1075000);
  assert.ok(withIt.warnings.some((w) => /s\.41\(1\)\(c\)/.test(w) && /CA to confirm/.test(w)));
});

test('11. Companies Act (books) depreciation is unchanged by the eligibility answer', () => {
  for (const v of ['qualifies', 'not_qualifying', null]) {
    const r = companiesActCalc(machine({ addlDepAsset: v }), 2026);
    const base = companiesActCalc(machine({ addlDepAsset: undefined }), 2026);
    assert.deepEqual([r.depreciation, r.closing, r.status], [base.depreciation, base.closing, base.status]);
  }
});

test('14. year boundaries, isolated cases and repeatability', () => {
  // FY 2025-26 is under the 1961 Act: nothing is computed by this rule.
  assert.equal(additionalDepreciationFor(machine({ acquisitionDate: '2025-05-01', putToUseDate: '2025-05-02' }), 2025, 'eligible'), null);
  assert.equal(pm(calc([machine({ acquisitionDate: '2025-05-01', putToUseDate: '2025-05-02' })], 2025)).additional, undefined);
  // Second year after a 1961-Act first year (put to use 10 Oct 2025, 173 days): held, not guessed.
  const t = additionalDepreciationFor(machine({ acquisitionDate: '2025-10-01', putToUseDate: '2025-10-10' }), 2026, 'eligible');
  assert.equal(t.kind, 'pending');
  assert.match(t.reason, /1961/);
  // Acquired in one year, first put to use in the next: held for a CA.
  const split = additionalDepreciationFor(machine({ acquisitionDate: '2026-03-20', putToUseDate: '2026-04-15' }), 2026, 'eligible');
  assert.equal(split.kind, 'pending');
  assert.match(split.reason, /Acquired in FY 2025-26 but first put to use in FY 2026-27/);
  // Disposed in the year: held.
  const sold = additionalDepreciationFor(machine({ status: 'disposed', disposalDate: '2026-12-31', disposalProceeds: 900000 }), 2026, 'eligible');
  assert.equal(sold.kind, 'pending');
  // Same inputs, same result.
  const once = calc([machine({}), machine({ id: 'N-2', acquisitionDate: '2026-10-01', putToUseDate: '2026-10-04' })], 2026);
  const twice = calc([machine({}), machine({ id: 'N-2', acquisitionDate: '2026-10-01', putToUseDate: '2026-10-04' })], 2026);
  assert.deepEqual(once, twice);
  assert.equal(pm(once).additional.total, 300000, '₹2,00,000 + ₹1,00,000');
});

test('15. regression: a block with no eligible assets keeps its previous key and figures', () => {
  // A computer bought in FY 2025-26 (1961 Act year) has no additional-depreciation entry, so its
  // block key is the same shape as before this change and earlier reviews stay valid.
  const old = { id: 'C-1', name: 'Laptop', category: 'computers', status: 'in_use', method: 'SLM', cost: 100000, acquisitionDate: '2025-06-01', putToUseDate: '2025-06-01' };
  const r = incomeTaxCalc([old], 2025, { 'Computers including computer software': 0 });
  const key = JSON.parse(taxBlockKey(r.blocks[0]));
  assert.equal(key.length, 8, 'no additional-depreciation element appended');
  assert.equal(r.blocks[0].depreciation, 40000);
});
