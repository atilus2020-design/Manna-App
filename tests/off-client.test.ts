import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  OFF_BASE,
  OffRequestError,
  backoffDelay,
  createOffClient,
  isValidBarcode,
  normalizeBarcode,
  sanitizeProduct,
  type OffClientDeps,
} from "../src/lib/off-client";
import { clearOffCache, putProduct, putNotFound, PRODUCT_FRESH_MS } from "../src/lib/cache";
import { OFF_PRODUCT_FIELDS } from "../src/types";

import nutella from "./fixtures/off/nutella-3017624010701.json";
import coke from "./fixtures/off/coca-cola-5449000000996.json";
import ham from "./fixtures/off/ham-e250-3095758914010.json";
import monster from "./fixtures/off/monster-energy-5060337500401.json";
import bueno from "./fixtures/off/kinder-bueno-8000500037560.json";
import notFound from "./fixtures/off/not-found-0000000000000.json";
import hazelnutSearch from "./fixtures/off/search-hazelnut-spreads-ab.json";

const T0 = 1_700_000_000_000;

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;

function setup(handler: Handler, extra: Partial<OffClientDeps> = {}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => handler(String(input), init));
  const sleeps: number[] = [];
  let clock = T0;
  const acquires = { product: 0, search: 0 };
  const client = createOffClient({
    fetch: fetchMock as unknown as typeof fetch,
    now: () => clock,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    random: () => 0.5,
    productLimiter: { acquire: async () => void acquires.product++ },
    searchLimiter: { acquire: async () => void acquires.search++ },
    baseUrl: "https://off.test",
    authHeader: undefined,
    ...extra,
  });
  return {
    client,
    fetchMock,
    sleeps,
    acquires,
    setNow: (t: number) => (clock = t),
  };
}

// Belt and braces: any accidental real network call fails the test.
const realFetch = globalThis.fetch;
beforeEach(async () => {
  await clearOffCache();
  globalThis.fetch = (() => {
    throw new Error("Tests must not hit the network");
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("barcodes", () => {
  it("validates EAN-13, EAN-8, UPC-A and GTIN-14 check digits", () => {
    expect(isValidBarcode("3017624010701")).toBe(true); // Nutella
    expect(isValidBarcode("5449000000996")).toBe(true); // Coca-Cola
    expect(isValidBarcode("96385074")).toBe(true); // EAN-8
    expect(isValidBarcode("036000291452")).toBe(true); // UPC-A
    expect(isValidBarcode("10012345000017")).toBe(true); // GTIN-14
    expect(isValidBarcode("3017624010702")).toBe(false); // bad check digit
    expect(isValidBarcode("1234567")).toBe(false); // too short
    expect(isValidBarcode("123456789012345")).toBe(false); // too long
    expect(isValidBarcode("30176240107a1")).toBe(false);
    expect(isValidBarcode("")).toBe(false);
  });

  it("normalizes separators, UPC-A and leading-zero GTIN-14", () => {
    expect(normalizeBarcode(" 3017 6240-10701 ")).toBe("3017624010701");
    expect(normalizeBarcode("036000291452")).toBe("0036000291452");
    expect(normalizeBarcode("03017624010701")).toBe("3017624010701");
    expect(normalizeBarcode("96385074")).toBe("96385074");
    expect(isValidBarcode(normalizeBarcode("036000291452"))).toBe(true);
  });
});

describe("config", () => {
  it("uses staging in dev/test builds", () => {
    expect(OFF_BASE).toBe(import.meta.env.DEV ? "https://world.openfoodfacts.net" : "https://world.openfoodfacts.org");
  });
});

describe("getProduct", () => {
  it("returns a found product from the v3 fixture, requesting only Manna's fields", async () => {
    const { client, fetchMock, acquires } = setup(() => json(nutella));
    const r = await client.getProduct("3017624010701");
    expect(r.status).toBe("found");
    if (r.status !== "found") return;
    expect(r.fromCache).toBe(false);
    expect(r.fetchedAt).toBe(T0);
    expect(r.product.product_name).toBe("Nutella");
    expect(r.product.allergens_tags).toEqual(["en:nuts"]);
    expect(r.product.traces_tags).toEqual(["en:milk", "en:nuts", "en:soybeans"]);
    expect(r.product.nova_group).toBeUndefined(); // absent stays unknown, not zero
    expect(r.product.nutriments?.["sugars_100g"]).toBe(56.3);
    expect(r.product).not.toHaveProperty("product_quantity"); // extra fields dropped
    const url = new URL(fetchMock.mock.calls[0][0] as string);
    expect(url.origin + url.pathname).toBe("https://off.test/api/v3/product/3017624010701");
    expect(url.searchParams.get("fields")).toBe(OFF_PRODUCT_FIELDS.join(","));
    expect(acquires.product).toBe(1);
  });

  it.each([
    ["Coca-Cola", "5449000000996", coke, (p: any) => expect(p.additives_tags).toEqual(["en:e150d"])],
    ["ham with E250", "3095758914010", ham, (p: any) => expect(p.additives_tags).toContain("en:e250")],
    ["Monster (many additives, drink)", "5060337500401", monster, (p: any) => expect(p.additives_tags).toHaveLength(6)],
    ["Kinder Bueno (prepared-only nutriments)", "8000500037560", bueno, (p: any) => {
      expect(p.allergens_tags).toEqual(["en:gluten", "en:milk", "en:nuts", "en:soybeans"]);
      expect(p.nutriments["sugars_100g"]).toBeUndefined();
    }],
  ])("parses %s", async (_name, code, fixture, check) => {
    const { client } = setup(() => json(fixture));
    const r = await client.getProduct(code);
    expect(r.status).toBe("found");
    if (r.status === "found") {
      expect(r.product.code).toBe(code);
      expect(r.product.nova_group).toBe(4);
      check(r.product);
    }
  });

  it("maps the real 404 not-found response to not_found and caches it for 24 h", async () => {
    const { client, fetchMock, setNow } = setup(() => json(notFound, 404));
    const r = await client.getProduct("0000000000000");
    expect(r).toEqual({ status: "not_found", code: "0000000000000", fetchedAt: T0, fromCache: false });
    expect(fetchMock).toHaveBeenCalledTimes(1); // 404 is not retried

    setNow(T0 + 60 * 60 * 1000);
    const again = await client.getProduct("0000000000000");
    expect(again).toEqual({ status: "not_found", code: "0000000000000", fetchedAt: T0, fromCache: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    setNow(T0 + 24 * 60 * 60 * 1000);
    await client.getProduct("0000000000000");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("rejects invalid barcodes without a network call", async () => {
    const { client, fetchMock } = setup(() => json(nutella));
    const r = await client.getProduct("3017624010702");
    expect(r).toMatchObject({ status: "error", reason: "invalid_barcode" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("serves fresh cache without a network call", async () => {
    const { client, fetchMock, setNow } = setup(() => json(nutella));
    await client.getProduct("3017624010701");
    setNow(T0 + 10_000);
    const r = await client.getProduct("3017624010701");
    expect(r).toMatchObject({ status: "found", fromCache: true, fetchedAt: T0 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("stale-while-revalidate: returns stale cache immediately and refreshes in the background", async () => {
    await putProduct("3017624010701", { code: "3017624010701", product_name: "Old Nutella" }, T0);
    const { client, fetchMock, setNow } = setup(() => json(nutella));
    setNow(T0 + PRODUCT_FRESH_MS + 1);
    const r = await client.getProduct("3017624010701");
    expect(r).toMatchObject({ status: "found", fromCache: true, fetchedAt: T0 });
    if (r.status === "found") expect(r.product.product_name).toBe("Old Nutella");
    await client.whenIdle();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    setNow(T0 + PRODUCT_FRESH_MS + 10_000);
    const fresh = await client.getProduct("3017624010701");
    expect(fresh).toMatchObject({ status: "found", fromCache: true, fetchedAt: T0 + PRODUCT_FRESH_MS + 1 });
    if (fresh.status === "found") expect(fresh.product.product_name).toBe("Nutella");
  });

  it("dedupes the same barcode within 3 s to one in-flight request", async () => {
    let resolve!: (r: Response) => void;
    const { client, fetchMock, setNow } = setup(() => new Promise<Response>((r) => (resolve = r)));
    const a = client.getProduct("3017624010701");
    setNow(T0 + 1500);
    const b = client.getProduct("3017624010701");
    expect(b).toBe(a);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    resolve(json(nutella));
    expect((await a).status).toBe("found");
  });

  it("retries 503 with exponential backoff and jitter, then succeeds", async () => {
    let n = 0;
    const { client, fetchMock, sleeps, acquires } = setup(() => (++n < 3 ? json({}, 503) : json(nutella)));
    const r = await client.getProduct("3017624010701");
    expect(r.status).toBe("found");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(acquires.product).toBe(3); // every attempt is rate limited
    expect(sleeps).toEqual([backoffDelay(1, () => 0.5), backoffDelay(2, () => 0.5)]);
    expect(sleeps[1]).toBeGreaterThan(sleeps[0]);
  });

  it("gives up after 3 tries on 429 → rate_limited, and honours Retry-After", async () => {
    const { client, fetchMock, sleeps } = setup(() => json({}, 429, { "Retry-After": "10" }));
    const r = await client.getProduct("3017624010701");
    expect(r).toMatchObject({ status: "error", reason: "rate_limited" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(sleeps).toEqual([10_000, 10_000]);
  });

  it("maps repeated 5xx to server and network failures to network", async () => {
    const s = setup(() => json({}, 500));
    expect(await s.client.getProduct("3017624010701")).toMatchObject({ status: "error", reason: "server" });
    expect(s.fetchMock).toHaveBeenCalledTimes(3);

    const n = setup(() => {
      throw new TypeError("Failed to fetch");
    });
    expect(await n.client.getProduct("5449000000996")).toMatchObject({ status: "error", reason: "network" });
    expect(n.fetchMock).toHaveBeenCalledTimes(3);
  });

  it("never retries other 4xx", async () => {
    const { client, fetchMock, sleeps } = setup(() => json({ status: "failure" }, 400));
    const r = await client.getProduct("3017624010701");
    expect(r).toMatchObject({ status: "error", reason: "server" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sleeps).toEqual([]);
  });

  it("does not cache errors", async () => {
    let fail = true;
    const { client, fetchMock, setNow } = setup(() => (fail ? json({}, 503) : json(nutella)));
    expect((await client.getProduct("3017624010701")).status).toBe("error");
    fail = false;
    setNow(T0 + 5000); // outside dedupe window
    expect((await client.getProduct("3017624010701")).status).toBe("found");
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("sends basic auth only when configured (staging)", async () => {
    const { client, fetchMock } = setup(() => json(nutella), { authHeader: "Basic b2ZmOm9mZg==" });
    await client.getProduct("3017624010701");
    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Basic b2ZmOm9mZg==");

    const p = setup(() => json(nutella));
    await p.client.getProduct("5449000000996");
    expect((p.fetchMock.mock.calls[0][1]?.headers as Record<string, string>).Authorization).toBeUndefined();
  });
});

describe("getProducts", () => {
  it("uses cache for known codes and one v2 search code=A,B for the rest", async () => {
    await putProduct("3017624010701", { code: "3017624010701", product_name: "Nutella" }, T0);
    const { client, fetchMock, acquires } = setup(() =>
      json({ count: 2, page: 1, page_size: 2, skip: 0, products: [ham.product, coke.product] }),
    );
    const list = await client.getProducts(["5449000000996", "3017624010701", "3095758914010", "bad", "5449000000996"]);
    expect(list.map((p) => p.code)).toEqual(["5449000000996", "3017624010701", "3095758914010"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(acquires.search).toBe(1);
    const url = new URL(fetchMock.mock.calls[0][0] as string);
    expect(url.pathname).toBe("/api/v2/search");
    expect(url.searchParams.get("code")).toBe("5449000000996,3095758914010");
    expect(url.searchParams.get("fields")).toBe(OFF_PRODUCT_FIELDS.join(","));

    // now everything is cached
    await client.getProducts(["5449000000996", "3095758914010"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("skips codes cached as not found and throws OffRequestError on failure", async () => {
    await putNotFound("0000000000000", T0);
    const { client, fetchMock } = setup(() => json({}, 503));
    expect(await client.getProducts(["0000000000000"])).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(client.getProducts(["5449000000996"])).rejects.toBeInstanceOf(OffRequestError);
    await expect(client.getProducts(["5449000000996"])).rejects.toMatchObject({ reason: "server" });
  });
});

describe("searchAlternatives", () => {
  it("queries v2 search by category and grade, sorted by unique scans, and caches 7 days", async () => {
    const { client, fetchMock, acquires, setNow } = setup(() => json(hazelnutSearch));
    const list = await client.searchAlternatives({ categoryTag: "en:hazelnut-spreads", maxGrade: "b", pageSize: 5 });
    expect(list).toHaveLength(5);
    expect(list[0].code).toBe("3330720238610"); // 304 scans first
    const scans = list.map((p) => p.unique_scans_n ?? 0);
    expect([...scans].sort((a, b) => b - a)).toEqual(scans);
    expect(list.every((p) => p.nutriscore_grade === "a" || p.nutriscore_grade === "b")).toBe(true);

    const url = new URL(fetchMock.mock.calls[0][0] as string);
    expect(url.pathname).toBe("/api/v2/search");
    expect(url.searchParams.get("categories_tags_en")).toBe("hazelnut-spreads");
    expect(url.searchParams.get("nutrition_grades_tags")).toBe("a|b");
    expect(url.searchParams.get("sort_by")).toBe("unique_scans_n");
    expect(url.searchParams.get("page_size")).toBe("5");
    expect(url.searchParams.get("fields")).toContain("unique_scans_n");
    expect(acquires.search).toBe(1);

    setNow(T0 + 6 * 24 * 60 * 60 * 1000);
    await client.searchAlternatives({ categoryTag: "en:hazelnut-spreads", maxGrade: "b", pageSize: 5 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    setNow(T0 + 7 * 24 * 60 * 60 * 1000);
    await client.searchAlternatives({ categoryTag: "en:hazelnut-spreads", maxGrade: "b", pageSize: 5 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("uses categories_tags for non-English tags and defaults grade to a|b", async () => {
    const { client, fetchMock } = setup(() => json({ count: 0, products: [] }));
    expect(await client.searchAlternatives({ categoryTag: "fr:pates-a-tartiner" })).toEqual([]);
    const url = new URL(fetchMock.mock.calls[0][0] as string);
    expect(url.searchParams.get("categories_tags")).toBe("fr:pates-a-tartiner");
    expect(url.searchParams.get("nutrition_grades_tags")).toBe("a|b");
    expect(url.searchParams.get("page_size")).toBe("20");
  });

  it("throws OffRequestError after retries", async () => {
    const { client, fetchMock } = setup(() => json({}, 429));
    await expect(client.searchAlternatives({ categoryTag: "en:colas" })).rejects.toMatchObject({ reason: "rate_limited" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe("sanitizeProduct", () => {
  it("treats every field as optional and drops wrong types", () => {
    const p = sanitizeProduct(
      { product_name: "", nova_group: "3", allergens_tags: ["en:milk", 5], nutrient_levels: { sugars: "high", foo: "x" }, nutriments: { a: 1, b: null } },
      "123",
    );
    expect(p).toEqual({ code: "123", nova_group: 3, allergens_tags: ["en:milk"], nutrient_levels: { sugars: "high" }, nutriments: { a: 1 } });
    expect(sanitizeProduct(null, "1")).toEqual({ code: "1" });
  });
});
