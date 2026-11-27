// Indian fixed-asset depreciation: Companies Act, 2013 (Schedule II) books depreciation and Income-tax block depreciation.
export { companiesActCalc, wdvRate, carriedOpening, incomeTaxCalc, taxFullRateCutoff, taxActualCost, taxBlockKey, additionalDepreciationFor,
  DEFAULT_RESIDUAL_PCT, TAX_FULL_RATE_DAYS, ADDL_FIRST_YEAR, ADDL_FULL_RATE, ADDL_HALF_RATE } from './depreciation.js';
export { CATEGORIES, categoryById, BOOK_METHODS } from './categories.js';
export { ruleSetFor } from './statutes.js';
export { financialYear, fyStartYearOf, parseDate } from './dates.js';
export { round2, formatINR, parseAmount } from './money.js';
