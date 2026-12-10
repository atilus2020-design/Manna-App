// Shared test doubles for the Agent Console functions: in-memory Blobs store with etags and conditional writes,
// env setup, signed-session requests, and a scripted GitHub fetch.
import { scryptSync } from "node:crypto";
import { vi } from "vitest";
import { csrfFor, createSession, signSession, COOKIE_NAME } from "../../netlify/functions/_lib/auth.mts";

export const ORIGIN = "https://manna.example";
export const PASSWORD = "correct horse battery staple";
export const SECRET = "s".repeat(40) + "-session-secret";

/** CONSOLE_PASSWORD_HASH for PASSWORD, in the production format and parameters (N=2^17, r=8, p=1). */
export function scryptHash(password: string, salt = Buffer.from("manna-test-salt!")): string {
  const dk = scryptSync(password.normalize("NFC"), salt, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });
  return ["scrypt", 2 ** 17, 8, 1, salt.toString("base64url"), dk.toString("base64url")].join("$");
}
export const PASSWORD_HASH = scryptHash(PASSWORD);

export function setConsoleEnv(extra: Record<string, string | undefined> = {}) {
  const env: Record<string, string | undefined> = {
    CONSOLE_PASSWORD_HASH: PASSWORD_HASH,
    CONSOLE_SESSION_SECRET: SECRET,
    GITHUB_TOKEN: "github_pat_test-token-not-a-secret",
    GITHUB_REPO: "acme/manna",
    GITHUB_BRANCH: "main",
    ANTHROPIC_API_KEY: "test-key",
    CONTEXT: "production",
    CONSOLE_DAILY_CALL_LIMIT: undefined,
    ...extra,
  };
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v as string);
  for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k];
}

export interface MemStore {
  data: Map<string, string>;
  etags: Map<string, string>;
  ctl: { failAll: boolean; conflictOnce: Set<string>; noEtag: boolean };
  store: any;
}

export function memStore(): MemStore {
  const data = new Map<string, string>();
  const etags = new Map<string, string>();
  const ctl = { failAll: false, conflictOnce: new Set<string>(), noEtag: false };
  let ver = 0;
  const check = () => {
    if (ctl.failAll) throw new Error("blobs down");
  };
  const bump = (k: string) => {
    etags.set(k, `"e${++ver}"`);
    return ctl.noEtag ? undefined : etags.get(k);
  };
  const parse = (k: string, type?: string) => {
    const v = data.get(k)!;
    return type === "json" ? JSON.parse(v) : v;
  };
  const store = {
    getWithMetadata: vi.fn(async (k: string, o?: { type?: string }) => {
      check();
      if (!data.has(k)) return null;
      return { data: parse(k, o?.type), etag: ctl.noEtag ? undefined : etags.get(k), metadata: {} };
    }),
    get: vi.fn(async (k: string, o?: { type?: string }) => {
      check();
      return data.has(k) ? parse(k, o?.type) : null;
    }),
    set: vi.fn(async (k: string, v: string, o?: { onlyIfNew?: boolean; onlyIfMatch?: string }) => {
      check();
      if (ctl.conflictOnce.has(k)) {
        ctl.conflictOnce.delete(k);
        return { modified: false };
      }
      if (o?.onlyIfNew && data.has(k)) return { modified: false };
      if (o?.onlyIfMatch !== undefined && etags.get(k) !== o.onlyIfMatch) return { modified: false };
      data.set(k, v);
      return { modified: true, etag: bump(k) };
    }),
    setJSON: vi.fn(async (k: string, v: unknown) => {
      check();
      data.set(k, JSON.stringify(v));
      return { modified: true, etag: bump(k) };
    }),
    delete: vi.fn(async (k: string) => {
      check();
      data.delete(k);
    }),
    list: vi.fn(async (o?: { prefix?: string }) => {
      check();
      return { blobs: [...data.keys()].filter((k) => !o?.prefix || k.startsWith(o.prefix)).map((key) => ({ key, etag: etags.get(key) })), directories: [] };
    }),
  };
  return { data, etags, ctl, store };
}

export function sessionHeaders(opts: { nowMs?: number; csrf?: boolean; origin?: string | null } = {}): Record<string, string> {
  const s = createSession(opts.nowMs ?? Date.now());
  const h: Record<string, string> = { cookie: `${COOKIE_NAME}=${signSession(s, SECRET)}` };
  if (opts.csrf !== false) h["x-csrf-token"] = csrfFor(s.sid, SECRET);
  if (opts.origin !== null) h.origin = opts.origin ?? ORIGIN;
  return h;
}

export function post(path: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`${ORIGIN}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

export function get(path: string, headers: Record<string, string> = {}): Request {
  return new Request(`${ORIGIN}${path}`, { method: "GET", headers });
}

// ---------------------------------------------------------------------------
// Scripted GitHub

export const SHA = (c: string) => c.repeat(40).slice(0, 40);

export interface GhCall {
  method: string;
  path: string;
  body?: any;
  headers: Record<string, string>;
}

type Route = (call: GhCall) => Response | undefined;

/** A fetch double for api.github.com. `routes` are tried in order; unmatched calls return 500. */
export function githubFetch(routes: Route[]) {
  const calls: GhCall[] = [];
  const fn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => (headers[k] = v));
    const call: GhCall = {
      method: init?.method ?? "GET",
      path: url.pathname.replace(/^\/repos\/acme\/manna/, "") + url.search,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      headers,
    };
    calls.push(call);
    if (url.origin !== "https://api.github.com") return new Response("blocked", { status: 599 });
    for (const r of routes) {
      const res = r(call);
      if (res) return res;
    }
    return new Response("{}", { status: 500 });
  });
  return { fn, calls };
}

export const j = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
