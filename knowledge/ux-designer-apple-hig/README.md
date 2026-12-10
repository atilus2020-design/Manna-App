# Knowledge: ux-designer-apple-hig (Wren)

Reference notes from Apple's Human Interface Guidelines and W3C WCAG 2.2 Understanding pages, plus worked UX examples for Manna. All retrieved **2026-12-10**.

## docs/
| File | What it is for | Sources | Retrieved |
|---|---|---|---|
| [01-onboarding-loading-feedback.md](docs/01-onboarding-loading-feedback.md) | Optional, fast onboarding; don't re-show after skip; permissions at first use; show something immediately; feedback matched to significance | HIG Onboarding, Loading, Feedback | 2026-12-10 |
| [02-alerts-sheets-tab-bars.md](docs/02-alerts-sheets-tab-bars.md) | When (not) to alert; alert titles/buttons; sheet buttons, detents, one at a time; tab bar rules | HIG Alerts, Sheets, Tab bars | 2026-12-10 |
| [03-writing.md](docs/03-writing.md) | Voice/tone, verbs on buttons, avoid "we", empty states, error messages, field hints | HIG Writing | 2026-12-10 |
| [04-entering-data-text-fields.md](docs/04-entering-data-text-fields.md) | Choices over typing, dynamic validation, labels vs placeholders, keyboard types, validation timing | HIG Entering data, Text fields | 2026-12-10 |
| [05-wcag-label-in-name-error-identification.md](docs/05-wcag-label-in-name-error-identification.md) | SC 2.5.3 (visible label inside accessible name) and SC 3.3.1 (errors identified in text), techniques and failures | W3C Understanding 2.5.3, 3.3.1 | 2026-12-10 |
| [06-accessibility-hig.md](docs/06-accessibility-hig.md) | Vision/hearing/mobility/cognitive guidance, 44x44 pt controls, spacing, no time-boxed UI | HIG Accessibility | 2026-12-10 |

## examples/
| File | What it shows | Verified |
|---|---|---|
| [01-first-run-allergy-setup-flow.md](examples/01-first-run-allergy-setup-flow.md) | Skippable first-run sheet: states, copy, focus order, accessibility ACs with sources | Design spec (no code); cross-checked against docs/design/flows.md §4 |
| [02-risk-label-copy-deck.md](examples/02-risk-label-copy-deck.md) | Low / Moderate / High / Extremely high / Unknown wording, SR names, not-medical-advice footer, edge cases | Design spec; cross-checked against docs/design/content.md §5 (flags "Not assessed" vs "Unknown") |
| [03-error-and-empty-states.md](examples/03-error-and-empty-states.md) | Not found, offline, invalid barcode, rate-limited "waiting politely", empty states; delivery, ARIA, ACs | Design spec; cross-checked against docs/design/content.md error table (proposes removing "we") |

## Fetch notes
- HIG pages were read from their DocC JSON (`developer.apple.com/tutorials/data/design/human-interface-guidelines/<page>.json`) because the HTML renders client-side.
- w3.org was blocked by the network proxy for direct fetch; the WCAG Understanding pages were read through FireCrawl.
- No page failed to load.
