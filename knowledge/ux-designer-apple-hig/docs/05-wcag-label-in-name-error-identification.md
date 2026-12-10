# WCAG 2.2: 2.5.3 Label in Name and 3.3.1 Error Identification
Source: https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html
Source: https://www.w3.org/WAI/WCAG22/Understanding/error-identification.html
Retrieved: 2026-12-10

w3.org was blocked for direct fetch by the network proxy; both pages were read through the FireCrawl scrape tool.

## SC 2.5.3 Label in Name (Level A)
**Text:** "For user interface components with labels that include text or images of text, the name contains the text that is presented visually." Note: "A best practice is to have the text of the label at the start of the name."

Key points
- Purpose: speech-input users say what they see ("click Look up"); if the accessible name differs, the command fails. Also helps text-to-speech users.
- Applies only where a **visible text label exists**. A control with visible label text but **no** accessible name fails 2.5.3 too (and 4.1.2).
- **What counts as the label**: conservatively, the adjacent text — left of (or above) text inputs and dropdowns, right of checkboxes/radios, **inside buttons and tabs**, below icon buttons.
- **Placeholder text is not a label.**
- Headings, instructions and group labels (`legend`, `role=group`) are normally *not* the label; they may be part of the description.
- `aria-label` / `aria-labelledby` **override** the visible text in the name calculation — the main way mismatches happen. `aria-describedby` is not part of the name.
- **Case and most punctuation don't matter** ("first name" matches "First Name:"; "Next" matches "Next…").
- Symbolic characters (B / I icons, ">" as an arrow) are not text labels. Maths expressions are, and should not be rewritten in words.
- Text in parentheses usually isn't spoken as part of the name; if it carries required info (e.g. "required"), expose it some other way.
- Sufficient techniques: **G208** include the visible label text in the name; **G211** match the name to the label. Failures: **F96** name doesn't contain the visible label; **F111** visible label but no name. (Advisory: words out of order is a potential failure.)
- Example from the page: name "Search for a value" starting with visible "Search" is fine.

## SC 3.3.1 Error Identification (Level A)
**Text:** "If an input error is automatically detected, the item that is in error is identified and the error is described to the user in text."

Key points
- Not enough to redisplay the form; users must know an error happened and what's wrong.
- **Input error** = required info omitted, or value outside the format / allowed values (e.g. digits field with letters, impossible dates).
- Must be **in text**. Colour, icons or highlighting are welcome **in addition**.
- How to fix it is 3.3.3 Error Suggestion; one message can do both ("Please provide a valid email address in the format name@domain.com").
- If the page silently clamps a value, that change still has to be described.
- Programmatic links (aria-invalid, aria-describedby) aren't required by 3.3.1 but are covered by 4.1.2 / 1.3.1.
- Display method isn't mandated: summary at top, inline next to fields, alert or dialog are all acceptable.
- **Native HTML validation** meets 3.3.1 but has drawbacks: messages may vanish or not scroll, **don't enlarge with zoom**, are generic (may miss 3.3.3), and show only the first error at a time.
- Sufficient techniques include G83 (required field text), G84 (not in allowed list), G85 (outside format), ARIA18 (alertdialog), G139 (jump to errors), SCR18, SCR32 (client-side validation adding error text to the DOM), G199 (success feedback).

## For Manna (interpretation)
- Button and link names = their visible text. If an icon button needs extra context, put the visible word first: visible "Add" → name "Add Nutella to compare" (starts with "Add", G208). The repo's e2e tests already use names like `/^Add .* to compare$/`.
- Allergen chips: visible "Peanuts" → name must contain "Peanuts"; state comes from `aria-pressed`, not from changing the name to "Peanuts, selected".
- Verdict banner role="alert" text must match the visible title exactly ("Contains peanuts").
- Barcode errors: own-DOM error text next to the field + `aria-invalid="true"` + `aria-describedby` → the error id; do not rely on native `setCustomValidity` bubbles (don't zoom, may vanish).
- QA can automate 2.5.3 with axe rule `label-content-name-mismatch` (see knowledge/qa-engineer).
