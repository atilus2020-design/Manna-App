import { describe, it, expect, beforeEach } from "vitest";
import {
  ALTERNATIVES_TTL_MS,
  NOT_FOUND_TTL_MS,
  PRODUCT_FRESH_MS,
  clearOffCache,
  dedupe,
  getCachedAlternatives,
  getCachedProduct,
  getNotFound,
  putAlternatives,
  putNotFound,
  putProduct,
} from "../src/lib/cache";
import type { OffProduct } from "../src/types";

const T0 = 1_700_000_000_000;
const nutella: OffProduct = { code: "3017624010701", product_name: "Nutella", nutriscore_grade: "e" };

beforeEach(async () => {
  await clearOffCache();
});

describe("product cache", () => {
  it("misses when empty", async () => {
    expect(await getCachedProduct("3017624010701", T0)).toBeNull();
  });

  it("is fresh for 7 days, then stale (still returned)", async () => {
    await putProduct("3017624010701", nutella, T0);
    const fresh = await getCachedProduct("3017624010701", T0 + PRODUCT_FRESH_MS - 1);
    expect(fresh).toEqual({ product: nutella, fetchedAt: T0, stale: false });
    const stale = await getCachedProduct("3017624010701", T0 + PRODUCT_FRESH_MS);
    expect(stale?.stale).toBe(true);
    expect(stale?.product).toEqual(nutella);
  });

  it("storing a product clears an old not-found entry", async () => {
    await putNotFound("3017624010701", T0);
    await putProduct("3017624010701", nutella, T0 + 1);
    expect(await getNotFound("3017624010701", T0 + 2)).toBeNull();
  });
});

describe("not-found cache", () => {
  it("lasts 24 hours", async () => {
    await putNotFound("0000000000000", T0);
    expect(await getNotFound("0000000000000", T0 + NOT_FOUND_TTL_MS - 1)).toBe(T0);
    expect(await getNotFound("0000000000000", T0 + NOT_FOUND_TTL_MS)).toBeNull();
    // expired entry is removed
    expect(await getNotFound("0000000000000", T0)).toBeNull();
  });
});

describe("alternatives cache", () => {
  it("is keyed per query and lasts 7 days", async () => {
    await putAlternatives("en:hazelnut-spreads|ab|20", [nutella], T0);
    expect(await getCachedAlternatives("en:hazelnut-spreads|ab|20", T0 + 1)).toEqual([nutella]);
    expect(await getCachedAlternatives("en:colas|ab|20", T0 + 1)).toBeNull();
    expect(await getCachedAlternatives("en:hazelnut-spreads|ab|20", T0 + ALTERNATIVES_TTL_MS)).toBeNull();
  });
});

describe("dedupe", () => {
  it("returns the same promise for the same key within 3 s", async () => {
    let calls = 0;
    const fn = () => Promise.resolve(++calls);
    const a = dedupe("product:1", fn, T0);
    const b = dedupe("product:1", fn, T0 + 2999);
    expect(b).toBe(a);
    expect(await a).toBe(1);
    const c = dedupe("product:1", fn, T0 + 3000);
    expect(c).not.toBe(a);
    expect(await c).toBe(2);
  });

  it("does not share across different keys", async () => {
    let calls = 0;
    const fn = () => Promise.resolve(++calls);
    await dedupe("product:1", fn, T0);
    await dedupe("product:2", fn, T0);
    expect(calls).toBe(2);
  });
});
