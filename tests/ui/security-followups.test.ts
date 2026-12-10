import { afterEach, describe, expect, it, vi } from "vitest";
import { parseRoute } from "../../src/lib/router";
import { sanitizeProduct } from "../../src/lib/off-client";
import { knownAllergens } from "../../src/features/alternatives/recipe-api";
import { clearDeviceCaches, clearHistory, resetAll } from "../../src/lib/store";

describe("router decoding", () => {
  it("returns unknown for malformed escapes and long codes", () => {
    expect(parseRoute("/product/%E0%A4%A")).toEqual({ name: "unknown" });
    expect(parseRoute("/product/" + "1".repeat(33))).toEqual({ name: "unknown" });
    expect(parseRoute("/product/" + "1".repeat(33) + "/recipe")).toEqual({ name: "unknown" });
    expect(parseRoute("/product/3017620422003")).toEqual({ name: "product", code: "3017620422003" });
  });
});

describe("sanitizeProduct image URLs", () => {
  const img = (u: string) => sanitizeProduct({ code: "1", image_front_small_url: u }, "1").image_front_small_url;
  it("keeps https OFF image hosts only", () => {
    expect(img("https://images.openfoodfacts.org/a.jpg")).toBeDefined();
    expect(img("https://static.openfoodfacts.org/a.jpg")).toBeDefined();
    expect(img("http://images.openfoodfacts.org/a.jpg")).toBeUndefined();
    expect(img("https://evil.example/a.jpg")).toBeUndefined();
    expect(img("https://images.openfoodfacts.org.evil.example/a.jpg")).toBeUndefined();
    expect(img("javascript:alert(1)")).toBeUndefined();
    expect(img("not a url")).toBeUndefined();
  });
});

describe("recipe allergens", () => {
  it("drops unknown values", () => {
    expect(knownAllergens(["peanuts", "x", 3, "__proto__", "milk"])).toEqual(["peanuts", "milk"]);
  });
});

describe("clearing caches", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("deletes the three Cache Storage caches and survives failures", async () => {
    const del = vi.fn().mockResolvedValue(true);
    vi.stubGlobal("caches", { delete: del });
    (self as unknown as { caches: unknown }).caches = { delete: del };
    await clearDeviceCaches();
    expect(del.mock.calls.map((c) => c[0]).sort()).toEqual(["off-images", "off-products", "off-search"]);
    del.mockRejectedValue(new Error("x"));
    await expect(clearDeviceCaches()).resolves.toBeUndefined();
    del.mockClear();
    clearHistory();
    resetAll();
    await new Promise((r) => setTimeout(r, 20));
    expect(del).toHaveBeenCalled();
    delete (self as unknown as { caches?: unknown }).caches;
  });
});
