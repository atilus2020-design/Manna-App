# frontend-engineer knowledge

Reference notes from official docs, plus verified examples, for the agent that builds Manna's Preact UI (result, allergy, compare, risk, alternatives, history, settings) and its client state. All files retrieved or verified **2026-12-10**.

| File | What it is for | Retrieved |
|---|---|---|
| [docs/01-preact-hooks-and-effects.md](docs/01-preact-hooks-and-effects.md) | Preact 11 hooks: deps and stale closures, `useState`/`useRef`/`useId`, **useEffect vs useLayoutEffect**, `useSyncExternalStore`, `useEffectEvent`, `useErrorBoundary` | 2026-12-10 |
| [docs/02-preact-forms-controlled-inputs.md](docs/02-preact-forms-controlled-inputs.md) | `onInput`, `FormData`, controlled vs uncontrolled, and Preact's controlled-input caveat with the ref fix | 2026-12-10 |
| [docs/03-vite-env-build-dynamic-import.md](docs/03-vite-env-build-dynamic-import.md) | `VITE_` env vars (never secrets), modes, build targets, `vite:preloadError`, dynamic import rules and chunking, transpile-only TS, CSP notes | 2026-12-10 |
| [docs/04-dialog-modal-and-inert.md](docs/04-dialog-modal-and-inert.md) | `<dialog>` + `showModal()`, Esc/`cancel`/`closedby`, `inert`, APG modal pattern (initial focus, focus return, labelling) | 2026-12-10 |
| [docs/05-aria-live-regions-and-checkbox.md](docs/05-aria-live-regions-and-checkbox.md) | `aria-live` politeness, `role="alert"`/`status`, `aria-atomic`; checkbox role, `aria-checked`, groups, tri-state | 2026-12-10 |
| [examples/README.md](examples/README.md) | How the examples were verified (commands and real output) | 2026-12-10 |
| [examples/modal/](examples/modal/) | Accessible modal on native `<dialog>` + tests (with a jsdom `showModal` polyfill) | 2026-12-10 |
| [examples/barcode-input/](examples/barcode-input/) | Controlled barcode input with check-digit validation and a `role="alert"` error + tests | 2026-12-10 |
| [examples/store-hook/](examples/store-hook/) | Store hook that re-syncs after subscribing; test reproduces the subscribe race Manna hit | 2026-12-10 |
| `examples/vitest.config.mts`, `examples/tsconfig.check.json` | Temporary configs used to run and type-check the examples | 2026-12-10 |

## Sources
- https://preactjs.com/guide/v11/hooks (compared with https://preactjs.com/guide/v10/hooks)
- https://preactjs.com/guide/v11/forms
- https://vite.dev/guide/env-and-mode
- https://vite.dev/guide/build
- https://vite.dev/guide/features
- https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/dialog
- https://developer.mozilla.org/en-US/docs/Web/API/HTMLDialogElement/showModal
- https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/inert
- https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Guides/Live_regions
- https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/checkbox_role
- https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/
- https://www.w3.org/WAI/ARIA/apg/patterns/checkbox/

Fetch notes: every page was read through the FireCrawl scrape tool. Direct requests to developer.mozilla.org and www.w3.org are refused by this session's network proxy. No page failed. Preact Signals (optional in the brief) was not covered: Manna doesn't depend on `@preact/signals`.

Precedence: Wren's flows, Sable's specs and the repo docs (`docs/06-testing-and-accessibility.md`) decide Manna's UX. These notes are platform background.
