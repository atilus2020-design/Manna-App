import { afterEach, describe, expect, it } from "vitest";
import { render } from "preact";
import { act } from "preact/test-utils";
import { useEffect } from "preact/hooks";
import { createStore, useStore, useStoreCompat, useStoreNaive, type Store } from "./store";

type Hook = (s: Store<string>) => string;

/** Earlier sibling whose effect writes to the store on mount (like "mark setup done"). */
function Writer({ store }: { store: Store<string> }) {
  useEffect(() => store.set("after"), [store]);
  return null;
}
/** Later sibling that reads the store via the hook under test. */
function Reader({ store, hook }: { store: Store<string>; hook: Hook }) {
  return <output>{hook(store)}</output>;
}

let root: HTMLDivElement;
afterEach(() => {
  render(null, root);
  root.remove();
});

function mountRace(hook: Hook) {
  const store = createStore("before");
  root = document.createElement("div");
  document.body.append(root);
  // act() flushes effects in render order: Writer.set("after") runs BEFORE Reader subscribes.
  act(() =>
    render(
      <>
        <Writer store={store} />
        <Reader store={store} hook={hook} />
      </>,
      root,
    ),
  );
  return { store, shown: () => root.querySelector("output")!.textContent };
}

describe("subscribe-after-render race", () => {
  it("reproduces the bug: the naive hook keeps showing the stale value", () => {
    const { store, shown } = mountRace(useStoreNaive);
    expect(store.get()).toBe("after");
    expect(shown()).toBe("before"); // stale: the write happened before the listener existed
    act(() => store.set("later")); // only a later write heals it
    expect(shown()).toBe("later");
  });

  it("fixed hook re-syncs right after subscribing", () => {
    const { store, shown } = mountRace(useStore);
    expect(shown()).toBe("after");
    act(() => store.set("later"));
    expect(shown()).toBe("later");
  });

  it("preact/compat useSyncExternalStore also handles it", () => {
    const { store, shown } = mountRace(useStoreCompat);
    expect(shown()).toBe("after");
    act(() => store.set("later"));
    expect(shown()).toBe("later");
  });

  it("fixed hook unsubscribes on unmount", () => {
    const store = createStore("a");
    let active = 0;
    const sub = store.subscribe;
    store.subscribe = (fn) => {
      active++;
      const off = sub(fn);
      return () => {
        active--;
        return off();
      };
    };
    root = document.createElement("div");
    document.body.append(root);
    act(() => render(<Reader store={store} hook={useStore} />, root));
    expect(active).toBe(1);
    act(() => render(null, root));
    expect(active).toBe(0);
  });
});
