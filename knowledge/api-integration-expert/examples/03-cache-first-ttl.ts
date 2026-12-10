// Example 03: cache-first product lookup with TTL (in-memory Map; Manna uses IndexedDB).
// Found products: fresh 7 days, then serve stale and revalidate in the background.
// "Not found": cached 24 h, so re-scanning an unknown barcode costs no API call.
// Errors are never cached. Concurrent lookups of one barcode share one request.
// Run:  node knowledge/api-integration-expert/examples/03-cache-first-ttl.ts

type Result = { status: "found"; product: { product_name?: string } } | { status: "not_found" } | { status: "error" };
interface Entry { result: Result; fetchedAt: number }

export const FRESH_MS = 7 * 24 * 60 * 60 * 1000;
export const NOT_FOUND_MS = 24 * 60 * 60 * 1000;

export function createLookup(fetchProduct: (code: string) => Promise<Result>, now: () => number) {
  const cache = new Map<string, Entry>();
  const inflight = new Map<string, Promise<Result>>();

  function load(code: string): Promise<Result> {
    const pending = inflight.get(code);
    if (pending) return pending;
    const p = fetchProduct(code)
      .then((result) => {
        if (result.status !== "error") cache.set(`off:product:${code}`, { result, fetchedAt: now() });
        return result;
      })
      .finally(() => inflight.delete(code));
    inflight.set(code, p);
    return p;
  }

  return async function lookup(code: string): Promise<{ result: Result; source: "cache" | "stale" | "network" }> {
    const hit = cache.get(`off:product:${code}`);
    if (hit) {
      const age = now() - hit.fetchedAt;
      if (hit.result.status === "not_found" && age < NOT_FOUND_MS) return { result: hit.result, source: "cache" };
      if (hit.result.status === "found" && age < FRESH_MS) return { result: hit.result, source: "cache" };
      if (hit.result.status === "found") {
        void load(code).catch(() => {}); // stale-while-revalidate
        return { result: hit.result, source: "stale" };
      }
    }
    return { result: await load(code), source: "network" };
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let t = 0;
  const calls: string[] = [];
  const fake = async (code: string): Promise<Result> => {
    calls.push(code);
    if (code === "3017624010701") return { status: "found", product: { product_name: "Nutella" } };
    if (code === "5000000000000") return { status: "error" };
    return { status: "not_found" };
  };
  const lookup = createLookup(fake, () => t);
  const day = 24 * 60 * 60 * 1000;
  const log: string[] = [];
  const step = async (label: string, code: string) => {
    const r = await lookup(code);
    log.push(`${label}: ${r.result.status}/${r.source} (network calls so far: ${calls.length})`);
    return r;
  };

  const results = [
    await step("t=0   first scan Nutella", "3017624010701"),
    await step("t=0   rescan Nutella", "3017624010701"),
  ];
  t = 6 * day; results.push(await step("t=6d  Nutella still fresh", "3017624010701"));
  t = 8 * day; results.push(await step("t=8d  Nutella stale, revalidating", "3017624010701"));
  await Promise.resolve(); await Promise.resolve();
  results.push(await step("t=8d  Nutella after revalidate", "3017624010701"));
  t = 0;
  const both = await Promise.all([lookup("0000000000000"), lookup("0000000000000")]);
  log.push(`t=0   two concurrent unknown scans -> ${both.map((b) => b.result.status).join(",")} (calls: ${calls.length})`);
  t = 23 * 60 * 60 * 1000; results.push(await step("t=23h unknown barcode cached", "0000000000000"));
  t = 25 * 60 * 60 * 1000; results.push(await step("t=25h unknown barcode expired", "0000000000000"));
  results.push(await step("error 1", "5000000000000"));
  results.push(await step("error 2 (not cached)", "5000000000000"));
  console.log(log.join("\n"));

  const sources = results.map((r) => r.source).join(",");
  const expected = "network,cache,cache,stale,cache,cache,network,network,network";
  if (sources !== expected || calls.length !== 6) {
    console.error(`FAIL: sources=${sources} calls=${calls.length}`); process.exit(1);
  }
  console.log(`ok - sources ${sources}; ${calls.length} network calls for ${results.length + 2} lookups`);
}
