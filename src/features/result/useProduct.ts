import { useCallback, useEffect, useState } from "preact/hooks";
import { getProduct, isValidBarcode } from "../../lib/off-client";
import { isWaitingForOff, subscribeWaiting } from "../../lib/rate-limiter";
import type { ProductResult } from "../../types";

export type ProductState =
  | { kind: "loading"; slow: boolean; waiting: boolean }
  | { kind: "invalid" }
  | { kind: "result"; result: ProductResult }
  | { kind: "retrying"; secondsLeft: number };

/** Loads a product with slow-state, queue-waiting state and auto-retry after a rate limit. */
export function useProduct(code: string): { state: ProductState; retry: () => void; cancelRetry: () => void } {
  const [state, setState] = useState<ProductState>({ kind: "loading", slow: false, waiting: false });
  const [attempt, setAttempt] = useState(0);
  const [retries, setRetries] = useState(0);

  useEffect(() => {
    let alive = true;
    if (!isValidBarcode(code)) {
      setState({ kind: "invalid" });
      return;
    }
    setState({ kind: "loading", slow: false, waiting: isWaitingForOff() });
    const slow = setTimeout(() => alive && setState((s) => (s.kind === "loading" ? { ...s, slow: true } : s)), 4000);
    const unsub = subscribeWaiting((w) => alive && setState((s) => (s.kind === "loading" ? { ...s, waiting: w } : s)));
    getProduct(code, { skipDedupe: attempt > 0 })
      .then((result) => {
        if (!alive) return;
        if (result.status === "error" && result.reason === "rate_limited" && retries < 3) setState({ kind: "retrying", secondsLeft: 10 });
        else setState({ kind: "result", result });
      })
      .catch(() => alive && setState({ kind: "result", result: { status: "error", code, reason: "network", message: "" } }));
    return () => {
      alive = false;
      clearTimeout(slow);
      unsub();
    };
  }, [code, attempt]);

  // Countdown shown to the user updates every 5 s (not every second) to keep the live region quiet.
  useEffect(() => {
    if (state.kind !== "retrying") return;
    const t = setTimeout(() => {
      if (state.secondsLeft <= 5) {
        setRetries((r) => r + 1);
        setAttempt((a) => a + 1);
      } else setState({ kind: "retrying", secondsLeft: state.secondsLeft - 5 });
    }, 5000);
    return () => clearTimeout(t);
  }, [state]);

  const retry = useCallback(() => { setRetries(0); setAttempt((a) => a + 1); }, []);
  const cancelRetry = useCallback(() => setState({ kind: "result", result: { status: "error", code, reason: "rate_limited", message: "" } }), [code]);
  return { state, retry, cancelRetry };
}
