// Expected values were computed independently (Python, Decimal + datetime; see README
// "How the calculation tests were checked"), and the basic cases by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { companiesActCalc, incomeTaxCalc, wdvRate } from '../src/index.js';

const asset = (o) => ({ id: 'T-1', name: 'Test', category: 'plant', status: 'in_use', residualValue: null, usefulLifeYears: null, ...o });

test('WDV rates derived from life and 5% residual match the published Schedule II rate tables', () => {
  const pct = (life) => Math.round(wdvRate(100, 5, life) * 10000) / 100;
  assert.equal(pct(3), 63.16);
  assert.equal(pct(5), 45.07);
  assert.equal(pct(8), 31.23);
  assert.equal(pct(10), 25.89);
  assert.equal(pct(15), 18.1);
});

test('SLM, full year: (1,20,000 − 6,000) ÷ 5 = 22,800', () => {
  const r = companiesActCalc(asset({ category: 'office_equipment', cost: 120000, method: 'SLM', acquisitionDate: '2025-04-01', putToUseDate: '2025-04-01' }), 2025);
  assert.equal(r.status, 'computed');
  assert.equal(r.annual, 22800);
  assert.equal(r.depreciation, 22800);
  assert.equal(r.closing, 97200);
  assert.equal(r.inputs.find((i) => i.label === 'Residual value').value, 6000);
});

test('SLM, part year: 9,500 × 182/365 = 4,736.99', () => {
  const r = companiesActCalc(asset({ category: 'furniture', cost: 100000, residualValue: 5000, method: 'SLM', acquisitionDate: '2025-10-01', putToUseDate: '2025-10-01' }), 2025);
  assert.equal(r.period.days, 182);
  assert.equal(r.period.fyDays, 365);
  assert.equal(r.depreciation, 4736.99);
});

test('WDV, full year at 45.0720% on 1,00,000 = 45,071.97', () => {
  const r = companiesActCalc(asset({ category: 'office_equipment', cost: 100000, residualValue: 5000, method: 'WDV', acquisitionDate: '2025-04-01', putToUseDate: '2025-04-01' }), 2025);
  assert.equal(r.depreciation, 45071.97);
});

test('WDV multi-year schedule, leap-year final period, written down to residual at end of life', () => {
  const a = asset({ category: 'computers', cost: 200000, residualValue: 10000, usefulLifeYears: 3, method: 'WDV', acquisitionDate: '2024-07-15', putToUseDate: '2024-07-15' });
  const r = companiesActCalc(a, 2027);
  assert.deepEqual(r.schedule.map((s) => [s.days, s.fyDays, s.charge, s.closing]), [
    [260, 365, 89980.92, 110019.08],
    [365, 365, 69487.70, 40531.38],
    [365, 365, 25599.49, 14931.89],
    [105, 366, 4931.89, 10000],
  ]);
  const later = companiesActCalc(a, 2028);
  assert.equal(later.depreciation, 0);
  assert.equal(later.closing, 10000);
});

test('SLM schedule ends exactly at residual value', () => {
  const a = asset({ category: 'computers', cost: 90000, method: 'SLM', acquisitionDate: '2024-07-15', putToUseDate: '2024-07-15' });
  const r = companiesActCalc(a, 2027);
  assert.deepEqual(r.schedule.map((s) => s.charge), [20301.37, 28500, 28500, 8198.63]);
  assert.equal(r.closing, 4500);
});

test('Disposal: charged up to the disposal date, nothing afterwards', () => {
  const van = asset({ category: 'vehicles', cost: 540000, method: 'WDV', acquisitionDate: '2019-07-10', putToUseDate: '2019-07-12', status: 'disposed', disposalDate: '2025-12-31', disposalProceeds: 110000 });
  const r = companiesActCalc(van, 2025);
  assert.equal(r.period.days, 275);
  assert.equal(r.depreciation, 15137.64);
  assert.equal(r.closing, 49188.15);
  const after = companiesActCalc(van, 2026);
  assert.equal(after.status, 'disposed');
  assert.equal(after.depreciation, 0);
});

test('Unsupported and non-depreciable cases are labelled, never computed', () => {
  assert.equal(companiesActCalc(asset({ category: 'land', cost: 1e6, acquisitionDate: '2020-01-01' }), 2025).status, 'not_depreciable');
  assert.equal(companiesActCalc(asset({ category: 'software', cost: 1e5, method: 'SLM', acquisitionDate: '2024-04-10' }), 2025).status, 'unsupported');
  assert.equal(companiesActCalc(asset({ cost: 1e5, method: 'SLM', acquisitionDate: '2024-04-10', status: 'under_installation' }), 2025).status, 'not_started');
  assert.equal(companiesActCalc(asset({ cost: 1e5, acquisitionDate: '2024-04-10' }), 2025).status, 'blocked');
  assert.equal(companiesActCalc(asset({ cost: 1e5, residualValue: 0, method: 'WDV', acquisitionDate: '2024-04-10' }), 2025).status, 'blocked');
  assert.equal(companiesActCalc(asset({ category: 'nonsense', cost: 1e5, method: 'SLM', acquisitionDate: '2024-04-10' }), 2025).status, 'blocked');
});

test('Missing put-to-use date falls back to acquisition date with a warning', () => {
  const r = companiesActCalc(asset({ cost: 150000, method: 'SLM', acquisitionDate: '2025-04-01', putToUseDate: null }), 2025);
  assert.ok(r.warnings.some((w) => /Put-to-use date is missing/.test(w)));
  assert.equal(r.depreciation, 9500); // (1,50,000 − 7,500) ÷ 15
});

test('Income-tax: half rate below 180 days; 3 Oct is 180 days (full), 4 Oct is 179 (half)', () => {
  const pc = (id, d) => asset({ id, category: 'computers', cost: 80000, method: 'SLM', acquisitionDate: d, putToUseDate: d });
  const r = incomeTaxCalc([pc('A', '2025-11-10'), pc('B', '2025-10-03'), pc('C', '2025-10-04')], 2025, { 'Computers including computer software': 200000 });
  const b = r.blocks[0];
  assert.deepEqual(b.additionsFull.map((x) => [x.assetId, x.days]), [['B', 180]]);
  assert.deepEqual(b.additionsHalf.map((x) => [x.assetId, x.days]), [['A', 142], ['C', 179]]);
  // (2,00,000 + 80,000) × 40% + 1,60,000 × 20%
  assert.equal(b.depreciation, 112000 + 32000);
  assert.ok(b.warnings.some((w) => /threshold/.test(w)));
});

test('Income-tax: leap-year FY 2023-24 shifts the 180-day boundary by one day', () => {
  const r = incomeTaxCalc([asset({ id: 'X', category: 'computers', cost: 1000, acquisitionDate: '2023-10-04', putToUseDate: '2023-10-04' })], 2023, {});
  assert.equal(r.blocks[0].additionsFull[0].days, 180);
});

test('Income-tax: block with opening WDV, additions and a sale', () => {
  const r = incomeTaxCalc([
    asset({ id: 'P1', cost: 100000, acquisitionDate: '2025-05-01', putToUseDate: '2025-05-01' }),
    asset({ id: 'P2', cost: 40000, acquisitionDate: '2026-01-10', putToUseDate: '2026-01-10' }),
    asset({ id: 'P0', cost: 300000, acquisitionDate: '2018-01-01', putToUseDate: '2018-01-01', status: 'disposed', disposalDate: '2025-09-30', disposalProceeds: 50000 }),
  ], 2025, { 'Plant and machinery (general rate)': 500000 });
  const b = r.blocks[0];
  assert.equal(b.depreciation, 85500);
  assert.equal(b.closing, 500000 + 100000 + 40000 - 50000 - 85500);
});

test('Income-tax: proceeds above opening + full additions reduce the half-rate base', () => {
  const r = incomeTaxCalc([
    asset({ id: 'H', cost: 40000, acquisitionDate: '2026-01-10', putToUseDate: '2026-01-10' }),
    asset({ id: 'S', cost: 90000, acquisitionDate: '2015-01-01', putToUseDate: '2015-01-01', status: 'disposed', disposalDate: '2025-06-30', disposalProceeds: 30000 }),
  ], 2025, { 'Plant and machinery (general rate)': 10000 });
  assert.equal(r.blocks[0].depreciation, 1500);
});

test('Income-tax: proceeds above the whole block are flagged unsupported, not computed', () => {
  const r = incomeTaxCalc([
    asset({ id: 'S', cost: 90000, acquisitionDate: '2015-01-01', putToUseDate: '2015-01-01', status: 'disposed', disposalDate: '2025-06-30', disposalProceeds: 300000 }),
  ], 2025, { 'Plant and machinery (general rate)': 10000 });
  assert.equal(r.blocks[0].status, 'unsupported');
});

test('Income-tax and Companies Act results are independent for the same asset', () => {
  const a = asset({ id: 'Z', category: 'computers', cost: 80000, method: 'SLM', acquisitionDate: '2025-11-10', putToUseDate: '2025-11-10' });
  const books = companiesActCalc(a, 2025);
  const tax = incomeTaxCalc([a], 2025, { 'Computers including computer software': 0 });
  assert.equal(books.depreciation, 9855.71); // 25,333.33 × 142/365
  assert.equal(tax.blocks[0].depreciation, 16000); // 80,000 × 40% ÷ 2
  // Without the block's opening WDV the tax side is not computed at all (it is never taken as ₹0).
  const untold = incomeTaxCalc([a], 2025, {}).blocks[0];
  assert.deepEqual([untold.status, untold.depreciation], ['incomplete', null]);
  assert.match(untold.message, /Opening WDV/);
});

test('FY 2026-27 carries the Income-tax Act, 2025 caveat', () => {
  assert.ok(incomeTaxCalc([], 2026, {}).warnings.some((w) => /Income-tax Act, 2025/.test(w)));
  assert.equal(incomeTaxCalc([], 2025, {}).warnings.length, 0);
});
