// A tiny external store and three ways to read it from Preact.
//
// The race (the bug Manna hit in src/lib/store.ts, fixed in commit 5170b37):
// a component renders with the store's value, but only subscribes later, in
// useEffect. Preact runs passive effects in render order, so if an earlier
// sibling's effect writes to the store first, the write happens before our
// listener exists. Nobody notifies us and we keep showing the stale value
// until something else re-renders us.
import { useEffect, useRef, useState } from "preact/hooks";
import { useSyncExternalStore } from "preact/compat";

export interface Store<T> {
  get(): T;
  set(next: T): void;
  subscribe(fn: () => void): () => void;
}

export function createStore<T>(initial: T): Store<T> {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(next) {
      if (Object.is(next, state)) return;
      state = next;
      for (const l of [...listeners]) l();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

/** BUGGY: subscribes in useEffect and never re-checks. Kept only to reproduce the race. */
export function useStoreNaive<T>(store: Store<T>): T {
  const [, bump] = useState(0);
  useEffect(() => store.subscribe(() => bump((n) => n + 1)), [store]);
  return store.get();
}

/** FIXED: after subscribing, compare with the value we rendered and re-render if it moved. */
export function useStore<T>(store: Store<T>): T {
  const [, bump] = useState(0);
  const value = store.get();
  const rendered = useRef(value);
  rendered.current = value;
  useEffect(() => {
    const unsub = store.subscribe(() => bump((n) => n + 1));
    // The store may have changed between render and subscribe (a sibling's effect ran first).
    if (!Object.is(rendered.current, store.get())) bump((n) => n + 1);
    return unsub;
  }, [store]);
  return value;
}

/** Alternative: preact/compat's useSyncExternalStore does the same re-check internally. */
export function useStoreCompat<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get);
}
