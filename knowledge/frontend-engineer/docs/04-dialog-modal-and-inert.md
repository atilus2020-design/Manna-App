# Modal dialogs: `<dialog>`, `showModal()`, `inert`, and the APG modal pattern
Source: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/dialog
Source: https://developer.mozilla.org/en-US/docs/Web/API/HTMLDialogElement/showModal
Source: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/inert
Source: https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/
Retrieved: 2026-12-10 (via FireCrawl scrape; direct requests to www.w3.org are refused by this session's proxy)

## `showModal()` (MDN; Baseline since March 2022)
- Shows the dialog in the **top layer** with a `::backdrop`. **Everything else in the document becomes inert**, as if it had the `inert` attribute. Only the containing document is blocked (a dialog inside an iframe leaves the parent page interactive).
- Throws `InvalidStateError` if the dialog is already open **non-modally** (via `show()`).
- A dialog opened with `showModal()` is exposed with implicit `aria-modal="true"`. Opened with `show()` or the `open` attribute, it is non-modal (`aria-modal="false"`). Don't toggle `open` by hand; use the methods.

## `<dialog>` behaviour (MDN)
- **Esc** closes a modal dialog by default (a "close request"). The browser fires **`cancel`** (cancelable) and then `close`. With several modals open, Esc closes only the last one.
- `closedby` attribute: `any` (light dismiss + Esc + your code), `closerequest` (Esc/back gesture + your code), `none` (your code only). Default: `closerequest` for `showModal()`, `none` otherwise.
- Other ways to close: `dialog.close(returnValue?)`, `dialog.requestClose()` (fires `cancel` first), or a `<form method="dialog">` / `formmethod="dialog"` button, which sets `returnValue` to the button's value. A `required` field blocks form-closing unless the button has `formnovalidate`.
- Initial focus: `showModal()` focuses the **first focusable descendant**. Use `autofocus` to choose explicitly. **Never put `tabindex` on `<dialog>` itself.**
- Always provide a visible close button that works without a keyboard.
- Style with `:modal`, `:open` and `::backdrop`.

## `inert` (MDN; Baseline since April 2023; Safari/iOS 15.5+)
- The element and all its flat-tree descendants can't be clicked or focused, aren't found by find-in-page, can't have text selected or edited, and are **removed from the accessibility tree**.
- A modal `<dialog>` opened with `showModal()` **escapes** inherited inertness (no other element can).
- There's no default visual cue, so you must make inert regions look inactive. For single controls use `disabled` instead.

## APG Dialog (Modal) pattern
- Content under a modal is inert, and **Tab / Shift+Tab stay inside** the dialog (wrapping first<->last). **Esc closes.**
- Initial focus: usually the first focusable element, but:
  - for structured or long content, put `tabindex="-1"` on a static element at the top (e.g. the title) and focus that;
  - for destructive final steps, focus the **least destructive** action (e.g. Cancel);
  - for simple continue/info dialogs, focus the most-used button (OK/Continue).
- On close, **return focus to the invoking element**. If it no longer exists, focus something that fits the workflow.
- Roles: the container is `role="dialog"` (native `<dialog>` provides it), with `aria-modal="true"`, labelled by `aria-labelledby` -> the visible title (or `aria-label`). `aria-describedby` is optional; leave it out when the content has lists, tables or several paragraphs.
- Only mark a dialog modal if your code really blocks interaction outside it **and** the styling obscures the content behind.
- It is "strongly recommended" that every dialog has a visible close button in its tab sequence.

## How Manna applies this
- `src/components/Modal.tsx` opens and closes the native dialog in **`useLayoutEffect`**, in the same commit that mounts or unmounts the content. This avoids a painted frame with an inert page behind an empty modal. It focuses the heading (`tabIndex=-1`) or a `[data-autofocus]` control, and returns focus to the opener on close. `ConfirmDialog` autofocuses **Cancel** (the least destructive action, per APG).
- `examples/modal/` is a stripped-down copy with tests. **jsdom 31 has no `showModal`/`close`**, so the test installs a small polyfill that models only the `open` attribute and the queued `close` event. Inertness, the top layer and focus trapping must be checked in Playwright (`tests/a11y`), not jsdom.
