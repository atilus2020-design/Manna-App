// Netlify Blobs access for the Agent Console. Owner: agent-console-engineer.
// Production uses the site-wide "console" store with strong consistency; every other deploy context
// uses a deploy-scoped store so previews never read or write production proposals, sessions or counters.
//
// Keys
//   proposals/<id>             proposal record (status machine: proposed → committing → committed | conflict | rejected | invalid)
//   conv/<id>                  chat conversation (full API message history, one writer at a time via etag)
//   login/ip/<sha256(ip)>      login attempt counter and lockout
//   login/global/<YYYY-MM-DDTHH> site-wide login attempts per hour
//   _usage/<YYYY-MM-DD>        Claude calls reserved today (daily cap)
//   audit/<YYYY-MM-DD>/<id>    approve / reject audit entries

import { getDeployStore, getStore } from "@netlify/blobs";
import type { Store } from "@netlify/blobs";
import { randomUUID } from "node:crypto";

export const STORE_NAME = "console";
const RESERVE_RETRIES = 5;

export function openConsoleStore(): Store {
  return process.env.CONTEXT === "production"
    ? getStore({ name: STORE_NAME, consistency: "strong" })
    : getDeployStore({ name: STORE_NAME });
}

export function utcDay(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

export interface Versioned<T> {
  data: T;
  etag: string;
}

/** Strongly consistent JSON read with its etag (for compare-and-swap writes). */
export async function readVersioned<T>(store: Store, key: string): Promise<Versioned<T> | null> {
  const r = await store.getWithMetadata(key, { type: "json", consistency: "strong" });
  if (!r) return null;
  if (!r.etag) throw new Error("blob without etag");
  return { data: r.data as T, etag: r.etag };
}

/** Compare-and-swap JSON write. Returns the new etag, or null when someone else wrote first. */
export async function writeIfMatch(store: Store, key: string, value: unknown, etag: string): Promise<string | null> {
  if (!etag) throw new Error("missing etag: refusing an unconditional write");
  const w = await store.set(key, JSON.stringify(value), { onlyIfMatch: etag });
  if (!w.modified) return null;
  if (!w.etag) throw new Error("write returned no etag"); // can't safely CAS again: fail closed
  return w.etag;
}

/** Create-only JSON write. Returns the etag, or null when the key already exists. */
export async function writeIfNew(store: Store, key: string, value: unknown): Promise<string | null> {
  const w = await store.set(key, JSON.stringify(value), { onlyIfNew: true });
  if (!w.modified) return null;
  if (!w.etag) throw new Error("write returned no etag"); // can't safely CAS again: fail closed
  return w.etag;
}

export type Reserve = "ok" | "limit" | "unavailable";

/**
 * Atomically reserves one unit from a counter (same pattern as recipe's reserveCall).
 * Fails closed: contention or any Blobs error returns "unavailable".
 */
export async function reserveUnit(store: Store, key: string, limit: number): Promise<Reserve> {
  try {
    for (let i = 0; i < RESERVE_RETRIES; i++) {
      const cur = await store.getWithMetadata(key, { type: "text", consistency: "strong" });
      if (!cur) {
        if (limit < 1) return "limit";
        const w = await store.set(key, "1", { onlyIfNew: true });
        if (w.modified) return "ok";
        continue;
      }
      const used = Number(cur.data);
      if (!Number.isFinite(used) || !cur.etag) return "unavailable";
      if (used >= limit) return "limit";
      const w = await store.set(key, String(used + 1), { onlyIfMatch: cur.etag });
      if (w.modified) return "ok";
    }
    return "unavailable";
  } catch {
    return "unavailable";
  }
}

export const DEFAULT_DAILY_CALL_LIMIT = 200;
const MAX_DAILY_CALL_LIMIT = 2000;

export function dailyCallLimit(): number {
  const n = Math.floor(Number(process.env.CONSOLE_DAILY_CALL_LIMIT));
  return Number.isFinite(n) && n > 0 ? Math.min(MAX_DAILY_CALL_LIMIT, n) : DEFAULT_DAILY_CALL_LIMIT;
}

/** Reserve one Claude call from today's console budget. */
export function reserveClaudeCall(store: Store): Promise<Reserve> {
  return reserveUnit(store, `_usage/${utcDay()}`, dailyCallLimit());
}

export async function writeAudit(store: Store, id: string, entry: Record<string, unknown>): Promise<void> {
  try {
    // onlyIfNew: the app can append audit entries but never overwrite one.
    await store.set(`audit/${utcDay()}/${id}-${Date.now()}-${randomUUID().slice(0, 8)}`, JSON.stringify({ at: new Date().toISOString(), ...entry }), { onlyIfNew: true });
  } catch {
    console.warn("console: audit write failed");
  }
}
