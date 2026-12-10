// Agent Console access gate (docs/05 §6 "Access gate"). Owner: agent-console-engineer; changes need security-expert.
//
// - Password: only its scrypt hash is configured, CONSOLE_PASSWORD_HASH = scrypt$N$r$p$saltB64$hashB64
//   (N=2^17, r=8, p=1; `npm run console:hash` prints one). Verification always runs scrypt (input capped at 1 KB)
//   and compares with timingSafeEqual. A missing or malformed hash disables the console (503).
// - Session: stateless HMAC-SHA256-signed cookie keyed by CONSOLE_SESSION_SECRET (≥ 32 chars, separate from the
//   password), `__Host-` prefix, HttpOnly, Secure, SameSite=Strict, Path=/, 2 h lifetime. Rotating the secret
//   revokes every session at once.
// - CSRF: every state-changing call needs a same-origin Origin / Sec-Fetch-Site AND an `x-csrf-token` header equal to
//   HMAC(secret, "csrf|" + sessionId). The token is returned in JSON bodies only (never in a cookie).
// - Login lockout: 5 attempts per 15 min per IP (IPv6 per /64), then exponential lockout (15 min doubling, max 24 h),
//   plus a site-wide cap of 100 verifications per hour. A locked IP is refused before the site-wide counter is
//   touched, so locked-out guessing can't burn the global budget. Approve's step-up password uses the same counters.

import { secretsContextAllowed } from "./context.mts";
import { createHash, createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import type { Store } from "@netlify/blobs";
import { isSameOrigin, jsonError } from "./http.mts";
import { readVersioned, reserveUnit, writeIfMatch, writeIfNew } from "./console-store.mts";

export const COOKIE_NAME = "__Host-manna_console";
export const SESSION_TTL_S = 2 * 60 * 60;
export const MIN_SECRET_LENGTH = 32;
export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_BYTES = 1024;

export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_MAX_ATTEMPTS = 5;
export const LOCKOUT_BASE_MS = 15 * 60 * 1000;
export const LOCKOUT_MAX_MS = 24 * 60 * 60 * 1000;
export const GLOBAL_ATTEMPTS_PER_HOUR = 100;

/** scrypt parameters (OWASP Password Storage cheat sheet minimum for scrypt). 128·N·r = 128 MiB, so maxmem is raised. */
export const SCRYPT_N = 2 ** 17;
export const SCRYPT_R = 8;
export const SCRYPT_P = 1;
export const SCRYPT_MAXMEM = 256 * 1024 * 1024;

export interface PasswordHash {
  N: number;
  r: number;
  p: number;
  salt: Buffer;
  hash: Buffer;
}

interface Secrets {
  hash: PasswordHash;
  secret: string;
}

const B64 = /^[A-Za-z0-9+/_-]+={0,2}$/;

/** Parses `scrypt$N$r$p$saltB64$hashB64`. Null when malformed or weaker than N=2^17, r=8, p=1. */
export function parsePasswordHash(raw: string): PasswordHash | null {
  const parts = raw.trim().split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return null;
  const [, ns, rs, ps, saltB64, hashB64] = parts;
  if (!/^\d{1,8}$/.test(ns) || !/^\d{1,2}$/.test(rs) || !/^\d{1,2}$/.test(ps)) return null;
  const N = Number(ns), r = Number(rs), p = Number(ps);
  if (N < SCRYPT_N || (N & (N - 1)) !== 0 || r < SCRYPT_R || p < SCRYPT_P || p > 4) return null;
  if (128 * N * r > SCRYPT_MAXMEM / 2) return null; // must fit maxmem with headroom
  if (!B64.test(saltB64) || !B64.test(hashB64)) return null;
  const salt = Buffer.from(saltB64, "base64");
  const hash = Buffer.from(hashB64, "base64");
  if (salt.length < 16 || hash.length < 32 || hash.length > 64) return null;
  return { N, r, p, salt, hash };
}

/** Null when the console is not (safely) configured: then every console endpoint answers 503. */
export function consoleSecrets(): Secrets | null {
  if (!secretsContextAllowed()) return null; // never on Deploy Previews / branch deploys, whatever the env scope
  const hash = parsePasswordHash(process.env.CONSOLE_PASSWORD_HASH ?? "");
  const secret = process.env.CONSOLE_SESSION_SECRET ?? "";
  if (!hash || secret.length < MIN_SECRET_LENGTH) return null;
  return { hash, secret };
}

function scrypt(pw: Buffer, h: PasswordHash): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCb(pw, h.salt, h.hash.length, { N: h.N, r: h.r, p: h.p, maxmem: SCRYPT_MAXMEM }, (e, dk) => (e ? reject(e) : resolve(dk))),
  );
}

/** Produces a CONSOLE_PASSWORD_HASH value (same format as scripts/hash-console-password.mjs). */
export async function hashPassword(password: string, salt = randomBytes(16)): Promise<string> {
  const h: PasswordHash = { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, salt, hash: Buffer.alloc(32) };
  const dk = await scrypt(Buffer.from(password.normalize("NFC"), "utf8"), h);
  return ["scrypt", SCRYPT_N, SCRYPT_R, SCRYPT_P, salt.toString("base64url"), dk.toString("base64url")].join("$");
}

/**
 * Constant-time password check against CONSOLE_PASSWORD_HASH. Always does the scrypt work (a non-string, empty or
 * over-1-KB candidate is hashed as "" and then refused), so timing doesn't reveal why a candidate failed.
 */
export async function checkPassword(candidate: unknown): Promise<boolean> {
  const s = consoleSecrets();
  if (!s) return false;
  const usable = typeof candidate === "string" && candidate !== "" && Buffer.byteLength(candidate, "utf8") <= MAX_PASSWORD_BYTES;
  const pw = Buffer.from(usable ? (candidate as string).normalize("NFC") : "", "utf8");
  const dk = await scrypt(pw, s.hash);
  return timingSafeEqual(dk, s.hash.hash) && usable;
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

/** Expands an IPv6 address to 8 zero-padded hextets; null when it isn't one. */
function ipv6Hextets(raw: string): string[] | null {
  const a = raw.replace(/%.*$/, ""); // zone id
  if (!a.includes(":") || !/^[0-9a-f:]+$/.test(a)) return null;
  const halves = a.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = 8 - head.length - tail.length;
  if (halves.length === 2 ? fill < 1 : fill !== 0) return null;
  const all = [...head, ...Array<string>(halves.length === 2 ? fill : 0).fill("0"), ...tail];
  if (all.some((h) => !/^[0-9a-f]{1,4}$/.test(h))) return null;
  return all.map((h) => h.padStart(4, "0"));
}

/**
 * The lockout bucket for a client address: IPv4 as is; IPv6 by its /64 prefix (one subscriber usually gets a whole
 * /64, so per-address counting would hand an attacker 2^64 fresh buckets); IPv4-mapped IPv6 (::ffff:a.b.c.d) as IPv4.
 */
export function ipBucket(ip: string): string {
  let a = ip.trim().toLowerCase();
  if (a.startsWith("[") && a.includes("]")) a = a.slice(1, a.indexOf("]"));
  const mapped = /^(?:0{1,4}:){0,4}:?(?:0{1,4}:)?:?ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(a);
  if (mapped) return mapped[1];
  const h = ipv6Hextets(a);
  return h ? `${h.slice(0, 4).join(":")}::/64` : a;
}

export function ipKey(ip: string): string {
  return `login/ip/${createHash("sha256").update(`manna-console|${ipBucket(ip)}`).digest("hex").slice(0, 32)}`;
}

export function globalLoginKey(nowMs = Date.now()): string {
  return `login/global/${new Date(nowMs).toISOString().slice(0, 13)}`;
}

export type AttemptResult = { ok: true } | { ok: false; reason: "locked"; retryAfterS: number } | { ok: false; reason: "unavailable" };

const lockedFor = (ms: number): AttemptResult => ({ ok: false, reason: "locked", retryAfterS: Math.ceil(ms / 1000) });

/**
 * Atomically counts a password attempt before the password is checked. Order matters (security review S5):
 *   1. read the per-IP record: locked, or over the window limit (→ start a lockout) ⇒ refuse WITHOUT touching the
 *      site-wide counter;
 *   2. only then reserve one unit of the site-wide hourly budget;
 *   3. count the attempt on the per-IP record (compare-and-swap).
 * Fails closed on any Blobs error or contention.
 */
export async function reserveLoginAttempt(store: Store, ip: string, nowMs = Date.now()): Promise<AttemptResult> {
  const key = ipKey(ip);
  let globalReserved = false;
  try {
    for (let i = 0; i < 5; i++) {
      const cur = await readVersioned<Attempts>(store, key);
      const a: Attempts = cur?.data && typeof cur.data === "object"
        ? { ...cur.data }
        : { count: 0, windowStart: nowMs, lockedUntil: 0, strikes: 0 };
      if (a.lockedUntil > nowMs) return lockedFor(a.lockedUntil - nowMs);
      if (nowMs - a.windowStart > LOGIN_WINDOW_MS) {
        a.count = 0;
        a.windowStart = nowMs;
      }
      if (a.count >= LOGIN_MAX_ATTEMPTS) {
        const ms = Math.min(LOCKOUT_MAX_MS, LOCKOUT_BASE_MS * 2 ** a.strikes);
        a.lockedUntil = nowMs + ms;
        a.strikes += 1;
        a.count = 0;
        a.windowStart = nowMs;
        const w = cur ? await writeIfMatch(store, key, a, cur.etag) : await writeIfNew(store, key, a);
        if (w !== null) return lockedFor(ms);
        continue;
      }
      if (!globalReserved) {
        const g = await reserveUnit(store, globalLoginKey(nowMs), GLOBAL_ATTEMPTS_PER_HOUR);
        if (g === "limit") {
          const nextHour = (Math.floor(nowMs / 3_600_000) + 1) * 3_600_000;
          return lockedFor(nextHour - nowMs);
        }
        if (g !== "ok") return { ok: false, reason: "unavailable" };
        globalReserved = true;
      }
      a.count += 1;
      const written = cur ? await writeIfMatch(store, key, a, cur.etag) : await writeIfNew(store, key, a);
      if (written !== null) return { ok: true };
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
