// Ported from Orthic Flow (engine-only tests).
// Defect 13: a tax block whose every asset in the register is sold in the year was still charged depreciation on what
// remained. If the block has ceased, no depreciation is allowed and the balance falls under the capital-gains
// provision; but the opening WDV is entered per block and may cover assets not in the register, so whether it has
// ceased is a fact for a person. The block waits on that fact like any missing input: status 'incomplete' with a
// missing input of kind 'block_ceased', never computed and never charged ₹0, until a person's answer is passed in
// blockRemains: true (the block continues, computed as usual) or false (ceased: no depreciation, nothing carried forward).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { additionalDepreciationFor, companiesActCalc, incomeTaxCalc, taxBlockKey, ruleSetFor } from "../src/index.js";

const PM = 'Plant and machinery (general rate)'; // 15% on WDV
const asset = (o) => ({ id: 'T-1', name: 'Test', category: 'plant', status: 'in_use', residualValue: null, usefulLifeYears: null, ...o });
const lathe = (fy, o = {}) => asset({ id: 'P1', name: 'Lathe', cost: 300000, acquisitionDate: '2018-01-01', putToUseDate: '2018-01-01',
  status: 'disposed', disposalDate: `${fy}-09-30`, disposalProceeds: 50000, ...o });
const press = asset({ id: 'P2', name: 'Press', cost: 80000, acquisitionDate: '2019-06-01', putToUseDate: '2019-06-01' });
const held = (b) => [b.status, b.missingInputs.map((m) => m.kind), b.depreciationFull, b.depreciationHalf, b.depreciation, b.closing];
const HELD = ['incomplete', ['block_ceased'], null, null, null, null];

test('FY 2025-26: the only register asset sold below the block is not charged depreciation, and the 1961 Act is cited', () => {
  const b = incomeTaxCalc([lathe(2025)], 2025, { [PM]: 200000 }).blocks[0];
  // Before the fix: computed, (2,00,000 − 50,000) × 15% = 22,500 charged, closing 1,27,500, no warning.
  assert.deepEqual(held(b), HELD, 'not computed, never ₹0');
  assert.equal(b.baseFull, 150000, 'opening 2,00,000 − proceeds 50,000 = 1,50,000 left in the block');
  assert.match(b.message, /^Not computed: The block may have ceased/);
  assert.match(b.message, /held at 31 Mar 2026/);
  assert.match(b.message, /₹\s?1,50,000\.00 is left in it after the proceeds/);
  assert.match(b.message, /confirms whether any remain in the block/);
  assert.match(b.message, /\(Income-tax Act, 1961, s\.32\(1\)\(ii\) and s\.50\)/);
});

test('FY 2026-27: the Income-tax Act, 2025 provisions are cited, each one recorded as checked in statutes.js', () => {
  const b = incomeTaxCalc([lathe(2026)], 2026, { [PM]: 200000 }).blocks[0];
  assert.deepEqual(held(b), HELD);
  assert.match(b.message, /\(Income-tax Act, 2025, s\.33\(1\), \(3\)\(a\) and s\.74\)/);
  for (const [fy, refs] of [[2025, ['s.32(1)(ii)', 's.50']], [2026, ['s.33(1), (3)(a)', 's.74']]]) {
    const law = ruleSetFor('income_tax', fy);
    for (const ref of refs) assert.equal(law.provisions.find((p) => p.ref === ref)?.status, 'checked', `${law.act} ${ref}`);
  }
});

test('a provision not recorded as checked in statutes.js is not cited: the citation is to be confirmed', () => {
  const law = ruleSetFor('income_tax', 2025);
  const ps = law.provisions.filter((p) => ['s.32(1)(ii)', 's.50'].includes(p.ref));
  const was = ps.map((p) => p.status);
  try {
    ps.forEach((p) => { p.status = 'unverified'; });
    const b = incomeTaxCalc([lathe(2025)], 2025, { [PM]: 200000 }).blocks[0];
    assert.deepEqual(held(b), HELD);
    assert.match(b.message, /\(provision to be confirmed\)/);
    assert.doesNotMatch(b.message, /s\.50|s\.32/);
  } finally { ps.forEach((p, i) => { p.status = was[i]; }); }
});

test('a block with another asset still held is computed as before', () => {
  const b = incomeTaxCalc([lathe(2025), press], 2025, { [PM]: 200000 }).blocks[0];
  assert.equal(b.status, 'computed');
  assert.equal(b.depreciation, 22500); // (2,00,000 − 50,000) × 15%
  assert.equal(b.closing, 127500); // 1,50,000 − 22,500
  // An asset sold after the year ends is still in the block at 31 March 2026.
  const later = incomeTaxCalc([lathe(2025), { ...press, status: 'disposed', disposalDate: '2026-05-01', disposalProceeds: 10000 }], 2025, { [PM]: 200000 }).blocks[0];
  assert.deepEqual([later.status, later.depreciation], ['computed', 22500]);
});

test('an addition of the year is held at the year end even when its acquisition date carries a time', () => {
  // Opening 2,00,000; lathe sold for 50,000 → full-rate base 1,50,000. New asset 1,000 put to use 31 Mar 2026 (1 day, half rate).
  // 1,50,000 × 15% = 22,500; 1,000 × 7.5% = 75; total 22,575; closing 1,51,000 − 22,575 = 1,28,425.
  const fresh = asset({ id: 'N1', cost: 1000, acquisitionDate: '2026-03-31T00:00:00Z', putToUseDate: '2026-03-31' });
  const b = incomeTaxCalc([lathe(2025), fresh], 2025, { [PM]: 200000 }).blocks[0];
  assert.deepEqual([b.status, b.baseFull, b.baseHalf, b.depreciation, b.closing], ['computed', 150000, 1000, 22575, 128425]);
});

test('an asset not known to be held (no acquisition date, under installation, bought after the year) does not keep the block open', () => {
  for (const other of [{ ...press, acquisitionDate: null }, { ...press, status: 'under_installation' }, { ...press, acquisitionDate: '2026-04-02', putToUseDate: '2026-04-02' }]) {
    const b = incomeTaxCalc([lathe(2025), other], 2025, { [PM]: 200000 }).blocks[0];
    assert.deepEqual(held(b), HELD, JSON.stringify(other));
    assert.equal(b.baseFull, 150000); // 2,00,000 − 50,000
  }
});

test('a disposed record left out of the computation still holds a block it empties, and its proceeds are not deducted', () => {
  // The sole record has no cost: it is excluded, as before, and its 50,000 is not deducted (2,00,000 left). Before the fix
  // the block was computed at 2,00,000 × 15% = 30,000 (closing 1,70,000) with no warning.
  const r = incomeTaxCalc([lathe(2025, { cost: null })], 2025, { [PM]: 200000 });
  const b = r.blocks[0];
  assert.deepEqual(held(b), HELD);
  assert.deepEqual([b.sumDeletions, b.baseFull], [0, 200000]);
  assert.match(b.message, /₹\s?2,00,000\.00 is left in it \(the proceeds of P1, disposed of in the year but left out of this computation, are not deducted\)/);
  assert.deepEqual(r.excluded.map((x) => x.assetId), ['P1']);
  // A disposal date carrying a time on 31 March is in the year: the block is held, not charged 30,000.
  assert.deepEqual(held(incomeTaxCalc([lathe(2025, { disposalDate: '2026-03-31T10:00:00Z' })], 2025, { [PM]: 200000 }).blocks[0]), HELD);
});

test('a block that still holds an asset is unchanged when a disposed record is left out of the computation', () => {
  // Baseline figure kept: the cost-less record's proceeds are not deducted, 2,00,000 × 15% = 30,000, closing 1,70,000.
  const b = incomeTaxCalc([lathe(2025, { cost: null }), press], 2025, { [PM]: 200000 }).blocks[0];
  assert.deepEqual([b.status, b.sumDeletions, b.depreciation, b.closing], ['computed', 0, 30000, 170000]);
});

test('a person answers whether the block continues: true computes as usual, false ceases it with no depreciation', () => {
  const on = incomeTaxCalc([lathe(2025)], 2025, { [PM]: 200000 }, { blockRemains: { [PM]: true } }).blocks[0];
  // (2,00,000 − 50,000) × 15% = 22,500; closing 1,50,000 − 22,500 = 1,27,500
  assert.deepEqual([on.status, on.missingInputs, on.depreciation, on.closing], ['computed', [], 22500, 127500]);
  assert.match(on.notes.join(' '), /a person recorded that other assets remain in the block/);
  const off = incomeTaxCalc([lathe(2025)], 2025, { [PM]: 200000 }, { blockRemains: { [PM]: false } }).blocks[0];
  // Ceased: no depreciation, nothing carried forward; the 1,50,000 left (2,00,000 − 50,000) is reported, not charged.
  assert.deepEqual([off.status, off.depreciationFull, off.depreciationHalf, off.depreciation, off.closing, off.ceasedBalance], ['computed', 0, 0, 0, 0, 150000]);
  assert.match(off.notes.join(' '), /no asset remains in the block at 31 Mar 2026: the block has ceased.*₹\s?1,50,000\.00.*\(Income-tax Act, 1961, s\.32\(1\)\(ii\) and s\.50\)/);
  // Anything but a boolean is no answer; an answer never overrides a held register asset.
  assert.deepEqual(held(incomeTaxCalc([lathe(2025)], 2025, { [PM]: 200000 }, { blockRemains: { [PM]: 'no' } }).blocks[0]), HELD);
  const kept = incomeTaxCalc([lathe(2025), press], 2025, { [PM]: 200000 }, { blockRemains: { [PM]: false } }).blocks[0];
  assert.deepEqual([kept.status, kept.depreciation, kept.closing, kept.ceasedBalance], ['computed', 22500, 127500, undefined]);
});

test('an addition used under 180 days and sold in the year leaves a half-rate balance: not charged', () => {
  // Opening 0; added 1 Dec 2025 for 40,000 (121 days, half rate), sold 1 Feb 2026 for 10,000.
  // 0 + 0 − 10,000 = −10,000 reduces the half-rate additions: 40,000 − 10,000 = 30,000 left (before the fix: 30,000 × 7.5% = 2,250).
  const b = incomeTaxCalc([asset({ id: 'H', cost: 40000, acquisitionDate: '2025-12-01', putToUseDate: '2025-12-01',
    status: 'disposed', disposalDate: '2026-02-01', disposalProceeds: 10000 })], 2025, { [PM]: 0 }).blocks[0];
  assert.deepEqual(held(b), HELD);
  assert.deepEqual([b.baseFull, b.baseHalf], [0, 30000]);
});

test('proceeds equal to the block leave nothing: computed at 0 as before; proceeds above it stay unsupported', () => {
  const nil = incomeTaxCalc([lathe(2025, { disposalProceeds: 200000 })], 2025, { [PM]: 200000 }).blocks[0];
  assert.deepEqual([nil.status, nil.depreciation, nil.closing], ['computed', 0, 0]); // 2,00,000 − 2,00,000 = 0
  assert.equal(incomeTaxCalc([lathe(2025, { disposalProceeds: 250000 })], 2025, { [PM]: 200000 }).blocks[0].status, 'unsupported');
});
