# Preact forms: controlled vs uncontrolled inputs
Source: https://preactjs.com/guide/v11/forms
Retrieved: 2026-12-10 (via FireCrawl scrape)

## Basics
- Forms work as in plain HTML and JS: render controls, attach listeners, submit.
- Text inputs: listen with **`onInput`** (fires per keystroke) and read `e.currentTarget.value`.
- Checkbox and radio: the docs' examples use `onClick`; `<select>` uses `onChange`.
- `<form onSubmit>`: call `e.preventDefault()`, then read values with `new FormData(e.currentTarget)`. `e.currentTarget.reset()` clears the inputs.
- The docs advise: prefer `onSubmit` + `FormData` and keep per-field component state **only when you need it**. This reduces complexity and re-renders.

## Controlled vs uncontrolled
- Uncontrolled: `<input onInput={handler} />`. The DOM owns the value. The docs say to prefer this "whenever possible".
- Controlled: `<input value={v} onInput={handler} />`. Preact sets the value.
- **Known Preact issue:** Preact only enforces a controlled value when the component **re-renders**. If the handler doesn't change state (e.g. it rejects a 4th character, or the cleaned value equals the current state), nothing re-renders, so the DOM keeps what the user typed and drifts from state. Calling `setValue(sameValue)` doesn't help, because Preact skips re-rendering when the value hasn't changed.
- The fix in the docs: use a **ref** and write the DOM value back yourself (and restore the selection with `setSelectionRange`).

```jsx
const onInput = (e) => {
  if (e.currentTarget.value.length <= 3) setValue(e.currentTarget.value);
  else {
    const start = inputRef.current.selectionStart, end = inputRef.current.selectionEnd;
    const diff = Math.abs(e.currentTarget.value.length - value.length);
    inputRef.current.value = value;               // put the DOM back
    inputRef.current.setSelectionRange(start - diff, end - diff);
  }
};
```

## How Manna applies this
- Manual barcode entry (`src/components/ManualEntry.tsx`) is a controlled field validated on submit (8, 12, 13 or 14 digits plus check digit, via `normalizeBarcode` / `isValidBarcode` in `off-client.ts`). If it ever filters keystrokes as you type, use the pattern in `examples/barcode-input/`: clean the value, write it back to the DOM when it differs, then set state. That example's test proves the DOM write is needed: without it the field keeps `301a`. (The example accepts only 8/12/13 digits; the app also accepts GTIN-14.)
- Validation messages follow 05 (live regions). The error container should be in the DOM from the start, with `role="alert"`, linked from the field by `aria-describedby`. Set `aria-invalid` only after a failed submit.
- Settings and allergy forms that just collect values on save should be uncontrolled + `FormData`, as the docs recommend. Use controlled checkboxes only where the UI must react on each change.
