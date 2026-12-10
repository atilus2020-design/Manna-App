# IARC classification groups, and the 2023 aspartame hazard vs risk evaluation
Source: https://monographs.iarc.who.int/agents-classified-by-the-iarc/
Source: https://www.iarc.who.int/news-events/aspartame-hazard-and-risk-assessment-results-released/
Retrieved: 2026-12-10

(Both read through the FireCrawl scraper. The linked joint press release PDF, Summary of findings PDF, JECFA 96th meeting report and the Lancet Oncology article were not opened.)

## IARC groups ("Agents Classified by the IARC Monographs, Volumes 1-143", last update 4 December 2026)
| Group | Meaning | Agents |
|---|---|---|
| 1 | Carcinogenic to humans | 135 |
| 2A | Probably carcinogenic to humans | 99 |
| 2B | Possibly carcinogenic to humans | 329 |
| 3 | Not classifiable as to its carcinogenicity to humans | 498 |

IARC's own caveats on that page:
- Consult the full Monograph; "Significant new information might support a different classification."
- "For agents that have not been classified, no determination of non-carcinogenicity or overall safety should be inferred." (Same principle as Manna's Unknown != safe.)
- Lookup tool: IARC-MonDO (https://mondo.iarc.who.int/dash/) and the List of Classifications.

IARC classifies **hazard** (can it cause cancer under some circumstances, strength of evidence), not **risk** at real exposure levels.

## Aspartame, 14 July 2023 (IARC news item)
- Joint release by IARC and the FAO/WHO **JECFA**.
- IARC: citing "limited evidence" for carcinogenicity in humans, classified aspartame as **possibly carcinogenic to humans (Group 2B)**. This was IARC Monographs **Volume 134** (134th meeting).
- JECFA (96th meeting): **reaffirmed the acceptable daily intake of 40 mg/kg body weight**.

Consistent with: OFF taxonomy E951 `efsa_evaluation_adi = 40`, `efsa_evaluation_overexposure_risk = en:no` (EFSA 2013 re-evaluation). EU FIC Annex III 2.3 also requires "contains aspartame (a source of phenylalanine)" on labels (see doc 01 source).

## How Manna uses this (rules from the agent file, applied)
- Aspartame's **risk level stays Low** (EFSA `en:no`). The IARC 2B classification is shown only as a **context note**, labelled as a hazard classification, with JECFA's ADI next to it.
- Suggested wording: "IARC (2023) classed aspartame as 'possibly carcinogenic' (Group 2B, limited evidence). This is a hazard classification. JECFA kept the acceptable daily intake at 40 mg per kg body weight." No advice to avoid, no disease claim.
- The existing `src/data/chemical-overrides.json` context entry for `en:e951` cites the WHO mirror of this release (https://www.who.int/news/item/14-07-2023-aspartame-hazard-and-risk-assessment-results-released); the IARC URL above is an equivalent primary source with the same date.
