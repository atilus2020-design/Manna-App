// IndexedDB cache for Open Food Facts responses (see docs/01 §4).
// - Products: fresh for 7 days, then stale-while-revalidate.
// - "Not found": cached for 24 h.
// - Alternatives (v2 search): cached per query for 7 days.
// - Recent-scan dedupe: the same key within 3 s shares one promise.
// IndexedDB failures (private mode, quota) degrade to "cache miss", never to an error.

import { createStore, get, set, del, clear, type UseStore } from "idb-keyval";
import type { OffProduct } from "../types";

export const PRODUCT_FRESH_MS = 7 * 24 * 60 * 60 * 1000;
export const NOT_FOUND_TTL_MS = 24 * 60 * 60 * 1000;
export const ALTERNATIVES_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const DEDUPE_WINDOW_MS = 3000;

export interface CacheEntry<T> {
  data: T;
  fetchedAt: number;
}

export const productKey = (code: string) => `off:product:${code}`;
export const notFoundKey = (code: string) => `off:notfound:${code}`;
export const alternativesKey = (query: string) => `off:alt:${query}`;

let store: UseStore | null = null;
function db(): UseStore {
  // Own database so we never collide with other modules' idb-keyval stores.
  if (!store) store = createStore("manna-off-cache", "entries");
  return store;
}

async function safeGet<T>(key: string): Promise<CacheEntry<T> | undefined> {
  try {
    const v = await get<CacheEntry<T>>(key, db());
    if (v && typeof v === "object" && typeof v.fetchedAt === "number") return v;
    return undefined;
  } catch {
    return undefined;
  }
}

async function safeSet<T>(key: string, value: CacheEntry<T>): Promise<void> {
  try {
    await set(key, value, db());
  } catch {
    /* cache is best-effort */
  }
}

async function safeDel(key: string): Promise<void> {
  try {
    await del(key, db());
  } catch {
    /* ignore */
  }
}

// ---- Products ----------------------------------------------------------

export interface CachedProduct {
  product: OffProduct;
  fetchedAt: number;
  /** True once older than PRODUCT_FRESH_MS: return it, but refresh in the background. */
  stale: boolean;
}

export async function getCachedProduct(code: string, now = Date.now()): Promise<CachedProduct | null> {
  const e = await safeGet<OffProduct>(productKey(code));
  if (!e) return null;
  return { product: e.data, fetchedAt: e.fetchedAt, stale: now - e.fetchedAt >= PRODUCT_FRESH_MS };
}

export async function putProduct(code: string, product: OffProduct, now = Date.now()): Promise<void> {
  await safeSet(productKey(code), { data: product, fetchedAt: now });
  // A product that now exists must not stay masked by an old "not found".
  await safeDel(notFoundKey(code));
}

// ---- Not found ---------------------------------------------------------

/** Returns the time of the cached "not found" answer, or null if absent/expired. */
export async function getNotFound(code: string, now = Date.now()): Promise<number | null> {
  const e = await safeGet<true>(notFoundKey(code));
  if (!e) return null;
  if (now - e.fetchedAt >= NOT_FOUND_TTL_MS) {
    await safeDel(notFoundKey(code));
    return null;
  }
  return e.fetchedAt;
}

export async function putNotFound(code: string, now = Date.now()): Promise<void> {
  await safeSet(notFoundKey(code), { data: true, fetchedAt: now });
}

// ---- Alternatives ------------------------------------------------------

export async function getCachedAlternatives(query: string, now = Date.now()): Promise<OffProduct[] | null> {
  const e = await safeGet<OffProduct[]>(alternativesKey(query));
  if (!e || !Array.isArray(e.data)) return null;
  if (now - e.fetchedAt >= ALTERNATIVES_TTL_MS) return null;
  return e.data;
}

export async function putAlternatives(query: string, products: OffProduct[], now = Date.now()): Promise<void> {
  await safeSet(alternativesKey(query), { data: products, fetchedAt: now });
}

// ---- Recent-scan dedupe ------------------------------------------------

const recent = new Map<string, { promise: Promise<unknown>; startedAt: number }>();

/**
 * If the same key was requested less than `windowMs` ago, return that same
 * promise (in flight or settled). Otherwise start `fn` and remember it.
 */
export function dedupe<T>(key: string, fn: () => Promise<T>, now = Date.now(), windowMs = DEDUPE_WINDOW_MS): Promise<T> {
  const hit = recent.get(key);
  if (hit && now - hit.startedAt < windowMs) return hit.promise as Promise<T>;
  // Prune expired entries so the map stays small.
  for (const [k, v] of recent) if (now - v.startedAt >= windowMs) recent.delete(k);
  const promise = fn();
  recent.set(key, { promise, startedAt: now });
  return promise;
}

// ---- Test helpers ------------------------------------------------------

/** Forget dedupe state (tests, or after the user explicitly asks to retry). */
export function resetDedupe(): void {
  recent.clear();
}

/** Remove every cached OFF entry. */
export async function clearOffCache(): Promise<void> {
  resetDedupe();
  try {
    await clear(db());
  } catch {
    /* ignore */
  }
}
