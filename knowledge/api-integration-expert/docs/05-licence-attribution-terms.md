# OFF data licence, attribution and terms of re-use
Source: https://world.openfoodfacts.org/terms-of-use
Source: https://world.openfoodfacts.org/data
Retrieved: 2026-12-10

## Three licences
| What | Licence |
|---|---|
| The database | Open Database License (ODbL) 1.0 - https://opendatacommons.org/licenses/odbl/1.0/ |
| Individual contents of the database | Database Contents License (DbCL) 1.0 - https://opendatacommons.org/licenses/dbcl/1.0/ |
| Product images | Creative Commons Attribution ShareAlike (CC BY-SA) 3.0. Images "may contain graphical elements subject to copyright or other rights" (packaging design, trademarks); the re-user must check those. |

## Attribution (terms of use, "Authorship and attribution")
Re-users "have to mention the licence and to attribute the authorship to Open Food Facts with a link to https://openfoodfacts.org, the appropriate local version ... or the product page, when the information and data reproduced or re-used pertain to a specific product." Also required for derivative works.

The /data page's ODbL summary suggests wording such as: *"Contains data from Open Food Facts, available under the Open Database License"*.

/data "technical route to compliance" checklist:
- Use the API strictly as documented.
- Use bulk exports (nightly MongoDB dump, CSV, Parquet, JSONL; daily deltas for the last 14 days at https://static.openfoodfacts.org/data/delta/index.txt) for offline, analytical or caching needs.
- Contribute back user-added data (share-alike in practice).
- **Prominent UI attribution** with clickable links to OFF and the ODbL licence, "for example, on product pages, search screens, and in the 'About' or 'Settings' sections".

## Share-alike
"Derivative works must be shared under the same conditions." If Manna publicly used an *adapted database* (e.g. a modified product dataset), it would have to offer it under ODbL. A per-device cache of unmodified responses is not a redistributed database (opinion; confirm with OFF if Manna ever publishes derived data).

## Accuracy and medical use (terms for users, which also bind re-users)
- OFF "does not guarantee the accuracy" or "completeness" of data, explicitly including ingredients, additives, allergens, traces and nutrition facts.
- "The information and data is provided only for indicative information. It can contain errors and **must not be used for medical purposes**."
- Applicable law: French. The French text prevails over translations.

## Manna checklist
- Footer and every product/verdict screen: "Data from Open Food Facts (ODbL)" linking to the product page on OFF and to the ODbL.
- Product image credits: CC BY-SA, link to the OFF product page.
- Always show "data may be incomplete, check the label"; never present allergen output as medical advice.
