# ARIA live regions, and checkboxes (`role="checkbox"` / `aria-checked`)
Source: https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Guides/Live_regions
Source: https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/checkbox_role
Source: https://www.w3.org/WAI/ARIA/apg/patterns/checkbox/
Retrieved: 2026-12-10 (via FireCrawl scrape)

## Live regions (MDN)
- `aria-live="polite"`: announced when the user is idle. This is the normal choice.
- `aria-live="assertive"`: interrupts the current announcement. Use it only for time-critical messages.
- `aria-live="off"` doesn't mean "never". Changes are announced only while focus is on or inside the element (as with `role="timer"` and `role="marquee"`).
- Announcements are **plain text**: links and buttons inside the update aren't conveyed as such.
- **Only changes are announced.** Put the live region in the **initial markup**, empty, and update its content later. If you have to create it with JS, defer the first update to a later task (e.g. `setTimeout`).
- `role="alert"` is special-cased: its content is usually announced even when it's present at load or injected dynamically. Some AT prefix it with "Alert". **Don't add `aria-live="assertive"` to `role="alert"`**: it causes double speaking in VoiceOver on iOS.
- Roles with implicit live behaviour: `log` (polite), `status` (polite; add a redundant `aria-live="polite"` for compatibility), `alert`, `progressbar`, `marquee`, `timer`.
- `aria-atomic="true"` reads the whole region, not just the changed node (e.g. "Score: 34" instead of "34"). `aria-relevant` (default `additions text`) chooses which kinds of change count.

## Checkbox (MDN role page + APG pattern)
- **First rule of ARIA:** use `<input type="checkbox">` with a `<label>`. Use `role="checkbox"` only for custom widgets.
- A custom checkbox needs `role="checkbox"`, `aria-checked` = `true` / `false` / `mixed` (kept up to date by your code), focusability (`tabindex="0"` if the element isn't natively focusable), a visible focus style, and an accessible name: visible text inside it, `aria-labelledby` -> a visible label, or `aria-label`.
- Keyboard: **Space** toggles (APG and MDN). Handle click on the box **and** its label.
- All descendants of a `checkbox` are **presentational**: a heading inside it is flattened to text.
- Groups: wrap related checkboxes in `role="group"` with `aria-labelledby` -> the group's visible label (natively, use `<fieldset>` + `<legend>`). Add `aria-describedby` for helper text.
- Tri-state: `aria-checked="mixed"` on a "select all" box when some children are checked. Activating it checks or unchecks all. (Natively, set `input.indeterminate = true` from JS.)

## How Manna applies this
- **Scan results:** announce the outcome politely (`role="status"` / `aria-live="polite"` region in the shell from first paint), e.g. "Nutella: 2 allergen warnings". Focus moves to the result heading on view change (agent rule).
- **Validation errors** (manual barcode, settings): a persistent element with `role="alert"` and no extra `aria-live`, linked from the field by `aria-describedby`. See `examples/barcode-input/`.
- **"Waiting for Open Food Facts" rate-limit notice:** polite status, not alert. It's informational, not an error.
- **Allergy checker:** native checkboxes inside `<fieldset><legend>Allergens</legend>`. A "Select all" box may use `indeterminate`. Never rely on colour alone to show the checked state.
