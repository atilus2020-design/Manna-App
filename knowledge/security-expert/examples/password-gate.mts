// Worked example: the Agent Console password gate (docs/05 §6 "Access gate").
//
//   - The password is stored only as an scrypt hash (OWASP Password Storage CS:
//     N=2^17, r=8, p=1 when Argon2id is not available; node:crypto has scrypt built in).
//   - Login compares hashes with crypto.timingSafeEqual (constant time).
//   - A successful login gets a short-lived session cookie: base64url(payload) + "." +
//     base64url(HMAC-SHA256(CONSOLE_SESSION_SECRET, payload)). The server keeps no session state,
//     so rotating CONSOLE_SESSION_SECRET revokes every session at once.
//   - Cookie: __Host-manna_console; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=2h.
//
// Secrets come only from env vars, named as in the real implementation
// (netlify/functions/_lib/auth.mts, docs/ops/runbook.md §2):
//   CONSOLE_PASSWORD_HASH  = scrypt$N$r$p$salt$hash, printed by `npm run console:hash`
//                            (no plaintext password is configured anywhere);
//   CONSOLE_SESSION_SECRET = >= 32 chars, separate from the password.
// This is a teaching sketch: the real auth.mts also binds a random session id, derives the CSRF
// token from it, rejects weak hash parameters and enforces the Blobs login lockout.
// The self-test below generates throwaway values at runtime; no key material is written in this file.
//
// Run:  node knowledge/security-expert/examples/password-gate.mts   (Node 22 strips the types)

import { createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCb) as (
  pw: string | Buffer, salt: Buffer, keylen: number, opts: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

// OWASP minimum for scrypt: N=2^17 (128 MiB), r=8, p=1.
// GOTCHA: 128 * N * r = 128 MiB, above Node's default maxmem of 32 MiB, so maxmem must be raised
// or scrypt throws "memory limit exceeded". 1024 MB is the Netlify default function memory.
const SCRYPT = { N: 2 ** 17, r: 8, p: 1, keylen: 32, maxmem: 256 * 1024 * 1024 };
const MAX_PASSWORD_BYTES = 1024;   // bound work per request (DoS)
export const SESSION_TTL_S = 2 * 60 * 60; // 2 h, as in auth.mts
export const COOKIE_NAME = "__Host-manna_console"; // __Host- prefix: browser requires Secure, Path=/, no Domain
export const MIN_SECRET_LENGTH = 32; // auth.mts refuses a shorter CONSOLE_SESSION_SECRET (console answers 503)

/** Produces the CONSOLE_PASSWORD_HASH value an operator stores as a secret env var. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const dk = await scrypt(password.normalize("NFC"), salt, SCRYPT.keylen, SCRYPT);
  return ["scrypt", SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString("base64url"), dk.toString("base64url")].join("$");
}

/** Constant-time verify. Always does the scrypt work, even for malformed input. */
export async function verifyPassword(password: unknown, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") throw new Error("bad CONSOLE_PASSWORD_HASH format");
  const [, n, r, p, saltB64, hashB64] = parts;
  const expected = Buffer.from(hashB64, "base64url");
  const pw = typeof password === "string" && Buffer.byteLength(password) <= MAX_PASSWORD_BYTES ? password : "";
  const dk = await scrypt(pw.normalize("NFC"), Buffer.from(saltB64, "base64url"), expected.length, {
    N: Number(n), r: Number(r), p: Number(p), maxmem: SCRYPT.maxmem,
  });
  // timingSafeEqual throws on length mismatch; lengths are equal here by construction.
  return timingSafeEqual(dk, expected) && pw !== "";
}

function sign(secret: string, data: string): Buffer {
  return createHmac("sha256", secret).update(data).digest();
}

/** Issues the session cookie value. `now` is injectable for tests. */
export function issueSession(secret: string, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ v: 1, iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + SESSION_TTL_S })).toString("base64url");
  return `${payload}.${sign(secret, payload).toString("base64url")}`;
}

export type SessionCheck = "valid" | "missing" | "malformed" | "bad_signature" | "expired";

export function checkSession(secret: string, cookie: string | undefined, now = Date.now()): SessionCheck {
  if (!cookie) return "missing";
  const dot = cookie.indexOf(".");
  if (dot <= 0 || dot !== cookie.lastIndexOf(".")) return "malformed";
  const payload = cookie.slice(0, dot);
  const given = Buffer.from(cookie.slice(dot + 1), "base64url");
  const want = sign(secret, payload);
  // Verify the MAC before parsing anything the client sent.
  if (given.length !== want.length || !timingSafeEqual(given, want)) return "bad_signature";
  let claims: { v?: number; exp?: number };
  try { claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); } catch { return "malformed"; }
  if (claims.v !== 1 || typeof claims.exp !== "number") return "malformed";
  return Math.floor(now / 1000) < claims.exp ? "valid" : "expired";
}

export function setCookieHeader(value: string): string {
  return `${COOKIE_NAME}=${value}; Path=/; Max-Age=${SESSION_TTL_S}; HttpOnly; Secure; SameSite=Strict`;
}

// ---------------------------------------------------------------------------------------------
// Self-test (runs only when executed directly).
if (import.meta.url === `file://${process.argv[1]}`) {
  const results: [string, boolean][] = [];
  const t = (name: string, ok: boolean) => { results.push([name, ok]); console.log(`${ok ? "PASS" : "FAIL"}  ${name}`); };

  // Throwaway test values generated at runtime (never hard-coded).
  const testPassword = randomBytes(12).toString("base64url");
  const secret = randomBytes(32).toString("base64url");

  let t0 = performance.now();
  const stored = await hashPassword(testPassword);
  console.log(`hash format: ${stored.split("$").slice(0, 4).join("$")}$<salt>$<hash>  (${(performance.now() - t0).toFixed(0)} ms)`);

  t("accept: correct password", await verifyPassword(testPassword, stored));
  t("reject: wrong password", !(await verifyPassword(testPassword + "x", stored)));
  t("reject: empty password", !(await verifyPassword("", stored)));
  t("reject: non-string password", !(await verifyPassword({ toString: () => testPassword }, stored)));
  t("reject: oversized password (no unbounded work)", !(await verifyPassword("a".repeat(100_000), stored)));

  const now = Date.UTC(2026, 11, 10, 12, 0, 0);
  const cookie = issueSession(secret, now);
  t("session: valid right after login", checkSession(secret, cookie, now) === "valid");
  t("session: valid at 1h59m", checkSession(secret, cookie, now + (SESSION_TTL_S - 60) * 1000) === "valid");
  t("session: expired at 2h", checkSession(secret, cookie, now + SESSION_TTL_S * 1000) === "expired");
  t("session: missing cookie", checkSession(secret, undefined, now) === "missing");
  const [p, s] = cookie.split(".");
  const forged = Buffer.from(JSON.stringify({ v: 1, iat: 0, exp: 9_999_999_999 })).toString("base64url");
  t("session: forged payload with old MAC rejected", checkSession(secret, `${forged}.${s}`, now) === "bad_signature");
  t("session: other secret rejected", checkSession(randomBytes(32).toString("base64url"), cookie, now) === "bad_signature");
  t("session: truncated MAC rejected", checkSession(secret, `${p}.${s.slice(0, 10)}`, now) === "bad_signature");
  t("session: extra dot rejected", checkSession(secret, `${cookie}.x`, now) === "malformed");
  t("cookie attrs", /^__Host-manna_console=/.test(setCookieHeader(cookie)) && /HttpOnly; Secure; SameSite=Strict$/.test(setCookieHeader(cookie)) && setCookieHeader(cookie).includes("Max-Age=7200"));

  const failed = results.filter(([, ok]) => !ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
}
