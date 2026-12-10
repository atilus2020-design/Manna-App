# Preact hooks: state, refs, effects (useEffect vs useLayoutEffect), external stores
Source: https://preactjs.com/guide/v11/hooks
Source: https://preactjs.com/guide/v10/hooks  (compared; the hooks content is the same apart from v11's `ref`-as-prop and the added `use` / `useEffectEvent` compat hooks)
Retrieved: 2026-12-10 (via FireCrawl scrape). Manna runs **Preact 11.3.0**, so the v11 page is the reference.

## Imports
- Core hooks come from `preact/hooks`: `useState`, `useReducer`, `useMemo`, `useCallback`, `useRef`, `useImperativeHandle`, `useContext`, `useEffect`, `useLayoutEffect`, `useErrorBoundary`, `useId`, `useDebugValue`.
- **Compat-only** hooks come from `preact/compat`: `useSyncExternalStore`, `useDeferredValue` and `useTransition` (stubs: Preact has no concurrent rendering), `useInsertionEffect`, `use`, `useEffectEvent`.

## Dependency arrays
- Preact compares each dependency with its previous value. **No array means the hook runs every render.**
- A callback that closes over state sees the value from the render it was made in (a "stale closure"). Either list the value as a dependency or use the **functional setter** `setX(prev => ...)`, which the docs recommend for performance.

## State and refs
- `useState(initial)` returns `[value, setter]`. The setter takes a value or `(current) => next`. It re-renders **only if the state is different**. That is why a controlled input that "rejects" a keystroke doesn't re-render (see 02).
- Pass a function as the initial value when it is expensive to compute.
- `useRef(init)` returns a stable `{ current }` that persists across renders and **does not cause re-renders**. Use it for DOM nodes and for "latest value" holders read inside effects or listeners.
- v11: function components receive `ref` as a normal prop (the `useImperativeHandle` example takes `{ ref }` directly).
- `useId()` returns a unique id per call, consistent between server and client render. Use it for `label for` / `aria-labelledby` / `aria-describedby`.

## useEffect vs useLayoutEffect
- `useEffect(fn, deps)` is the main side-effect hook. Return a cleanup function to undo it (unsubscribe, remove a listener). The cleanup is optional.
- `useLayoutEffect` runs "as soon as the component is diffed and **before the browser has a chance to repaint**". The docs use it for measuring DOM to avoid flicker or pop-in.
- Rule of thumb from these docs: anything that must be true in the **same frame** as the DOM change (measure, focus, open/close a native `<dialog>`) goes in `useLayoutEffect`. Subscriptions, fetches, timers and logging go in `useEffect`.
- Seen in this repo's tests (behaviour, not a doc quote): after `render()` without `act()`, layout effects have already run but passive `useEffect`s have not. `act()` from `preact/test-utils` flushes both. Passive effects run in render order, so an **earlier sibling's effect runs before a later sibling's**.

## External stores
- `useSyncExternalStore(subscribe, getSnapshot)` (from `preact/compat`) subscribes a component to a non-Preact source, such as a global store or a browser API.
- If you hand-roll a hook that subscribes in `useEffect`, the store can change **between render and subscribe**. Re-read the snapshot after subscribing and re-render if it moved. That race is Manna's real bug (fixed in `src/lib/store.ts`, commit 5170b37); `examples/store-hook/` reproduces it with a test.

## useEffectEvent (compat)
- Wraps a function so it has a **stable identity** but always sees the latest values. It can be left out of an effect's dependency array. It does the same job as the `onCloseRef.current = onClose` pattern used in `examples/modal/Modal.tsx` and `src/components/Modal.tsx`.

## useErrorBoundary
- `const [error, resetError] = useErrorBoundary(cb?)` catches errors thrown by descendants. Use it around a feature (result view, compare) so one broken product doesn't blank the app.
