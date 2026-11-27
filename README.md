# indian-depreciation

Depreciation for Indian fixed-asset registers, in plain JavaScript with zero dependencies.

- **Companies Act, 2013, Schedule II (books):** straight-line (SLM), SLM at a fixed rate, or written-down value (WDV), over useful
  lives with residual value (5% by default).
  - The year runs Indian financial year by year, pro rata by days from the date the asset was available for use (366 in a leap year).
  - The final year charges whatever remains above residual value.
  - Opening balances can be rebuilt from first use, or carried forward from your books.
- **Income-tax (tax):** block-of-assets WDV.
  - Half the rate on additions used for under 180 days in the year.
  - Sale proceeds reduce the block.
  - A block that is emptied ceases.
  - Additional depreciation (20%, or 10% now and 10% next year) where it applies.
  - The Income-tax Act, 1961 applies up to FY 2025-26 and the Income-tax Act, 2025 from FY 2026-27, chosen by the year.
- **Money and dates:** paisa rounding, ₹ formatting in the Indian system (`₹ 1,25,000.00`), and financial-year helpers.

> **Not validated by a Chartered Accountant.** Every provision this library applies is listed in `src/statutes.js` with the official
> text and page it was read against, and what was *not* checked is listed too. The FY 2026-27 rules (Income-tax Act, 2025 and
> Income-tax Rules, 2026) are encoded as read and have not been independently verified. Use the figures as working figures for review,
> not as a filed computation. Corrections with a citation are very welcome.

## Install

```bash
npm install indian-depreciation
```

## Use

```js
import { companiesActCalc, incomeTaxCalc, formatINR } from 'indian-depreciation';

const lathe = { id: 'FA-1', name: 'CNC lathe', category: 'plant', cost: 500000,
  acquisitionDate: '2023-06-15', putToUseDate: '2023-06-15', method: 'SLM', status: 'in_use' };

// Books, FY 2025-26 (the year is given by its starting calendar year).
const books = companiesActCalc(lathe, 2025);
books.depreciation;              // 31666.67  (₹5,00,000 × 95% ÷ 15 years)
formatINR(books.closing);        // '₹ 4,11,489.06'

// Tax, FY 2025-26, with the block's opening WDV.
const tax = incomeTaxCalc([lathe], 2025, { 'Plant and machinery (general rate)': 400000 });
tax.blocks[0].depreciation;      // 60000  (15% of ₹4,00,000)
```

Every result says why: `status` (`computed`, `not_depreciable`, `not_started`, `disposed`, `invalid`, `unsupported`), a `message`, the
`schedule` of years, `warnings`, and the assumptions made (`caReview`). A figure that cannot be established is never returned as 0.

### The asset

Plain objects. These are the fields the calculations read:

| field | meaning |
|---|---|
| `category` | one of `CATEGORIES` (`plant`, `computers`, `servers`, `furniture`, `electrical`, `office_equipment`, `vehicles`, `building`, `software`, `land`), which gives the Schedule II life and the tax block |
| `cost` | original cost in rupees |
| `acquisitionDate`, `putToUseDate` | ISO dates (`YYYY-MM-DD`); depreciation starts from the date put to use |
| `method` | `SLM`, `SLM_RATE` or `WDV` |
| `usefulLifeYears`, `residualValue`, `rateOverride` | optional; the category's defaults are used otherwise, and the result says so |
| `openingAsAt`, `openingWdv`, `openingAccDep` | optional balances carried forward from the books |
| `status`, `disposalDate`, `disposalProceeds` | `in_use`, `disposed`, `under_installation`, …; a sale ends the books charge and reduces the tax block |
| `addlDepAsset`, `gstInCost`, `itcStatus` | for additional depreciation and the tax actual cost |

## Test

```bash
npm test
```

39 tests: hand-worked examples (each states its arithmetic), year boundaries, the 180-day rule, blocks that cease, and additional
depreciation.

## Where it comes from

This is the depreciation engine of [Orthic Flow](https://orthicsystems.com), a fixed-asset register and year-end tool for Indian
companies and CA firms, released so anyone can use and check it.

## Licence

MIT.
