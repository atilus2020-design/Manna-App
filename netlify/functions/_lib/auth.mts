// Agent Console access gate (docs/05 §6 "Access gate"). Owner: agent-console-engineer; changes need security-expert.
//
// - Password: CONSOLE_PASSWORD (Netlify env, secret, Functions scope), compared in constant time.
// - Session: stateless HMAC-SHA256-signed cookie keyed by CONSOLE_SESSION_SECRET (separate from the password),
//   `__Host-` prefix, HttpOnly, Secure, SameSite=Strict, Path=/, 2 h lifetime.
// - CSRF: every state-changing call needs a same-origin Origin / Sec-Fetch-Site AND an `x-csrf-token` header equal to
//   HMAC(secret, "csrf|" + sessionId). The token is returned in JSON bodies only (never in a cookie).
// - Login lockout: 5 attempts per 15 min per IP, then exponential lockout (15 min doubling, max 24 h), plus a
//   site-wide cap of 100 attempts per hour. Attempts are reserved atomically BEFORE the password is checked.

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Store } from "@netlify/blobs";
import { isSameOrigin, jsonError } from "./http.mts";
import { readVersioned, reserveUnit, writeIfMatch, writeIfNew } from "./console-store.mts";

export const COOKIE_NAME = "__Host-manna_console";
export const SESSION_TTL_S = 2 * 60 * 60;
export const MIN_SECRET_LENGTH = 32;
export const MIN_PASSWORD_LENGTH = 12;

export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_MAX_ATTEMPTS = 5;
export const LOCKOUT_BASE_MS = 15 * 60 * 1000;
export const LOCKOUT_MAX_MS = 24 * 60 * 60 * 1000;
export const GLOBAL_ATTEMPTS_PER_HOUR = 100;

interface Secrets {
  password: string;
  secret: string;
}

/** Null when the console is not (safely) configured: then every console endpoint answers 503. */
export function consoleSecrets(): Secrets | null {
  const password = process.env.CONSOLE_PASSWORD ?? "";
  const secret = process.env.CONSOLE_SESSION_SECRET ?? "";
  if (password.length < MIN_PASSWORD_LENGTH || secret.length < MIN_SECRET_LENGTH) return null;
  if (password === secret) return null;
  return { password, secret };
}

const b64u = (b: Buffer | string) => Buffer.from(b).toString("base64url");

function hmac(secret: string, data: string): Buffer {
  return createHmac("sha256", secret).update(data).digest();
}

/** Constant-time string equality (both sides are hashed to equal length first). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a, "utf8").digest();
  const hb = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(ha, hb) && a.length === b.length;
}

export function checkPassword(candidate: unknown): boolean {
  const s = consoleSecrets();
  if (!s || typeof candidate !== "string" || candidate.length > 512) return false;
  return safeEqual(candidate, s.password);
}

export interface Session {
  sid: string;
  iat: number;
  exp: number;
}

export function createSession(nowMs = Date.now()): Session {
  const iat = Math.floor(nowMs / 1000);
  return { sid: randomBytes(18).toString("base64url"), iat, exp: iat + SESSION_TTL_S };
}

export function signSession(s: Session, secret: string): string {
  const payload = b64u(JSON.stringify({ v: 1, sid: s.sid, iat: s.iat, exp: s.exp }));
  return `${payload}.${b64u(hmac(secret, `session|${payload}`))}`;
}

export function verifySessionToken(token: string | undefined, secret: string, nowMs = Date.now()): Session | null {
  if (!token || token.length > 512) return null;
  const dot = token.indexOf(".");
  if (dot <= 0 || dot !== token.lastIndexOf(".")) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = b64u(hmac(secret, `session|${payload}`));
  if (!safeEqual(sig, expected)) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  const p = parsed as Record<string, unknown>;
  if (p.v !== 1 || typeof p.sid !== "string" || typeof p.iat !== "number" || typeof p.exp !== "number") return null;
  const now = Math.floor(nowMs / 1000);
  if (p.exp <= now || p.iat > now + 60 || p.exp - p.iat > SESSION_TTL_S) return null;
  return { sid: p.sid, iat: p.iat, exp: p.exp };
}

export function sessionCookie(token: string): string {
  return `${COOKIE_NAME}=${token}; Path=/; Max-Age=${SESSION_TTL_S}; HttpOnly; Secure; SameSite=Strict`;
}

export function clearedCookie(): string {
  return `${COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;
}

export function readCookie(req: Request, name = COOKIE_NAME): string | undefined {
  const header = req.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return undefined;
}

export function csrfFor(sid: string, secret: string): string {
  return b64u(hmac(secret, `csrf|${sid}`));
}

export type Gate = { ok: true; session: Session; csrf: string } | { ok: false; response: Response };

/** Valid session cookie or 401 (503 when the console is not configured). */
export function requireSession(req: Request, nowMs = Date.now()): Gate {
  const s = consoleSecrets();
  if (!s) return { ok: false, response: jsonError(503, "console_disabled") };
  const session = verifySessionToken(readCookie(req), s.secret, nowMs);
  if (!session) return { ok: false, response: jsonError(401, "unauthorized") };
  return { ok: true, session, csrf: csrfFor(session.sid, s.secret) };
}

/** Same-origin check plus CSRF header. Use on every state-changing request after requireSession. */
export function requireCsrf(req: Request, gate: { csrf: string }): Response | null {
  if (!isSameOrigin(req)) return jsonError(403, "forbidden_origin");
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return jsonError(403, "forbidden_origin");
  const token = req.headers.get("x-csrf-token") ?? "";
  if (!token || !safeEqual(token, gate.csrf)) return jsonError(403, "csrf_failed");
  return null;
}

/** Session + CSRF in one call for POST endpoints. */
export function requireSessionAndCsrf(req: Request, nowMs = Date.now()): Gate {
  const g = requireSession(req, nowMs);
  if (!g.ok) return g;
  const bad = requireCsrf(req, g);
  return bad ? { ok: false, response: bad } : g;
}

// ---------------------------------------------------------------------------
// Login attempt limiting

interface Attempts {
  count: number;
  windowStart: number;
  lockedUntil: number;
  strikes: number;
}

export function ipKey(ip: string): string {
  return `login/ip/${createHash("sha256").update(`manna-console|${ip}`).digest("hex").slice(0, 32)}`;
}

export type AttemptResult = { ok: true } | { ok: false; reason: "locked"; retryAfterS: number } | { ok: false; reason: "unavailable" };

/**
 * Atomically counts a login attempt before the password is checked. Fails closed on any Blobs error or contention.
 */
export async function reserveLoginAttempt(store: Store, ip: string, nowMs = Date.now()): Promise<AttemptResult> {
  const hour = new Date(nowMs).toISOString().slice(0, 13);
  const g = await reserveUnit(store, `login/global/${hour}`, GLOBAL_ATTEMPTS_PER_HOUR);
  if (g === "limit") {
    const nextHour = (Math.floor(nowMs / 3_600_000) + 1) * 3_600_000;
    return { ok: false, reason: "locked", retryAfterS: Math.ceil((nextHour - nowMs) / 1000) };
  }
  if (g !== "ok") return { ok: false, reason: "unavailable" };

  const key = ipKey(ip);
  try {
    for (let i = 0; i < 5; i++) {
      const cur = await readVersioned<Attempts>(store, key);
      const a: Attempts = cur?.data && typeof cur.data === "object"
        ? { ...cur.data }
        : { count: 0, windowStart: nowMs, lockedUntil: 0, strikes: 0 };
      if (a.lockedUntil > nowMs) return { ok: false, reason: "locked", retryAfterS: Math.ceil((a.lockedUntil - nowMs) / 1000) };
      if (nowMs - a.windowStart > LOGIN_WINDOW_MS) {
        a.count = 0;
        a.windowStart = nowMs;
      }
      let result: AttemptResult;
      if (a.count >= LOGIN_MAX_ATTEMPTS) {
        const ms = Math.min(LOCKOUT_MAX_MS, LOCKOUT_BASE_MS * 2 ** a.strikes);
        a.lockedUntil = nowMs + ms;
        a.strikes += 1;
        a.count = 0;
        a.windowStart = nowMs;
        result = { ok: false, reason: "locked", retryAfterS: Math.ceil(ms / 1000) };
      } else {
        a.count += 1;
        result = { ok: true };
      }
      const written = cur ? await writeIfMatch(store, key, a, cur.etag) : await writeIfNew(store, key, a);
      if (written !== null) return result;
    }
    return { ok: false, reason: "unavailable" };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

/** After a successful login: forget the failed attempts for this IP. */
export async function clearLoginAttempts(store: Store, ip: string): Promise<void> {
  try {
    await store.delete(ipKey(ip));
  } catch {
    /* the window expires on its own */
  }
}

export function clientIp(req: Request, context?: { ip?: string }): string {
  return context?.ip || req.headers.get("x-nf-client-connection-ip") || "unknown";
}
