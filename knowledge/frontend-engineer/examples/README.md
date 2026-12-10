# frontend-engineer: worked examples

Three small Preact + TypeScript components and hooks, each with Vitest + jsdom tests. Run on 2026-12-10 in a scratchpad copy of this folder, with the repo's `node_modules` symlinked in (Preact 11.3.0, Vitest 5.1.2, jsdom 31.0.1, TypeScript 7.0.2, Node v22.23.5). They use a **temporary** config (`vitest.config.mts`, `tsconfig.check.json`), not the repo's, and nothing is added to `src/` or `tests/`.

| Folder | What it shows |
|---|---|
| `modal/` | `Modal.tsx`: native `<dialog>` opened/closed in **`useLayoutEffect`**, focus to the heading, Esc -> `onClose` once, focus returned to the opener, visible close button (APG modal pattern). `Modal.test.tsx` **polyfills `showModal`/`close`, because jsdom 31 does not implement them** (`typeof dialog.showModal === "undefined"`). The polyfill models only the `open` attribute and the queued `close` event, not inertness, the top layer or focus trapping. |
| `barcode-input/` | `BarcodeInput.tsx`: controlled digits-only input (Preact's controlled-input caveat handled with a DOM write-back), GS1 check digit for EAN-8/UPC-A/EAN-13, persistent `role="alert"` error, `aria-describedby`, `aria-invalid` after a failed submit, focus back to the field. |
| `store-hook/` | `store.ts`: `createStore` + three hooks. `useStoreNaive` (the bug), `useStore` (re-syncs after subscribing, as in `src/lib/store.ts` since commit 5170b37), `useStoreCompat` (`preact/compat` `useSyncExternalStore`). `store.test.tsx` reproduces the race: an earlier sibling's `useEffect` writes before the later sibling subscribes. |

## How it was verified
```
$ S=/tmp/claude-0/s/945604994895/scratchpad/frontend-engineer
$ cp -r knowledge/frontend-engineer/examples/. $S/ && ln -s /home/user/Manna-App/node_modules $S/node_modules && cd $S
$ ./node_modules/.bin/tsc -p tsconfig.check.json; echo "tsc exit=$?"
tsc exit=0
$ ./node_modules/.bin/vitest run --config vitest.config.mts --reporter=verbose
 ✓ modal/Modal.test.tsx > Modal > opens with showModal in the layout phase, before passive effects run
 ✓ modal/Modal.test.tsx > Modal > is labelled by its visible heading and moves focus into the dialog
 ✓ modal/Modal.test.tsx > Modal > closes from its button and returns focus to the opener
 ✓ modal/Modal.test.tsx > Modal > Esc (cancel -> close) calls onClose once and returns focus
 ✓ barcode-input/BarcodeInput.test.tsx > validateBarcode > accepts real EAN-13 / UPC-A / EAN-8 codes
 ✓ barcode-input/BarcodeInput.test.tsx > validateBarcode > rejects empty, wrong length and bad check digit
 ✓ barcode-input/BarcodeInput.test.tsx > <BarcodeInput> > has a label and an always-present, empty alert region
 ✓ barcode-input/BarcodeInput.test.tsx > <BarcodeInput> > strips non-digits from the DOM even when state does not change
 ✓ barcode-input/BarcodeInput.test.tsx > <BarcodeInput> > shows a role=alert message, marks the field invalid and keeps focus on it
 ✓ barcode-input/BarcodeInput.test.tsx > <BarcodeInput> > submits a valid code
 ✓ store-hook/store.test.tsx > subscribe-after-render race > reproduces the bug: the naive hook keeps showing the stale value
 ✓ store-hook/store.test.tsx > subscribe-after-render race > fixed hook re-syncs right after subscribing
 ✓ store-hook/store.test.tsx > subscribe-after-render race > preact/compat useSyncExternalStore also handles it
 ✓ store-hook/store.test.tsx > subscribe-after-render race > fixed hook unsubscribes on unmount
 Test Files  3 passed (3)
      Tests  14 passed (14)
```
Result: **pass** (type-check clean, 14/14 tests).

The tests were checked to make sure they can fail (mutation checks, run on the scratch copy and then reverted):
- `useLayoutEffect` -> `useEffect` in `Modal.tsx`: the "opens ... in the layout phase" test fails (`expected "Mock" to be called 1 times, but got 0 times`).
- Removing the DOM write-back in `BarcodeInput.tsx`: the strip test fails (`expected '301a' to be '301'`).
- The store race needs no mutation: `useStoreNaive` *is* the bug, and its test asserts the stale `"before"`.

What jsdom cannot tell you: real inertness behind `showModal()`, Tab wrapping, screen reader announcements of `role="alert"`. Cover those with Playwright + axe in `tests/a11y` (owned by qa-engineer).
