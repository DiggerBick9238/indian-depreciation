// Asset categories and the two SEPARATE rule sets this prototype applies to them.
//
// companiesAct: indicative useful life from Schedule II, Part C, Companies Act 2013 (the Act
//   prescribes lives, not rates; Part A, para 3 governs when a different life may be used).
// incomeTax: block of assets and WDV rate. Each rate was checked on 30 October 2026 against
//   Appendix I to the Income-tax Rules, 2026 (Income-tax Act, 2025, from 1 April 2026); the
//   lives against Schedule II. Pages are in src/core/statutes.js. Appendix I to the 1962 Rules,
//   used up to 2025-26, was not in the texts supplied and is assumed to carry the same rates.
//
// These are reference values for a prototype. They are not a substitute for the statute, and
// nothing here has been professionally validated.

export const CATEGORIES = [
  {
    id: 'computers', label: 'Computers (end-user devices)', ledger: 'Computers',
    aliases: ['computer', 'computers', 'laptop', 'laptops', 'desktop', 'it equipment', 'computers & it'],
    companiesAct: { depreciable: true, lifeYears: 3, ref: 'Sch. II Part C — Computers: end user devices such as desktops, laptops' },
    incomeTax: { depreciable: true, block: 'Computers including computer software', rate: 0.40, additionalDep: { possible: true } },
  },
  {
    id: 'servers', label: 'Servers and networks', ledger: 'Computers',
    aliases: ['server', 'servers', 'network', 'networking', 'servers and networks'],
    companiesAct: { depreciable: true, lifeYears: 6, ref: 'Sch. II Part C — Computers: servers and networks' },
    incomeTax: { depreciable: true, block: 'Computers including computer software', rate: 0.40, additionalDep: { possible: true } },
  },
  {
    id: 'furniture', label: 'Furniture and fittings', ledger: 'Furniture & Fixtures',
    aliases: ['furniture', 'furniture and fittings', 'furniture & fittings', 'furniture & fixtures', 'fixtures'],
    companiesAct: { depreciable: true, lifeYears: 10, ref: 'Sch. II Part C — Furniture and fittings (general)' },
    incomeTax: { depreciable: true, block: 'Furniture and fittings including electrical fittings', rate: 0.10, additionalDep: { possible: false, reason: 'Not machinery or plant; s.33(8) additional depreciation applies only to new machinery or plant.' } },
  },
  {
    id: 'electrical', label: 'Electrical installations', ledger: 'Electrical Installations',
    aliases: ['electrical', 'electrical installations', 'electrical fittings', 'electricals'],
    companiesAct: { depreciable: true, lifeYears: 10, ref: 'Sch. II Part C — Electrical installations and equipment' },
    incomeTax: { depreciable: true, block: 'Furniture and fittings including electrical fittings', rate: 0.10, additionalDep: { possible: false, reason: 'Not machinery or plant; s.33(8) additional depreciation applies only to new machinery or plant.' } },
  },
  {
    id: 'office_equipment', label: 'Office equipment', ledger: 'Office Equipment',
    aliases: ['office equipment', 'office equipments', 'equipment'],
    companiesAct: { depreciable: true, lifeYears: 5, ref: 'Sch. II Part C — Office equipment' },
    incomeTax: { depreciable: true, block: 'Plant and machinery (general rate)', rate: 0.15, additionalDep: { possible: false, reason: 'Office equipment: s.33(8)(d)(iii) excludes office appliances. A CA should confirm any item in this category that is not an office appliance.' } },
  },
  {
    id: 'plant', label: 'Plant and machinery (general)', ledger: 'Plant & Machinery',
    aliases: ['plant', 'machinery', 'plant and machinery', 'plant & machinery', 'p&m'],
    companiesAct: { depreciable: true, lifeYears: 15, ref: 'Sch. II Part C — Plant and machinery other than continuous process plant (general)' },
    incomeTax: { depreciable: true, block: 'Plant and machinery (general rate)', rate: 0.15, additionalDep: { possible: true } },
  },
  {
    id: 'vehicles', label: 'Motor cars (not for hire)', ledger: 'Motor Vehicles',
    aliases: ['vehicle', 'vehicles', 'motor car', 'motor cars', 'car', 'cars', 'motor vehicles'],
    companiesAct: { depreciable: true, lifeYears: 8, ref: 'Sch. II Part C — Motor cars other than those used in a business of running them on hire' },
    incomeTax: { depreciable: true, block: 'Plant and machinery (general rate)', rate: 0.15, additionalDep: { possible: false, reason: 'Motor cars are road transport vehicles, which s.33(8)(d)(iii) excludes.' } },
  },
  {
    id: 'building', label: 'Building (non-factory, RCC frame)', ledger: 'Buildings',
    aliases: ['building', 'buildings', 'office building'],
    companiesAct: { depreciable: true, lifeYears: 60, ref: 'Sch. II Part C — Buildings other than factory buildings, RCC frame structure' },
    incomeTax: { depreciable: true, block: 'Buildings (other than mainly residential)', rate: 0.10, additionalDep: { possible: false, reason: 'Not machinery or plant; s.33(8) additional depreciation applies only to new machinery or plant.' } },
  },
  {
    id: 'land', label: 'Land (freehold)', ledger: 'Land',
    aliases: ['land', 'freehold land'],
    companiesAct: { depreciable: false, reason: 'Freehold land is not depreciated.' },
    incomeTax: { depreciable: false, reason: 'Land is not a depreciable asset.' },
  },
  {
    id: 'software', label: 'Software (purchased licence)', ledger: 'Software',
    aliases: ['software', 'computer software', 'intangible', 'licence', 'license'],
    companiesAct: { depreciable: null, reason: 'Software is an intangible asset amortised under AS 26 / Ind AS 38, not Schedule II. This prototype does not compute amortisation.' },
    incomeTax: { depreciable: true, block: 'Computers including computer software', rate: 0.40, additionalDep: { possible: false, reason: 'Software is treated as an intangible asset here; s.33(8) applies to new machinery or plant. CA to confirm.' } },
  },
];

export const BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

export function categoryById(id) {
  return BY_ID[id] || null;
}

/** Match free text from a spreadsheet to a category id, or null. Exact alias match only. */
export function matchCategory(raw) {
  const s = String(raw ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!s) return null;
  for (const c of CATEGORIES) {
    if (c.id === s || c.label.toLowerCase() === s || c.aliases.includes(s)) return c.id;
  }
  return null;
}

/**
 * A category whose name or alias appears as whole words inside a longer value ("Office Equipment - Branch",
 * "Computer and Laptop"); null when none match or more than one category does. A suggestion for a
 * person to confirm, never applied without being shown.
 */
export function suggestCategory(raw) {
  const words = (t) => ` ${String(t ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
  const s = words(raw);
  if (!s.trim()) return null;
  const hits = CATEGORIES.filter((c) => [c.label, ...c.aliases].some((a) => words(a).trim() && s.includes(words(a))));
  return hits.length === 1 ? hits[0].id : null;
}

export const STATUSES = {
  in_use: 'In use',
  under_installation: 'Under installation (CWIP)',
  disposed: 'Disposed',
};

export function matchStatus(raw) {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return null;
  if (['in use', 'in_use', 'active', 'working', 'in service'].includes(s)) return 'in_use';
  if (['under installation', 'cwip', 'capital work in progress', 'not yet in use', 'under_installation'].includes(s)) return 'under_installation';
  if (['disposed', 'sold', 'scrapped', 'written off'].includes(s)) return 'disposed';
  return null;
}

// Books (Companies Act) depreciation methods. SLM_RATE is the straight-line practice of charging a
// fixed rate on cost each year until the carrying amount reaches residual value; the rate is either
// recorded on the asset (with its basis) or derived as (cost − residual) ÷ cost ÷ life.
export const BOOK_METHODS = {
  SLM: 'SLM — straight-line over the useful life',
  SLM_RATE: 'SLM at a fixed rate on cost',
  WDV: 'WDV — written-down value',
};

export const REVIEW = {
  needs_review: 'Needs review',
  approved: 'Approved',
  rejected: 'Rejected',
};

// Supporting-document status is a person's note about the evidence behind a record. It is kept
// apart from the invoice reference: a reference says which document, this says whether anyone
// has looked at it. Changing it never affects a calculation.
export const DOC_STATUS = {
  seen: 'Seen and agreed to the record',
  requested: 'Requested, not yet received',
};

// Whether GST included in an asset's recorded cost has had its input tax credit claimed and
// allowed. This is a fact a person records from the GST returns; the prototype never infers it.
// Only 'claimed_allowed' reduces the income-tax actual cost (Income-tax Act, 2025, s.39(1)(b)).
export const ITC_STATUS = {
  claimed_allowed: 'Input tax credit claimed and allowed',
  not_claimed: 'No input tax credit claimed',
};

// Additional depreciation (Income-tax Act, 2025, s.33(8)-(9)) needs facts about the asset and about
// the business. Each is recorded by a person; nothing is inferred from a category or a name.
// Asset: s.33(8)(b)-(d). Business, per tax year: s.33(8)(a) and a regime that allows s.33(8) (ss.202, 205).
export const ADDL_DEP_ASSET = {
  qualifies: 'New machinery or plant meeting s.33(8)(b)–(d)',
  not_qualifying: 'Does not meet s.33(8)(b)–(d)',
};
export const ADDL_DEP_TAXPAYER = {
  eligible: 'Manufacture, production or power business, and the tax regime allows s.33(8)',
  not_eligible: 'Not eligible this year (business or tax regime)',
};

export function matchAddlDepAsset(raw) {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return null;
  if (['qualifies', 'yes', 'y', 'eligible', 'new', 'new machinery', 'qualifying'].includes(s)) return 'qualifies';
  if (['not_qualifying', 'no', 'n', 'not eligible', 'ineligible', 'does not qualify', 'not qualifying', 'used', 'second hand', 'second-hand'].includes(s)) return 'not_qualifying';
  return null;
}

export function matchItcStatus(raw) {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return null;
  if (['claimed', 'claimed and allowed', 'allowed', 'itc claimed', 'yes', 'y', 'claimed_allowed', 'input tax credit claimed and allowed'].includes(s)) return 'claimed_allowed';
  if (['not claimed', 'no', 'n', 'none', 'nil', 'ineligible', 'blocked', 'not_claimed', 'no input tax credit claimed'].includes(s)) return 'not_claimed';
  return null;
}

export function matchDocStatus(raw) {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return null;
  if (['seen', 'on file', 'received', 'attached', 'available', 'yes', 'seen and agreed', 'seen and agreed to the record'].includes(s)) return 'seen';
  if (['requested', 'pending', 'awaited', 'asked', 'requested, not yet received'].includes(s)) return 'requested';
  return null;
}
