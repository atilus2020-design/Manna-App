// Open Food Facts client: v3 product lookup, v2 multi-code fetch and v2
// alternatives search, with IndexedDB cache, client rate limit, scan dedupe
// and backoff. See docs/01 for the rules this implements.

import { OFF_PRODUCT_FIELDS, type OffProduct, type ProductResult } from "../types";
import { productLimiter as defaultProductLimiter, searchLimiter as defaultSearchLimiter, type TokenBucket } from "./rate-limiter";
import {
  dedupe,
  getCachedAlternatives,
  getCachedProduct,
  getNotFound,
  putAlternatives,
  putNotFound,
  putProduct,
} from "./cache";

// ---- Config ------------------------------------------------------------

const IS_DEV = Boolean(import.meta.env?.DEV);

/** Staging (basic auth off:off — a public, documented credential) in dev, production otherwise. */
export const OFF_BASE = IS_DEV ? "https://world.openfoodfacts.net" : "https://world.openfoodfacts.org";

/** Basic-auth header for staging only. Undefined in production (no custom headers → no CORS preflight). */
export const OFF_AUTH_HEADER: string | undefined = IS_DEV ? "Basic " + btoa("off:off") : undefined;

/** Fields for alternatives cards (docs/01 §2) plus the sort key. */
export const OFF_ALTERNATIVE_FIELDS = [
  "code", "product_name", "brands", "nutriscore_grade", "nova_group",
  "additives_tags", "allergens_tags", "image_front_small_url", "unique_scans_n",
] as const;

export const MAX_TRIES = 3;
export const BACKOFF_BASE_MS = 1000;
export const BACKOFF_MAX_MS = 15_000;
const MULTI_CODE_CHUNK = 50;

export type OffErrorReason = Extract<ProductResult, { status: "error" }>["reason"];

/** Thrown by getProducts / searchAlternatives (getProduct returns a ProductResult instead). */
export class OffRequestError extends Error {
  constructor(readonly reason: OffErrorReason, message: string, readonly status?: number) {
    super(message);
    this.name = "OffRequestError";
  }
}

// ---- Barcodes ----------------------------------------------------------

/**
 * Trim spaces/dashes; map UPC-A (12) to EAN-13 and GTIN-14 with a leading 0 to
 * EAN-13, so one product has one cache key. Non-digit input is returned
 * stripped of separators only, so isValidBarcode rejects it.
 */
export function normalizeBarcode(code: string): string {
  const s = String(code ?? "").trim().replace(/[\s-]/g, "");
  if (!/^\d+$/.test(s)) return s;
  if (s.length === 12) return "0" + s;
  if (s.length === 14 && s.startsWith("0")) return s.slice(1);
  return s;
}

/** 8–14 digits with a valid GS1 mod-10 check digit (EAN-8, UPC-A, EAN-13, GTIN-14). */
export function isValidBarcode(code: string): boolean {
  if (typeof code !== "string" || !/^\d{8,14}$/.test(code)) return false;
  const digits = code.split("").map(Number);
  const check = digits.pop()!;
  let sum = 0;
  // Weights 3,1,3,1… from the rightmost data digit.
  for (let i = digits.length - 1, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) sum += digits[i] * w;
  return (10 - (sum % 10)) % 10 === check;
}

// ---- Response sanitising -----------------------------------------------

const STRING_FIELDS = ["product_name", "brands", "quantity", "image_front_small_url", "ingredients_text", "nutriscore_grade", "nutrition_data_per"] as const;
const ARRAY_FIELDS = [
  "ingredients_analysis_tags", "allergens_tags", "traces_tags", "additives_tags", "categories_tags", "labels_tags",
] as const;

const IMAGE_HOSTS = new Set(["images.openfoodfacts.org", "static.openfoodfacts.org"]);
export function isOffImageUrl(v: string): boolean {
  try {
    const u = new URL(v);
    return u.protocol === "https:" && IMAGE_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

/** Keep only the fields Manna knows, with the types it expects. Missing stays missing (unknown ≠ zero). */
export function sanitizeProduct(raw: unknown, fallbackCode: string): OffProduct {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const p: OffProduct = { code: typeof r.code === "string" && r.code ? r.code : fallbackCode };
  for (const f of STRING_FIELDS) {
    const v = r[f];
    if (typeof v === "string" && v.trim() !== "") p[f] = v;
  }
  if (p.image_front_small_url && !isOffImageUrl(p.image_front_small_url)) delete p.image_front_small_url;
  for (const f of ARRAY_FIELDS) {
    const v = r[f];
    if (Array.isArray(v)) p[f] = v.filter((x): x is string => typeof x === "string");
  }
  const nova = typeof r.nova_group === "string" ? Number(r.nova_group) : r.nova_group;
  if (typeof nova === "number" && Number.isInteger(nova) && nova >= 1 && nova <= 4) p.nova_group = nova;
  const scans = r.unique_scans_n;
  if (typeof scans === "number" && Number.isFinite(scans)) p.unique_scans_n = scans;
  if (r.nutrient_levels && typeof r.nutrient_levels === "object") {
    const levels: NonNullable<OffProduct["nutrient_levels"]> = {};
    for (const [k, v] of Object.entries(r.nutrient_levels as Record<string, unknown>)) {
      if ((k === "fat" || k === "saturated-fat" || k === "sugars" || k === "salt") && (v === "low" || v === "moderate" || v === "high")) {
        levels[k] = v;
      }
    }
    p.nutrient_levels = levels;
  }
  if (r.nutriments && typeof r.nutriments === "object") {
    const n: Record<string, number | string | undefined> = {};
    for (const [k, v] of Object.entries(r.nutriments as Record<string, unknown>)) {
      if (typeof v === "number" || typeof v === "string") n[k] = v;
    }
    p.nutriments = n;
  }
  return p;
}

// ---- Client ------------------------------------------------------------

export interface OffClientDeps {
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  productLimiter?: Pick<TokenBucket, "acquire">;
  searchLimiter?: Pick<TokenBucket, "acquire">;
  baseUrl?: string;
  authHeader?: string;
}

type Attempt =
  | { kind: "response"; res: Response }
  | { kind: "error"; reason: OffErrorReason; message: string; status?: number };

/** Exponential backoff with "equal jitter": half the step fixed, half random. */
export function backoffDelay(attempt: number, random: () => number = Math.random): number {
  const step = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** (attempt - 1));
  return Math.round(step / 2 + random() * (step / 2));
}

function retryAfterMs(res: Response): number | null {
  const h = res.headers?.get?.("Retry-After");
  if (!h) return null;
  const secs = Number(h);
  if (Number.isFinite(secs) && secs >= 0) return Math.min(60_000, secs * 1000);
  const date = Date.parse(h);
  if (!Number.isNaN(date)) return Math.max(0, Math.min(60_000, date - Date.now()));
  return null;
}

export function createOffClient(deps: OffClientDeps = {}) {
  const doFetch: typeof fetch = deps.fetch ?? ((input, init) => globalThis.fetch(input, init));
  const now = deps.now ?? (() => Date.now());
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const random = deps.random ?? Math.random;
  const productLimiter = deps.productLimiter ?? defaultProductLimiter;
  const searchLimiter = deps.searchLimiter ?? defaultSearchLimiter;
  const baseUrl = deps.baseUrl ?? OFF_BASE;
  const authHeader = "authHeader" in deps ? deps.authHeader : OFF_AUTH_HEADER;

  const background = new Set<Promise<unknown>>();
  const revalidating = new Set<string>();

  function headers(): HeadersInit {
    const h: Record<string, string> = { Accept: "application/json" };
    if (authHeader) h.Authorization = authHeader;
    return h;
  }

  /** GET with rate limit per attempt; retries network errors, 429 and 5xx only. */
  async function getWithRetry(url: string, limiter: Pick<TokenBucket, "acquire">): Promise<Attempt> {
    let last: Attempt = { kind: "error", reason: "network", message: "No attempt made" };
    for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
      await limiter.acquire();
      let wait: number | null = null;
      try {
        const res = await doFetch(url, { method: "GET", headers: headers() });
        if (res.status === 429 || res.status >= 500) {
          last = {
            kind: "error",
            reason: res.status === 429 ? "rate_limited" : "server",
            message: res.status === 429
              ? "Open Food Facts asked us to slow down."
              : `Open Food Facts is having trouble (HTTP ${res.status}).`,
            status: res.status,
          };
          wait = retryAfterMs(res);
        } else {
          return { kind: "response", res };
        }
      } catch (e) {
        last = { kind: "error", reason: "network", message: "Could not reach Open Food Facts. Check your connection." };
      }
      if (attempt < MAX_TRIES) await sleep(Math.max(wait ?? 0, backoffDelay(attempt, random)));
    }
    return last;
  }

  async function readJson(res: Response): Promise<any> {
    try {
      return await res.json();
    } catch {
      return undefined;
    }
  }

  function productUrl(code: string): string {
    return `${baseUrl}/api/v3/product/${encodeURIComponent(code)}?fields=${OFF_PRODUCT_FIELDS.join(",")}`;
  }

  /** Network lookup only; writes the cache on found / not found. */
  async function fetchProduct(code: string): Promise<ProductResult> {
    const out = await getWithRetry(productUrl(code), productLimiter);
    if (out.kind === "error") return { status: "error", code, reason: out.reason, message: out.message };
    const { res } = out;
    const body = await readJson(res);
    const t = now();
    const resultId: unknown = body?.result?.id;
    const statusStr: unknown = body?.status;
    // OFF v3 answers "not found" with HTTP 404 and a JSON body (verified 2026-12-10).
    if (resultId === "product_not_found" || (res.status === 404 && statusStr === "failure")) {
      await putNotFound(code, t);
      return { status: "not_found", code, fetchedAt: t, fromCache: false };
    }
    if (res.ok && resultId === "product_found" && typeof statusStr === "string" && statusStr.startsWith("success") && body.product) {
      const product = sanitizeProduct(body.product, typeof body.code === "string" ? body.code : code);
      await putProduct(code, product, t);
      return { status: "found", product, fetchedAt: t, fromCache: false };
    }
    if (res.ok && statusStr === "failure") {
      await putNotFound(code, t);
      return { status: "not_found", code, fetchedAt: t, fromCache: false };
    }
    return {
      status: "error",
      code,
      reason: "server",
      message: res.ok ? "Open Food Facts sent an unexpected answer." : `Open Food Facts refused the request (HTTP ${res.status}).`,
    };
  }

  function revalidateInBackground(code: string): void {
    if (revalidating.has(code)) return;
    revalidating.add(code);
    const p = fetchProduct(code)
      .catch(() => undefined)
      .finally(() => {
        revalidating.delete(code);
        background.delete(p);
      });
    background.add(p);
  }

  async function lookup(code: string): Promise<ProductResult> {
    const cached = await getCachedProduct(code, now());
    if (cached) {
      if (cached.stale) revalidateInBackground(code);
      return { status: "found", product: cached.product, fetchedAt: cached.fetchedAt, fromCache: true };
    }
    const nf = await getNotFound(code, now());
    if (nf !== null) return { status: "not_found", code, fetchedAt: nf, fromCache: true };
    return fetchProduct(code);
  }

  /**
   * Look up one barcode: cache → rate limit → v3 product endpoint.
   * Never throws; failures come back as `{ status: "error", reason }`.
   * Repeat calls for the same barcode within 3 s share one promise unless `skipDedupe`.
   */
  function getProduct(rawCode: string, opts: { skipDedupe?: boolean } = {}): Promise<ProductResult> {
    const code = normalizeBarcode(rawCode);
    if (!isValidBarcode(code)) {
      return Promise.resolve({ status: "error", code, reason: "invalid_barcode", message: "That doesn't look like a valid barcode." });
    }
    const run = () =>
      lookup(code).catch((e): ProductResult => ({
        status: "error",
        code,
        reason: "network",
        message: e instanceof Error ? e.message : "Unexpected error",
      }));
    return opts.skipDedupe ? run() : dedupe(`product:${code}`, run, now());
  }

  /**
   * Fetch several known barcodes (e.g. Nutrition compare). Cached products are
   * used as-is; the rest come from one v2 search `code=A,B,C` per 50 codes.
   * Invalid and unknown barcodes are omitted. Order follows the input.
   * Throws OffRequestError if the network request fails.
   */
  async function getProducts(rawCodes: string[]): Promise<OffProduct[]> {
    const codes = [...new Set(rawCodes.map(normalizeBarcode).filter(isValidBarcode))];
    const found = new Map<string, OffProduct>();
    const missing: string[] = [];
    for (const c of codes) {
      const cached = await getCachedProduct(c, now());
      if (cached) {
        found.set(c, cached.product);
        if (cached.stale) missing.push(c); // refresh stale ones in the same request
      } else if ((await getNotFound(c, now())) === null) {
        missing.push(c);
      }
    }
    for (let i = 0; i < missing.length; i += MULTI_CODE_CHUNK) {
      const chunk = missing.slice(i, i + MULTI_CODE_CHUNK);
      const url =
        `${baseUrl}/api/v2/search?code=${chunk.join(",")}` +
        `&fields=${OFF_PRODUCT_FIELDS.join(",")}&page_size=${chunk.length}`;
      const out = await getWithRetry(url, searchLimiter);
      if (out.kind === "error") throw new OffRequestError(out.reason, out.message, out.status);
      if (!out.res.ok) throw new OffRequestError("server", `Open Food Facts refused the request (HTTP ${out.res.status}).`, out.res.status);
      const body = await readJson(out.res);
      const list: unknown[] = Array.isArray(body?.products) ? body.products : [];
      const t = now();
      const byCode = new Map<string, OffProduct>();
      for (const raw of list) {
        const p = sanitizeProduct(raw, "");
        if (p.code) byCode.set(normalizeBarcode(p.code), p);
      }
      for (const c of chunk) {
        const p = byCode.get(c);
        if (p) {
          found.set(c, p);
          await putProduct(c, p, t);
        } else if (!found.has(c)) {
          await putNotFound(c, t);
        }
      }
    }
    return codes.filter((c) => found.has(c)).map((c) => found.get(c)!);
  }

  /**
   * Better-graded products in the same category (v2 search, sorted by popularity).
   * `categoryTag` is an OFF tag such as "en:hazelnut-spreads"; `maxGrade` is the
   * worst Nutri-Score allowed (default "b"). Cached per query for 7 days.
   * Throws OffRequestError if the network request fails.
   */
  async function searchAlternatives(opts: { categoryTag: string; maxGrade?: string; pageSize?: number }): Promise<OffProduct[]> {
    const tag = opts.categoryTag.trim().toLowerCase();
    if (!tag) return [];
    const maxGrade = (opts.maxGrade ?? "b").toLowerCase();
    let gradeIdx = "abcde".indexOf(maxGrade);
    if (gradeIdx < 0 || maxGrade.length !== 1) gradeIdx = 1;
    const allowed = "abcde".slice(0, gradeIdx + 1).split("");
    const pageSize = Math.min(100, Math.max(1, Math.floor(opts.pageSize ?? 20)));
    const cacheKey = `${tag}|${allowed.join("")}|${pageSize}`;

    const cached = await getCachedAlternatives(cacheKey, now());
    if (cached) return cached;

    const categoryParam = tag.startsWith("en:")
      ? `categories_tags_en=${encodeURIComponent(tag.slice(3))}`
      : `categories_tags=${encodeURIComponent(tag)}`;
    const url =
      `${baseUrl}/api/v2/search?${categoryParam}` +
      `&nutrition_grades_tags=${allowed.join("|")}` +
      `&fields=${OFF_ALTERNATIVE_FIELDS.join(",")}` +
      `&sort_by=unique_scans_n&page_size=${pageSize}`;
    const out = await getWithRetry(url, searchLimiter);
    if (out.kind === "error") throw new OffRequestError(out.reason, out.message, out.status);
    if (!out.res.ok) throw new OffRequestError("server", `Open Food Facts refused the request (HTTP ${out.res.status}).`, out.res.status);
    const body = await readJson(out.res);
    const list: unknown[] = Array.isArray(body?.products) ? body.products : [];
    const products = list
      .map((raw) => sanitizeProduct(raw, ""))
      .filter((p) => p.code && p.nutriscore_grade && allowed.includes(p.nutriscore_grade))
      // OFF's server-side sort was observed out of order (fixture); enforce it here.
      .sort((a, b) => (b.unique_scans_n ?? 0) - (a.unique_scans_n ?? 0));
    await putAlternatives(cacheKey, products, now());
    return products;
  }

  /** Resolves when background revalidations have finished (tests, shutdown). */
  async function whenIdle(): Promise<void> {
    while (background.size > 0) await Promise.allSettled([...background]);
  }

  return { getProduct, getProducts, searchAlternatives, whenIdle };
}

export type OffClient = ReturnType<typeof createOffClient>;

// ---- Default app-wide client ------------------------------------------

let defaultClient: OffClient | null = null;
function client(): OffClient {
  return (defaultClient ??= createOffClient());
}

export function getProduct(code: string, opts?: { skipDedupe?: boolean }): Promise<ProductResult> {
  return client().getProduct(code, opts);
}

export function getProducts(codes: string[]): Promise<OffProduct[]> {
  return client().getProducts(codes);
}

export function searchAlternatives(opts: { categoryTag: string; maxGrade?: string; pageSize?: number }): Promise<OffProduct[]> {
  return client().searchAlternatives(opts);
}
