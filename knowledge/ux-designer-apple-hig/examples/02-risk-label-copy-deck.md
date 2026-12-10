# Example: plain-language chemical-risk copy deck

A copy deck for the five additive risk levels, with "not medical advice" handling. Wording rules come from HIG Writing (docs/03: plain language, no jargon, don't mask severity, no "we") and Manna's rules (never "safe", always a source, not medical advice). The **facts behind each level** (which EFSA/regulator finding maps to which level) belong to `nutrition-data-scientist`; this deck only words them. Design spec — no code.

## Principles
1. Describe **what experts or regulators found**, never what will happen to the reader's body.
2. Same label everywhere: badge, list row, compare table, screen-reader text.
3. Every level = **icon + word + colour** (colour never alone).
4. Every detail view ends with a source link and "Not medical advice."
5. Unknown is shown as unknown — never styled like Low, never green.

## The deck
| Level (badge text) | Icon (shape) | One-line summary (list rows) | Detail sheet: "Why this level" | Screen-reader name for the badge |
|---|---|---|---|---|
| **Low** | circle-check | Reviewed by food regulators, no concern found at normal amounts. | Food safety experts reviewed {additive} and found no concern for most people at the amounts normally eaten. | "{E-number} ({name}), risk: Low" |
| **Moderate** | triangle | Experts found some risk of eating too much, or flagged it for more study. | Experts found some risk that people may eat more than the acceptable daily amount, or asked for more study of {additive}. | "…, risk: Moderate" |
| **High** | triangle-exclamation | Expert reviewers found some groups may eat more than the acceptable daily amount. | Expert reviewers found that some groups of people may eat more than the acceptable daily amount of {additive}. {Which groups, from the source.} | "…, risk: High" |
| **Extremely high** | octagon | Banned or no longer allowed as a food additive by a major regulator. | {Regulator} no longer allows {additive} in food ({year}). It may still appear in products made elsewhere or before the change. | "…, risk: Extremely high" |
| **Unknown** | circle-question | No expert evaluation found for this additive. | Manna has no expert evaluation for {additive}. Unknown does not mean low risk. | "…, risk: Unknown" |

Footer on every detail sheet, in this order:
1. Source: "{Source name}, {year}" — link text is the source name, not "click here" (HIG Writing).
2. "Additive data as of {date}."
3. "This is information, not medical advice. If you have a health condition, ask a doctor or dietitian."

## Rules for the writers
- Allowed verbs: "found", "reviewed", "no longer allows", "asked for more study". Banned: "safe", "toxic", "dangerous", "causes", "harmful", "oops".
- Numbers: write "acceptable daily amount", not "ADI", in the summary; expand once in detail: "acceptable daily intake (ADI)".
- E-numbers always with the name: "E250 (sodium nitrite)".
- Counts line on the result: "{x} High · {y} Moderate · {z} Low"; include Unknown when > 0: "· {u} Unknown".
- Contrast and badges: Sable's tokens (`--risk-*-fg/bg`) — each pair ≥ 4.5:1.

## Edge cases
| Case | Copy |
|---|---|
| No additives listed | "No additives listed." + "Additive data comes from the ingredient list on Open Food Facts." (Never "No additives" — the list may be incomplete.) |
| Ingredient list missing | "No ingredient list yet, so additives can't be checked." Level shown: Unknown |
| Mixed sources disagree | Show the higher level; detail lists both sources |
| Banned in one region only | "Extremely high" + detail names the region: "No longer allowed in the EU ({year})." (year and region from nutrition-data-scientist's cited source) |

## Open decision (flag to orchestrator)
`docs/design/content.md` currently labels the unknown level **"Not assessed"**. This deck uses **"Unknown"** (shorter, matches the agent brief's five levels and the "unknown is never safe" rule). Pick one and use it everywhere; if "Not assessed" stays, keep the sentence "Not assessed does not mean low risk."
