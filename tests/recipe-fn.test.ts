// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createMock, blobData, getStoreMock } = vi.hoisted(() => {
  const blobData = new Map<string, unknown>();
  const store = {
    get: vi.fn(async (key: string, opts?: { type?: string }) => {
      if (!blobData.has(key)) return null;
      const v = blobData.get(key);
      return opts?.type === "json" ? v : String(v);
    }),
    set: vi.fn(async (key: string, value: string) => {
      blobData.set(key, value);
    }),
    setJSON: vi.fn(async (key: string, value: unknown) => {
      blobData.set(key, value);
    }),
  };
  return {
    createMock: vi.fn(),
    blobData,
    getStoreMock: vi.fn(() => store),
  };
});

vi.mock("@anthropic-ai/sdk", () => {
  class Anthropic {
    beta = { messages: { create: createMock } };
    constructor(_opts?: unknown) {}
  }
  return { default: Anthropic };
});

vi.mock("@netlify/blobs", () => ({ getStore: getStoreMock }));

import handler, { cacheKey, config, MAX_BODY_BYTES } from "../netlify/functions/recipe.mts";

const ORIGIN = "https://manna.example";

const validBody = {
  productName: "Choco Crunch Cereal",
  category: "en:breakfast-cereals",
  ingredientsText: "sugar, wheat flour, cocoa, palm oil",
  nutrientLevels: { sugars: "high", salt: "moderate" },
  additives: ["en:e322"],
  allergens: ["milk", "gluten"],
};

const recipe = {
  title: "Oat and cocoa crunch",
  servings: 4,
  ingredients: [{ item: "rolled oats (certified gluten-free)", amount: "200 g" }],
  steps: ["Mix", "Bake at 160 C for 20 min"],
  swaps: [{ from: "sugar", to: "mashed banana", why: "less added sugar" }],
  allergenNotes: "Avoids milk and gluten. Check every label.",
  disclaimer: "Not medical advice.",
};

function req(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`${ORIGIN}/api/recipe`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN, ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function claudeReply(stop_reason: string, text = JSON.stringify(recipe)) {
  return {
    id: "msg_test",
    model: "claude-opus-5-5",
    stop_reason,
    content: stop_reason === "refusal" ? [] : [{ type: "text", text }],
  };
}

beforeEach(() => {
  blobData.clear();
  createMock.mockReset();
  process.env.ANTHROPIC_API_KEY = "test-key-not-real";
  delete process.env.RECIPE_DAILY_LIMIT;
});

afterEach(() => {
  delete process.env.ANTHROPIC_API_KEY;
});

describe("POST /api/recipe", () => {
  it("declares path, POST-only and a per-IP rate limit", () => {
    expect(config.path).toBe("/api/recipe");
    expect(config.method).toBe("POST");
    expect(config.rateLimit).toMatchObject({ windowLimit: 10, windowSize: 60 });
  });

  it("returns 503 recipe_unavailable when ANTHROPIC_API_KEY is missing", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const res = await handler(req(validBody));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "recipe_unavailable" });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(createMock).not.toHaveBeenCalled();
  });

  it("returns 413 for bodies over 8 KB", async () => {
    const big = { ...validBody, ingredientsText: "x".repeat(MAX_BODY_BYTES + 10) };
    const res = await handler(req(big));
    expect(res.status).toBe(413);
    expect(createMock).not.toHaveBeenCalled();
  });

  it("returns 403 for a cross-site origin", async () => {
    const res = await handler(req(validBody, { origin: "https://evil.example" }));
    expect(res.status).toBe(403);
    expect(createMock).not.toHaveBeenCalled();
  });

  it("returns 400 for an unknown allergen id", async () => {
    const res = await handler(req({ ...validBody, allergens: ["kryptonite"] }));
    expect(res.status).toBe(400);
  });

  it("serves a cache hit without calling Claude", async () => {
    blobData.set(`r/${cacheKey(validBody.category, ["gluten", "milk"])}`, recipe);
    const res = await handler(req(validBody));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ recipe, cached: true });
    expect(createMock).not.toHaveBeenCalled();
  });

  it("cache key ignores allergen order and category case", () => {
    expect(cacheKey("EN:Breakfast-Cereals", ["milk", "gluten"])).toBe(cacheKey("en:breakfast-cereals", ["gluten", "milk"]));
  });

  it("returns 502 with a friendly message on refusal and caches nothing", async () => {
    createMock.mockResolvedValueOnce(claudeReply("refusal"));
    const res = await handler(req(validBody));
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.error).toBe("recipe_refused");
    expect(typeof body.message).toBe("string");
    expect([...blobData.keys()].some((k) => k.startsWith("r/"))).toBe(false);
  });

  it("returns 502 on max_tokens", async () => {
    createMock.mockResolvedValueOnce(claudeReply("max_tokens", "{\"title\":"));
    const res = await handler(req(validBody));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("recipe_truncated");
  });

  it("happy path calls Claude with structured output and stores the recipe in Blobs", async () => {
    createMock.mockResolvedValueOnce(claudeReply("end_turn"));
    const res = await handler(req(validBody));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ recipe, cached: false });

    const params = createMock.mock.calls[0][0];
    expect(params.model).toBe("claude-opus-5-5");
    expect(params.thinking).toEqual({ type: "adaptive" });
    expect(params.output_config.effort).toBe("low");
    expect(params.output_config.format.type).toBe("json_schema");
    expect(params.fallbacks).toBe("default");
    expect(params.betas).toContain("server-side-fallback-2026-07-01");

    expect(getStoreMock).toHaveBeenCalledWith({ name: "recipes", consistency: "strong" });
    const key = `r/${cacheKey(validBody.category, ["milk", "gluten"])}`;
    expect(blobData.get(key)).toEqual(recipe);
  });

  it("returns 503 once the daily Claude call ceiling is reached", async () => {
    process.env.RECIPE_DAILY_LIMIT = "1";
    blobData.set(`_usage/${new Date().toISOString().slice(0, 10)}`, "1");
    const res = await handler(req(validBody));
    expect(res.status).toBe(503);
    expect(createMock).not.toHaveBeenCalled();
  });
});
