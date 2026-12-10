// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { memStore, ORIGIN, PASSWORD, PASSWORD_HASH, post, get, scryptHash, SECRET, sessionHeaders, setConsoleEnv, type MemStore } from "./helpers";

const h = vi.hoisted(() => ({ current: null as any }));
vi.mock("@netlify/blobs", () => ({ getStore: () => h.current.store, getDeployStore: () => h.current.store }));
vi.mock("../../netlify/functions/_lib/agents-index.mts", async () => {
  const { MODEL_FOR } = await import("../../netlify/functions/_lib/models.mts");
  const agents = [{ name: "qa-engineer", description: "Tests", model: "sonnet", tools: ["Read"], personality: "Sceptical.", file: "x", systemPrompt: "SECRET PROMPT TEXT" }];
  return {
    allAgents: () => agents,
    findAgent: (n: string) => agents.find((a) => a.name === n),
    publicAgent: (a: any) => ({ name: a.name, description: a.description, model: a.model, modelId: MODEL_FOR(a.model), personality: a.personality, tools: a.tools }),
  };
});

import login, { config as loginConfig } from "../../netlify/functions/console-login.mts";
import agentsFn from "../../netlify/functions/agents.mts";
import {
  checkPassword, COOKIE_NAME, consoleSecrets, createSession, GLOBAL_ATTEMPTS_PER_HOUR, globalLoginKey, hashPassword, ipBucket,
  ipKey, LOGIN_MAX_ATTEMPTS, parsePasswordHash, reserveLoginAttempt, SESSION_TTL_S, signSession, verifySessionToken,
  requireSessionAndCsrf, csrfFor,
} from "../../netlify/functions/_lib/auth.mts";

let mem: MemStore;
const ctx = (ip = "203.0.113.7") => ({ ip }) as any;
const loginReq = (password: unknown, headers: Record<string, string> = { origin: ORIGIN }) => post("/api/console/login", { password }, headers);

beforeEach(() => {
  setConsoleEnv();
  mem = memStore();
  h.current = mem;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("login", () => {
  it("accepts the right password and sets a hardened session cookie", async () => {
    const res = await login(loginReq(PASSWORD), ctx());
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie")!;
    expect(cookie).toMatch(new RegExp(`^${COOKIE_NAME}=`));
    for (const attr of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/", `Max-Age=${SESSION_TTL_S}`]) expect(cookie).toContain(attr);
    expect(cookie).not.toContain("Domain");
    const body = await res.json();
    expect(typeof body.csrf).toBe("string");
    expect(JSON.stringify(body)).not.toContain(PASSWORD);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-robots-tag")).toContain("noindex");
  });

  it("rejects a wrong password with 401 and no cookie", async () => {
    const res = await login(loginReq("wrong password!!"), ctx());
    expect(res.status).toBe(401);
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("rejects cross-origin and cross-site requests", async () => {
    expect((await login(loginReq(PASSWORD, { origin: "https://evil.example" }), ctx())).status).toBe(403);
    expect((await login(loginReq(PASSWORD, {}), ctx())).status).toBe(403);
    expect((await login(loginReq(PASSWORD, { origin: ORIGIN, "sec-fetch-site": "cross-site" }), ctx())).status).toBe(403);
  });

  it("returns 503 when the console is not configured (missing/malformed hash or weak session secret)", async () => {
    vi.stubEnv("CONSOLE_PASSWORD_HASH", "");
    expect((await login(loginReq(PASSWORD), ctx())).status).toBe(503);
    expect((await agentsFn(get("/api/console/agents", sessionHeaders()))).status).toBe(503);
    // A plaintext password in the old variable does nothing.
    setConsoleEnv({ CONSOLE_PASSWORD_HASH: undefined, CONSOLE_PASSWORD: PASSWORD });
    expect(consoleSecrets()).toBeNull();
    expect((await login(loginReq(PASSWORD), ctx())).status).toBe(503);
    for (const bad of [PASSWORD, "scrypt$131072$8$1$abc", PASSWORD_HASH.replace("scrypt$", "bcrypt$"), PASSWORD_HASH + "$x"]) {
      setConsoleEnv({ CONSOLE_PASSWORD_HASH: bad });
      expect(consoleSecrets(), bad.slice(0, 20)).toBeNull();
      expect((await login(loginReq(PASSWORD), ctx())).status).toBe(503);
    }
    setConsoleEnv({ CONSOLE_SESSION_SECRET: "short" });
    expect((await login(loginReq(PASSWORD), ctx())).status).toBe(503);
  });

  it("locks out after 5 attempts per IP, even with the right password, then backs off", async () => {
    for (let i = 0; i < LOGIN_MAX_ATTEMPTS; i++) expect((await login(loginReq("nope-nope-nope"), ctx())).status).toBe(401);
    const locked = await login(loginReq(PASSWORD), ctx());
    expect(locked.status).toBe(429);
    expect(Number(locked.headers.get("retry-after"))).toBeGreaterThanOrEqual(15 * 60 - 1);
    // Another IP is unaffected.
    expect((await login(loginReq(PASSWORD), ctx("198.51.100.1"))).status).toBe(200);
  });

  it("doubles the lockout on the next strike and resets after success", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-10T10:00:00Z") });
    const ip = "192.0.2.10";
    for (let i = 0; i < LOGIN_MAX_ATTEMPTS + 1; i++) await reserveLoginAttempt(mem.store, ip, Date.now());
    vi.setSystemTime(Date.now() + 16 * 60 * 1000);
    for (let i = 0; i < LOGIN_MAX_ATTEMPTS; i++) expect((await reserveLoginAttempt(mem.store, ip, Date.now())).ok).toBe(true);
    const r = await reserveLoginAttempt(mem.store, ip, Date.now());
    expect(r).toMatchObject({ ok: false, reason: "locked" });
    expect((r as { retryAfterS: number }).retryAfterS).toBe(30 * 60);
  });

  it("S5: a locked IP is refused without touching the site-wide counter", async () => {
    const ip = "192.0.2.77";
    const now = Date.now();
    for (let i = 0; i < LOGIN_MAX_ATTEMPTS; i++) expect((await reserveLoginAttempt(mem.store, ip, now)).ok).toBe(true);
    const used = () => Number(mem.data.get(globalLoginKey(now)) ?? 0);
    expect(used()).toBe(LOGIN_MAX_ATTEMPTS);
    // The attempt that starts the lockout and every attempt during it leave the global budget alone.
    for (let i = 0; i < 20; i++) expect((await reserveLoginAttempt(mem.store, ip, now)).ok).toBe(false);
    expect(used()).toBe(LOGIN_MAX_ATTEMPTS);
    // So a locked-out attacker can't starve the admin's IP.
    expect((await reserveLoginAttempt(mem.store, "198.51.100.4", now)).ok).toBe(true);
    expect(used()).toBe(LOGIN_MAX_ATTEMPTS + 1);
  });

  it("S5: IPv6 clients are bucketed by /64 (rotating the interface id doesn't reset the counter)", async () => {
    expect(ipBucket("2001:db8:1:2:3:4:5:6")).toBe("2001:0db8:0001:0002::/64");
    expect(ipBucket("2001:DB8:1:2::9")).toBe("2001:0db8:0001:0002::/64");
    expect(ipBucket("[2001:db8:1:2::1]")).toBe("2001:0db8:0001:0002::/64");
    expect(ipBucket("2001:db8:1:3::1")).toBe("2001:0db8:0001:0003::/64");
    expect(ipBucket("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(ipBucket("203.0.113.7")).toBe("203.0.113.7");
    expect(ipKey("2001:db8:1:2::a")).toBe(ipKey("2001:db8:1:2:ffff:ffff:ffff:ffff"));
    expect(ipKey("2001:db8:1:2::a")).not.toBe(ipKey("2001:db8:1:5::a"));
    for (let i = 0; i < LOGIN_MAX_ATTEMPTS; i++) expect((await login(loginReq("nope-nope-nope"), ctx(`2001:db8:aa:bb::${i + 1}`))).status).toBe(401);
    expect((await login(loginReq(PASSWORD), ctx("2001:db8:aa:bb::ffff"))).status).toBe(429);
    expect((await login(loginReq(PASSWORD), ctx("2001:db8:aa:cc::1"))).status).toBe(200);
  });

  it("enforces a site-wide hourly cap", async () => {
    const hour = new Date().toISOString().slice(0, 13);
    mem.data.set(`login/global/${hour}`, String(GLOBAL_ATTEMPTS_PER_HOUR));
    mem.etags.set(`login/global/${hour}`, '"g"');
    expect((await login(loginReq(PASSWORD), ctx())).status).toBe(429);
  });

  it("fails closed when Blobs is down", async () => {
    mem.ctl.failAll = true;
    expect((await login(loginReq(PASSWORD), ctx())).status).toBe(503);
  });

  it("has a Netlify rate limit as the first layer", () => {
    expect(loginConfig.rateLimit).toMatchObject({ windowSize: 60, aggregateBy: ["ip", "domain"] });
    expect(loginConfig.rateLimit!.windowSize).toBeLessThanOrEqual(180);
  });

  it("logout clears the cookie", async () => {
    const res = await login(post("/api/console/logout", {}, sessionHeaders()), ctx());
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toContain("Max-Age=0");
  });
});

describe("password hash (S4)", () => {
  it("parses only scrypt$N$r$p$salt$hash with N >= 2^17, r >= 8, p >= 1", () => {
    expect(parsePasswordHash(PASSWORD_HASH)).toMatchObject({ N: 2 ** 17, r: 8, p: 1 });
    const [, , , , salt, hash] = PASSWORD_HASH.split("$");
    for (const bad of [
      "", "scrypt", `scrypt$16384$8$1$${salt}$${hash}`, `scrypt$131072$4$1$${salt}$${hash}`, `scrypt$131071$8$1$${salt}$${hash}`,
      `scrypt$1048576$8$1$${salt}$${hash}`, `scrypt$131072$8$0$${salt}$${hash}`, `scrypt$131072$8$1$${salt}$`, `scrypt$131072$8$1$$${hash}`,
      `scrypt$131072$8$1$c2FsdA$${hash}`, `scrypt$131072$8$1$${salt}$c2hvcnQ`, `scrypt$131072$8$1$${salt}$${hash}!`, `scrypt$1e5$8$1$${salt}$${hash}`,
    ]) expect(parsePasswordHash(bad), bad).toBeNull();
  });

  it("verifies with scrypt and refuses wrong, empty, non-string and over-1-KB candidates", async () => {
    expect(await checkPassword(PASSWORD)).toBe(true);
    expect(await checkPassword(PASSWORD + " ")).toBe(false);
    expect(await checkPassword("")).toBe(false);
    expect(await checkPassword({ toString: () => PASSWORD })).toBe(false);
    expect(await checkPassword(undefined)).toBe(false);
    const long = "\u00e9".repeat(600); // 1200 bytes, 600 chars
    setConsoleEnv({ CONSOLE_PASSWORD_HASH: scryptHash(long) });
    expect(await checkPassword(long)).toBe(false);
  });

  it("NFC-normalises so composed and decomposed input match", async () => {
    setConsoleEnv({ CONSOLE_PASSWORD_HASH: await hashPassword("caf\u00e9 au lait 2026") });
    expect(await checkPassword("cafe\u0301 au lait 2026")).toBe(true);
  });

  it("scripts/hash-console-password.mjs prints a hash that verifies, and refuses short passwords", async () => {
    const out = execFileSync("node", ["scripts/hash-console-password.mjs"], { input: "a long test passphrase 42\n", encoding: "utf8" }).trim();
    expect(out).toMatch(/^scrypt\$131072\$8\$1\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/);
    expect(out).not.toContain("passphrase");
    setConsoleEnv({ CONSOLE_PASSWORD_HASH: out });
    expect(await checkPassword("a long test passphrase 42")).toBe(true);
    expect(await checkPassword("a long test passphrase 42\n")).toBe(false);
    expect(() => execFileSync("node", ["scripts/hash-console-password.mjs"], { input: "short", stdio: "pipe" })).toThrow();
  });
});

describe("session tokens", () => {
  it("round-trips and rejects tampering, other secrets and expiry", () => {
    const now = Date.parse("2026-12-10T10:00:00Z");
    const s = createSession(now);
    const t = signSession(s, SECRET);
    expect(verifySessionToken(t, SECRET, now)?.sid).toBe(s.sid);
    expect(verifySessionToken(t, SECRET + "x", now)).toBeNull();
    const [payload, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ v: 1, sid: s.sid, iat: s.iat, exp: s.exp + 99999 })).toString("base64url");
    expect(verifySessionToken(`${forged}.${sig}`, SECRET, now)).toBeNull();
    expect(verifySessionToken(`${payload}.${sig}x`, SECRET, now)).toBeNull();
    expect(verifySessionToken(`${payload}`, SECRET, now)).toBeNull();
    expect(verifySessionToken(t, SECRET, now + SESSION_TTL_S * 1000)).toBeNull();
    expect(verifySessionToken(t, SECRET, now + SESSION_TTL_S * 1000 - 1000)).not.toBeNull();
    expect(verifySessionToken(signSession(createSession(now + 3600_000), SECRET), SECRET, now)).toBeNull(); // issued in the future
  });

  it("requires same origin and the session's CSRF token for state changes", () => {
    const s = createSession();
    const cookie = `${COOKIE_NAME}=${signSession(s, SECRET)}`;
    const mk = (hdr: Record<string, string>) => post("/api/console/chat", {}, { cookie, ...hdr });
    expect(requireSessionAndCsrf(mk({ origin: ORIGIN, "x-csrf-token": csrfFor(s.sid, SECRET) })).ok).toBe(true);
    const bad: Record<string, string>[] = [
      { origin: ORIGIN },
      { origin: ORIGIN, "x-csrf-token": csrfFor("other", SECRET) },
      { origin: "https://evil.example", "x-csrf-token": csrfFor(s.sid, SECRET) },
      { origin: ORIGIN, "sec-fetch-site": "same-site", "x-csrf-token": csrfFor(s.sid, SECRET) },
    ];
    for (const hdr of bad) {
      const g = requireSessionAndCsrf(mk(hdr));
      expect(g.ok).toBe(false);
      if (!g.ok) expect(g.response.status).toBe(403);
    }
  });
});

describe("GET /api/console/agents", () => {
  it("401 without a session, 401 with an expired one", async () => {
    expect((await agentsFn(get("/api/console/agents"))).status).toBe(401);
    const old = sessionHeaders({ nowMs: Date.now() - (SESSION_TTL_S + 5) * 1000 });
    expect((await agentsFn(get("/api/console/agents", old))).status).toBe(401);
  });

  it("lists agents with model and personality but never the system prompt", async () => {
    const res = await agentsFn(get("/api/console/agents", sessionHeaders()));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.agents).toEqual([
      { name: "qa-engineer", description: "Tests", model: "sonnet", modelId: "claude-sonnet-5-5", personality: "Sceptical.", tools: ["Read"] },
    ]);
    expect(JSON.stringify(body)).not.toContain("SECRET PROMPT TEXT");
    expect(JSON.stringify(body)).not.toContain("test-token");
    expect(body.branch).toBe("main");
    expect(typeof body.csrf).toBe("string");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
