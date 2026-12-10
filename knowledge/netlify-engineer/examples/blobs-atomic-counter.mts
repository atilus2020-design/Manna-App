// Worked example: an atomic counter on Netlify Blobs with conditional writes.
//
// Blobs is "last write wins" with no locks, so a plain read-modify-write loses updates under
// concurrency. @netlify/blobs `set()` supports `onlyIfNew` (create only if absent) and
// `onlyIfMatch: etag` (write only if unchanged), returning `{ modified, etag? }`. Together with a
// strongly consistent `getWithMetadata()` this gives compare-and-swap. Manna uses the pattern for
// the daily Claude spend ceiling (netlify/functions/recipe.mts), login-failure lockout, and the
// proposal status transition pending -> committing.
//
// Run (no Netlify account needed: an in-memory fake implements the same semantics):
//   node knowledge/netlify-engineer/examples/blobs-atomic-counter.mts

/** The subset of the @netlify/blobs Store API used here. Type-checked against the real `Store`
 *  from @netlify/blobs 11.1.12: note `etag` is typed `string | undefined` there. */
export interface CounterStore {
  getWithMetadata(key: string, opts: { type: "text"; consistency?: "strong" | "eventual" }):
    Promise<{ data: string; etag?: string; metadata: Record<string, unknown> } | null>;
  set(key: string, value: string, opts?: { onlyIfNew?: boolean; onlyIfMatch?: string; metadata?: Record<string, unknown> }):
    Promise<{ modified: boolean; etag?: string }>;
}

export type Reserve = "ok" | "limit_reached" | "contended";

/**
 * Increment `key` by one unless it has reached `limit`. Retries on contention with jittered
 * backoff. Fails closed: if it cannot get a slot after `maxRetries`, it returns "contended" and
 * the caller should refuse the request (503), never proceed.
 */
export async function reserve(store: CounterStore, key: string, limit: number, maxRetries = 8): Promise<Reserve> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const cur = await store.getWithMetadata(key, { type: "text", consistency: "strong" });
    if (!cur) {
      const w = await store.set(key, "1", { onlyIfNew: true });
      if (w.modified) return "ok";
    } else {
      const used = Number.parseInt(cur.data, 10);
      if (!Number.isFinite(used) || used < 0) return "contended"; // corrupt value: fail closed
      if (used >= limit) return "limit_reached";
      if (!cur.etag) return "contended"; // cannot compare-and-swap without an ETag: fail closed
      const w = await store.set(key, String(used + 1), { onlyIfMatch: cur.etag });
      if (w.modified) return "ok";
    }
    await new Promise((r) => setTimeout(r, Math.random() * 5 * (attempt + 1)));
  }
  return "contended";
}

/** The WRONG way, for comparison: read, add, blind write. */
async function naiveIncrement(store: CounterStore, key: string): Promise<void> {
  const cur = await store.getWithMetadata(key, { type: "text", consistency: "strong" });
  await store.set(key, String((cur ? Number(cur.data) : 0) + 1));
}

// ---------------------------------------------------------------------------------------------
/** In-memory fake with Blobs semantics: ETag changes on every write; conditional writes return
 *  modified:false instead of throwing; random latency forces interleaving like real network I/O. */
export class FakeStore implements CounterStore {
  private data = new Map<string, { value: string; etag: string; metadata: Record<string, unknown> }>();
  private version = 0;
  conflicts = 0;
  private tick = () => new Promise((r) => setTimeout(r, Math.random() * 3));

  async getWithMetadata(key: string) {
    await this.tick();
    const e = this.data.get(key);
    return e ? { data: e.value, etag: e.etag, metadata: e.metadata } : null;
  }

  async set(key: string, value: string, opts: { onlyIfNew?: boolean; onlyIfMatch?: string; metadata?: Record<string, unknown> } = {}) {
    if (opts.onlyIfNew && opts.onlyIfMatch) throw new Error("onlyIfNew and onlyIfMatch are mutually exclusive");
    await this.tick();
    const existing = this.data.get(key); // check and write happen atomically, as on the server
    if (opts.onlyIfNew && existing) { this.conflicts++; return { modified: false }; }
    if (opts.onlyIfMatch !== undefined && existing?.etag !== opts.onlyIfMatch) { this.conflicts++; return { modified: false }; }
    const etag = `"${++this.version}"`;
    this.data.set(key, { value, etag, metadata: opts.metadata ?? {} });
    return { modified: true, etag };
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let failed = 0;
  const check = (name: string, ok: boolean) => { if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}`); };
  const N = 50;

  // 1. Naive read-modify-write under contention loses updates.
  const naive = new FakeStore();
  await Promise.all(Array.from({ length: N }, () => naiveIncrement(naive, "count")));
  const naiveFinal = Number((await naive.getWithMetadata("count"))!.data);
  console.log(`naive:       ${N} concurrent increments -> stored ${naiveFinal}  (lost ${N - naiveFinal})`);
  check("naive version demonstrably loses updates", naiveFinal < N);

  // 2. CAS version, limit above N: every increment lands exactly once.
  const cas = new FakeStore();
  const r1 = await Promise.all(Array.from({ length: N }, () => reserve(cas, "count", 1000, 50)));
  const ok1 = r1.filter((r) => r === "ok").length;
  const final1 = Number((await cas.getWithMetadata("count"))!.data);
  console.log(`cas:         ${N} concurrent reserves -> ok=${ok1} stored=${final1} conflicts retried=${cas.conflicts}`);
  check("no lost updates (stored == successful reserves == N)", ok1 === N && final1 === N);
  check("contention actually happened", cas.conflicts > 0);

  // 3. CAS version, limit below demand: never exceeds the cap.
  const capped = new FakeStore();
  const LIMIT = 20;
  const r2 = await Promise.all(Array.from({ length: N }, () => reserve(capped, "day:2026-12-10", LIMIT, 50)));
  const ok2 = r2.filter((r) => r === "ok").length;
  const final2 = Number((await capped.getWithMetadata("day:2026-12-10"))!.data);
  console.log(`cas + limit: ${N} requests, limit ${LIMIT} -> ok=${ok2} limit_reached=${r2.filter((r) => r === "limit_reached").length} contended=${r2.filter((r) => r === "contended").length} stored=${final2}`);
  check("cap is never exceeded", ok2 <= LIMIT && final2 === ok2);
  check("cap is reached", final2 === LIMIT);

  // 4. Low retry budget: callers get "contended" (fail closed), still no overshoot.
  const tight = new FakeStore();
  const r3 = await Promise.all(Array.from({ length: N }, () => reserve(tight, "count", 1000, 0)));
  const ok3 = r3.filter((r) => r === "ok").length;
  const final3 = Number((await tight.getWithMetadata("count"))!.data);
  console.log(`cas, 0 retries: ok=${ok3} contended=${r3.filter((r) => r === "contended").length} stored=${final3}`);
  check("with no retries, losers fail closed and stored == ok", final3 === ok3 && r3.includes("contended"));

  console.log(`\n${failed === 0 ? "all checks passed" : `${failed} check(s) failed`}`);
  process.exit(failed ? 1 : 0);
}
