// The statutory rule sets the calculations use, by year, with where each provision comes from and how far it has
// been checked. A rule set is chosen by the financial year, never applied to every year: the Income-tax Act, 1961
// for years up to 2025-26, the Income-tax Act, 2025 from 2026-27 (in force from 1 April 2026). "Checked" means the
// provision was read in the official text named, at the page given, on the date shown; nothing here claims a
// Chartered Accountant's validation or legal compliance. What could not be checked is listed so it cannot be
// mistaken for what was.

// The official texts the provisions were checked against, read on 30 October 2026 (the PDFs themselves are not part of this package).
// Pages are the PDF's own page numbers, not the printed ones.
export const DOCUMENTS = {
  ca2013: { title: 'Companies Act, 2013 (India Code text)', file: 'Companies Act, 2013.pdf', edition: 'Consolidated text; Schedule II as amended' },
  ita1961: { title: 'Income-tax Act, 1961 (India Code text)', file: 'Income Tax Act 1961.pdf', edition: 'Consolidated with amendments to about 2019, later notifications appended; read for provisions not changed since' },
  ita2025: { title: 'Income-tax Act, 2025 (30 of 2025), as amended by the Finance Act, 2026', file: 'Income-tax Act, 2025.pdf', edition: 'As amended by the Finance Act, 2026' },
  itr2026: { title: 'Income-tax Rules, 2026, G.S.R. 198(E), Gazette of India, 20 March 2026', file: 'Income-tax Rules, 2026.pdf', edition: 'As notified; in force from 1 April 2026' },
  itr1962: { title: 'Income-tax Rules, 1962: amendment notifications 1 to 16 of 2021', file: 'Income-tax Rules, 1962.pdf', edition: 'Amendment notifications only; does not contain Rule 5 or Appendix I' },
};

const CHECKED_ON = '2026-10-30';
const checked = (doc, pages) => ({ status: 'checked', checkedOn: CHECKED_ON, doc, pages, source: `${DOCUMENTS[doc].title}, PDF ${/[–,]/.test(pages) ? 'pp.' : 'p.'} ${pages}` });

// Appendix I to the Income-tax Rules, 2026, for the blocks the categories use (Part A, PDF pp. 270–274).
export const APPENDIX_I_2026 = [
  { block: 'Buildings (other than mainly residential)', item: 'Part A, I(2)', rate: 0.10, pages: '270' },
  { block: 'Furniture and fittings including electrical fittings', item: 'Part A, II (Note 5: electrical fittings)', rate: 0.10, pages: '270, 275' },
  { block: 'Plant and machinery (general rate)', item: 'Part A, III(1); motor cars not on hire, III(2)(i)', rate: 0.15, pages: '270' },
  { block: 'Computers including computer software', item: 'Part A, III(5) (Note 7: computer software)', rate: 0.40, pages: '272, 275' },
];

// Schedule II, Part C, Companies Act, 2013, for the lives the categories use (PDF pp. 254–258).
export const SCHEDULE_II_LIVES = {
  computers: { item: 'XII(ii) End user devices, such as desktops, laptops', years: 3, pages: '258' },
  servers: { item: 'XII(i) Servers and networks', years: 6, pages: '258' },
  furniture: { item: 'V(i) General furniture and fittings', years: 10, pages: '257' },
  electrical: { item: 'XIV Electrical installations and equipment', years: 10, pages: '258' },
  office_equipment: { item: 'XI Office equipment', years: 5, pages: '258' },
  plant: { item: 'IV(i)(a) Plant and machinery other than continuous process plant', years: 15, pages: '255' },
  vehicles: { item: 'VI(3) Motor cars other than those used in a business of running them on hire', years: 8, pages: '257' },
  building: { item: 'I(a) Buildings (other than factory buildings) RCC frame structure', years: 60, pages: '254' },
};

export const RULE_SETS = [
  {
    id: 'companies-act-2013-schedule-ii', kind: 'books', act: 'Companies Act, 2013', name: 'Schedule II (useful lives)', fyFrom: 2014, fyTo: null,
    provisions: [
      { ref: 'Schedule II, Part C', rule: 'Useful lives of tangible assets by class; each life the categories use agrees with the text', ...checked('ca2013', '254–258') },
      { ref: 'Schedule II, Part C, Note 5', rule: 'Residual value should generally be not more than 5% of original cost', ...checked('ca2013', '259') },
      { ref: 'Schedule II, Part A, para 3', rule: 'Companies under the prescribed accounting standards may use a different life or residual value and disclose the justification (3(i)); other companies may not use a longer life or a higher residual value (3(ii)); intangible assets follow the accounting standards (3(iii))', ...checked('ca2013', '254') },
      { ref: 'Schedule II, Part C, Note 2', rule: 'Additions and disposals in the year are depreciated pro rata, from the date of addition or up to the date of sale', ...checked('ca2013', '258') },
    ],
    notChecked: ['Component accounting (Note 4; AS 10 / Ind AS 16)', 'Extra-shift depreciation (Note 6): recognised in a file\'s own figures, not computed by Orthic Flow', 'Changes in estimate'],
  },
  {
    id: 'income-tax-act-1961', kind: 'income_tax', act: 'Income-tax Act, 1961', name: 'Depreciation on blocks of assets', fyFrom: null, fyTo: 2025,
    provisions: [
      { ref: 's.32(1)(ii)', rule: 'Depreciation at the prescribed percentage on the written down value of each block', ...checked('ita1961', '151–152') },
      { ref: 's.32(1), second proviso', rule: 'Half the percentage for an asset acquired in the year and put to use for less than 180 days', ...checked('ita1961', '152') },
      { ref: 's.32(1)(iia)', rule: 'Additional depreciation of 20% of actual cost on new plant or machinery for manufacture or production, or power', ...checked('ita1961', '154') },
      { ref: 's.43(6)(c)', rule: 'Written down value of a block: opening WDV plus additions less moneys payable on assets sold, the reduction not exceeding the WDV so increased', ...checked('ita1961', '238') },
      { ref: 's.50', rule: 'Capital gains on depreciable assets when proceeds exceed the block, or the block ceases (not computed here)', ...checked('ita1961', '276') },
      { ref: 'Rule 5, Appendix I, Income-tax Rules, 1962', rule: 'Rates for each block', status: 'transcribed', source: 'Not in the supplied 1962 Rules PDF (amendment notifications of 2021 only). The rates used are the same as Appendix I to the Income-tax Rules, 2026, which was checked.' },
    ],
    notChecked: ['Each Appendix I rate against the 1962 Rules as they stood for the year (the consolidated Rules were not supplied)', 'Amendments to the 1961 Act after about 2019 (the supplied copy is an older consolidation)', 'Reduction of actual cost by GST credit for these years (the 2025 Act\'s s.39(1)(b) is used, and flagged)'],
  },
  {
    id: 'income-tax-act-2025', kind: 'income_tax', act: 'Income-tax Act, 2025', name: 'Deduction for depreciation', fyFrom: 2026, fyTo: null,
    commencement: '1 April 2026',
    provisions: [
      { ref: 's.1(3)', rule: 'In force from 1 April 2026, save as otherwise provided', ...checked('ita2025', '1') },
      { ref: 's.33(1), (3)(a)', rule: 'Depreciation on assets owned and used wholly and exclusively for the business, on the written down value of each block at the prescribed percentage', ...checked('ita2025', '64') },
      { ref: 's.33(4)', rule: 'Half the prescribed rate for an asset acquired in the tax year and put to use for less than 180 days in it', ...checked('ita2025', '64') },
      { ref: 's.33(8)–(9)', rule: 'Additional depreciation on new plant or machinery: 20% of actual cost in the year acquired and put to use; 10% if used for less than 180 days, and 10% in the next year. Not for office appliances or road transport vehicles (s.33(8)(d)(iii))', ...checked('ita2025', '65–66') },
      { ref: 'ss.202(1), 205(1)', rule: 'The new regime for individuals and others, and the concessional company regimes, compute income without s.33(8)', ...checked('ita2025', '264–265, 269') },
      { ref: 's.39(1)(b)', rule: 'Actual cost reduced by GST whose input tax credit was claimed and allowed', ...checked('ita2025', '76') },
      { ref: 's.41(1)(c)', rule: 'WDV of a block: [(A − D) + B − C] − E, where C (moneys payable) does not exceed (A − D) + B', ...checked('ita2025', '80') },
      { ref: 's.74', rule: 'Capital gains on depreciable assets when proceeds exceed the block, or the block ceases (not computed here)', ...checked('ita2025', '143') },
      { ref: 's.536(3)', rule: 'A reference to a tax year on or before 2025-26 means the previous year under the 1961 Act: the block WDVs carry over', ...checked('ita2025', '589') },
      { ref: 'Rule 25(1), Appendix I, Income-tax Rules, 2026', rule: 'Rates for each block; every rate the categories use agrees with the text', ...checked('itr2026', '20, 270–275') },
      { ref: 'Rule 25(2), Income-tax Rules, 2026', rule: 'Depreciation not more than 40% of WDV for persons under the regimes listed. No block used here is above 40%, so it changes nothing', ...checked('itr2026', '20') },
    ],
    notChecked: ['The remaining 10% of additional depreciation where the first year fell under the 1961 Act: s.536 has no express provision; CA to confirm', 'Whether additional depreciation reduces the block WDV ("depreciation actually allowed", s.41(1)(c))'],
  },
];

export const STATUS_LABEL = { checked: 'Checked against the official text', transcribed: 'Transcribed, not independently checked', not_checked: 'Not checked' };

/** The rule set for a kind of calculation ('books' or 'income_tax') in a financial year (start year), or null. */
export function ruleSetFor(kind, fyStartYear) {
  return RULE_SETS.find((r) => r.kind === kind && (r.fyFrom == null || fyStartYear >= r.fyFrom) && (r.fyTo == null || fyStartYear <= r.fyTo)) || null;
}
