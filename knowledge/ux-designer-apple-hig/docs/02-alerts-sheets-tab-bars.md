# Alerts, Sheets and Tab bars (Apple HIG)
Source: https://developer.apple.com/design/human-interface-guidelines/alerts
Source: https://developer.apple.com/design/human-interface-guidelines/sheets
Source: https://developer.apple.com/design/human-interface-guidelines/tab-bars
Retrieved: 2026-12-10

Read from the DocC JSON behind each page. Only iOS/iPadOS and cross-platform guidance is summarised.

## Alerts
**When**
- Use sparingly; only essential info and useful actions.
- Don't use an alert merely to inform; show non-actionable info in context (Mail's connection indicator).
- Don't alert for common, **undoable** actions even if destructive; do alert for **uncommon, irreversible** destructive actions.
- **Don't show an alert at app start** (e.g. no network): show cached/placeholder data plus a non-intrusive label.

**Content** — title, optional message, **up to three buttons** (iOS can add a text field).
- Direct, neutral, approachable tone; don't be oblique, accusatory, or mask severity.
- Title: clear, specific, ≤ 2 lines; never "Error" or "Error 329347 occurred". Complete sentence → sentence case + ending punctuation; fragment → title case, no punctuation.
- Message only if it adds value; short complete sentences.
- Don't explain the buttons; if you must, say "choose" and quote the exact title without quotes.

**Buttons**
- One- or two-word verbs tied to the alert ("View All", "Reply", "Ignore"). "OK" only for purely informational alerts; avoid "Yes"/"No".
- Always "**Cancel**" for the button that cancels.
- Most likely/default button on the **trailing** side (or top of a stack); Cancel on the leading side (or bottom).
- **Destructive style** only when the destructive action wasn't what the person deliberately chose (Empty Trash alert doesn't style Empty Trash as destructive).
- With a destructive action, include Cancel; Cancel is **not** the default. To make people read, make no button default. A single default button → "Done", not "Cancel".
- Other cancel routes: Esc / Command-period on keyboards.
- iOS: use an **action sheet**, not an alert, to offer choices related to an intentional action; avoid alerts that scroll.

## Sheets
- For a **scoped task closely related to the current context**; then return to the parent.
- Buttons: **Cancel/Close** (dismiss without saving), **Done** (dismiss after completing/saving), **Back** (previous step; does not dismiss). Avoid showing all three together.
- Pair **Done with Cancel** (or Back) — Done alone implies completing is the only way out.
- **One sheet at a time**; close the first before opening another.
- Complex or long flows → full-screen modal instead of a sheet.
- iOS placement: single-view sheet → Cancel at the **leading** edge of the top toolbar, Done at the **trailing** edge. Multi-step: placement varies per step.
- Detents: **large** (full) and **medium** (~half). Medium supports progressive disclosure; content that needs full height (compose) uses large only.
- Include a **grabber** in resizable sheets (works with VoiceOver too).
- **Swipe down to dismiss**; if there are unsaved changes, confirm with an action sheet.

## Tab bars
- For **navigation between top-level sections**, not actions (use a toolbar for actions).
- Keep it **visible** across sections (hidden only under a modal).
- Few tabs; avoid overflow "More" tab.
- **Don't disable or hide tabs** when content is unavailable; explain why the section is empty.
- **Labels**, single words where possible; filled icons for consistency.
- **Badges** (red oval, number or "!") only for critical information.
- Avoid tab label colours similar to colourful content backgrounds; prefer monochrome or a distinct accent.
- iOS: floats at the bottom on Liquid Glass; can minimise on scroll; may include a search tab at the trailing end.
- iPadOS: near the top, can convert to a sidebar; default list ≤ 5 tabs if customisable.

## For Manna (interpretation)
- Tabs: Scan · History · Compare · Settings — single-word labels, icon + text, never disabled (empty Compare explains "Compare up to 4 products").
- Allergy setup and additive detail are sheets (scoped, related to current view). Setup sheet has **Skip** (leading, acts as Cancel) and **Save** (trailing, Done role); Esc = Skip.
- "Clear history" is uncommon and irreversible → alert with destructive "Clear history" + "Cancel" (Cancel not default per HIG; repo flow currently puts default focus on Cancel, which is focus, not a default/Return action — keep it that way).
- No alert on launch when offline: show history/cached copy + an inline "Offline" label.
