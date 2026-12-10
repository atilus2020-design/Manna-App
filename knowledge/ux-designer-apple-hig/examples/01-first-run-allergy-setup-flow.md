# Example: first-run allergy setup flow spec (skippable)

What good looks like for a Wren flow hand-off: purpose, entry/exit, states, exact copy, focus order, accessibility acceptance criteria and HIG/WCAG traceability. It refines §4 of `docs/design/flows.md` (it does not replace it). Design spec — no code to run; the acceptance criteria are written so `qa-engineer` can turn each into a Playwright assertion.

## Purpose and constraints
- Let a person tell Manna which allergens to flag, in **≤ 3 taps**, **skippable in 1 tap**, editable any time in Settings. No account; stays on the device.
- HIG Onboarding: "fast, fun, and optional"; if skipped, **don't show again**, keep it findable (Settings). Postpone non-essential setup (diet toggles live in Settings). (docs/01)
- HIG Sheets: scoped task related to the current context → sheet over Scan; Cancel-role leading, Done-role trailing; one sheet at a time; swipe-down dismiss = Skip. (docs/02)
- Camera permission is **not** requested here; it's requested when the person taps "Turn on camera" (HIG: ask at first use).

## Entry and exit
| Trigger | Result |
|---|---|
| First launch (`setupSeen` flag absent) | Sheet opens over Scan; camera stays off |
| "Set up allergies" on a `no_profile` verdict | Same sheet, opened from the result; on close, return to that result and recompute the verdict |
| Settings › Your allergies | **Not this sheet** — inline chips with immediate save |
| Save / Skip / Esc / swipe down | Sheet closes, `setupSeen = true`, never auto-shown again |

## States
| State | What's on screen | Primary button | Notes |
|---|---|---|---|
| S0 Open, none selected | Title, intro, 14 chips (none pressed), helper text | **"Save and start scanning"** (enabled) | Save with nothing = same as Skip (empty profile, verdict `no_profile`). Not disabled: HIG suggests enabling Continue only after required data, but nothing is *required* here |
| S1 One or more selected | Chips show check icon + fill; status line "Selected: 2" (polite live region) | same | Count text updates on each toggle |
| S2 Saving | Button shows "Saving…" for < 300 ms; no spinner needed | disabled while saving | localStorage write is synchronous in practice |
| S3 Storage unavailable (private mode) | Inline message under chips: "Allergy settings can't be saved in this browser mode. Verdicts will use them until you close Manna." | "Start scanning" | No alert (HIG: avoid alerts for non-actionable info) |
| S4 Closed | Focus moves to Scan view `h1` ("Scan a barcode"); if opened from a result, to the verdict heading | — | WCAG focus management per agent rule |

## Copy (sentence case throughout)
| Element | Text |
|---|---|
| Sheet title (h1, dialog name) | Welcome to Manna |
| Intro | Choose the allergens to look out for. This stays on this phone. |
| Group label (visually hidden is OK; it's a group label, not a control label) | Allergens |
| Chips (visible text = accessible name) | Peanuts · Tree nuts · Milk · Eggs · Gluten · Soy · Sesame · Fish · Crustaceans · Molluscs · Mustard · Celery · Sulphites · Lupin |
| Status | Selected: {n} |
| Primary | Save and start scanning |
| Secondary (leading / Cancel role) | Skip for now |
| Footer | You can change this any time in Settings. |
| Disclaimer line | Manna reads ingredient lists from Open Food Facts. Always check the label. |

Copy choices traced to HIG Writing (docs/03): verbs on buttons; no "we"; no possessive needed ("Allergens", not "Your allergens"); "Always check the label" because Manna never says "safe".

Note: the current `docs/design/flows.md` intro says "Tell us what to look out for" — "us" is the "we" form HIG advises against; the line above is the proposed replacement.

## Focus and reading order
1. Dialog opens → focus on the **h1** "Welcome to Manna" (`tabindex="-1"`), so VoiceOver reads title then intro.
2. Tab order: chip 1 … chip 14 → "Save and start scanning" → "Skip for now".
3. Esc → Skip. Swipe-down → Skip. Focus trapped in the dialog while open (`<dialog>` modal).
4. On close → focus to the destination view's h1 (S4).

## Accessibility acceptance criteria (for qa-engineer)
| # | Criterion | Source |
|---|---|---|
| AC1 | `getByRole('dialog', { name: 'Welcome to Manna' })` is visible on first launch and **absent** on second launch after Skip | HIG Onboarding |
| AC2 | Each chip is `getByRole('button', { name: 'Peanuts' })` etc. with `aria-pressed` toggling; name never changes with state | WCAG 2.5.3, 4.1.2 |
| AC3 | Selected state shows a check icon in addition to fill (visual review + no colour-only meaning) | WCAG 1.4.1, HIG Color |
| AC4 | One allergen + save = 2 taps; skip = 1 tap | Agent rule |
| AC5 | Esc closes the sheet and behaves like Skip | HIG Alerts/Sheets cancel routes |
| AC6 | After close, focused element is the destination `h1` | Agent rule |
| AC7 | axe: zero serious/critical violations with the sheet open, light and dark | QA gate |
| AC8 | Chip touch targets ≥ 44x44 CSS px; works at 320 px width and 200 % zoom without horizontal scroll | HIG Accessibility, agent rule |
| AC9 | Camera permission is not requested while the sheet is open | HIG Onboarding (permissions at first use) |
