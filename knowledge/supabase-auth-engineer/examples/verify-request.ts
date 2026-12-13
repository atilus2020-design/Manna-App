// Example: how EVERY Manna Netlify Function authenticates a request with Supabase Auth.
// Planned home: netlify/functions/_lib/supabase-auth.mts (owner supabase-auth-engineer). Not app code yet.
//
//   1. Read "Authorization: Bearer <access token>" (no cookie; the browser sends it explicitly).
//   2. Verify the JWT locally against the project's JWKS (/auth/v1/.well-known/jwks.json) with a pinned
//      issuer (<SUPABASE_URL>/auth/v1), audience "authenticated" and an asymmetric-only algorithm list.
//      supabase-js getClaims() is NOT used here: it checks signature and exp but not iss/aud (auth-js 2.120.0).
//   3. Look up the app role FRESH on every request: GET /rest/v1/profiles?select=role&id=eq.<sub>
//      with apikey = publishable key and Authorization = the user's own token. RLS returns only the
//      caller's row, and PostgREST verifies the token a second time. No secret / service_role key anywhere.
//   4. Fail closed: any doubt -> 401 (who are you?) / 403 (not allowed) / 503 (cannot check right now).
//
// Run:  node verify-request.ts      (jose 6.x; ES256 keys generated in-process; PostgREST is a mocked fetch)
import assert from "node:assert/strict";
import {
  SignJWT, jwtVerify, generateKeyPair, exportJWK, createLocalJWKSet, errors,
  type JWTVerifyGetKey, type JWTPayload,
} from "jose";

export type AppRole = "user" | "super_admin";
export type AuthConfig = {
  supabaseUrl: string;        // https://<project-ref>.supabase.co   (SUPABASE_URL, not secret)
  publishableKey: string;     // sb_publishable_...                  (SUPABASE_PUBLISHABLE_KEY, not secret)
  jwks: JWTVerifyGetKey;      // production: createRemoteJWKSet(new URL(`${supabaseUrl}/auth/v1/.well-known/jwks.json`)) at module scope
  fetch?: typeof fetch;
};
export type AuthResult =
  | { ok: true; userId: string; role: AppRole; sessionId: string | undefined }
  | { ok: false; status: 401 | 403 | 503; code: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_TOKEN_CHARS = 8192;

export async function requireRole(req: Request, cfg: AuthConfig, allowed: readonly AppRole[]): Promise<AuthResult> {
  // 1. Bearer token only.
  const header = req.headers.get("authorization") ?? "";
  const m = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(header);
  if (!m || m[1].length > MAX_TOKEN_CHARS) return { ok: false, status: 401, code: "no_token" };
  const token = m[1];

  // 2. Local verification: signature (JWKS), exp/nbf, iss, aud, algorithm allow-list.
  let claims: JWTPayload;
  try {
    ({ payload: claims } = await jwtVerify(token, cfg.jwks, {
      issuer: `${cfg.supabaseUrl}/auth/v1`,
      audience: "authenticated",
      algorithms: ["ES256", "RS256"],     // never HS256 (shared secret) and never "none"
      requiredClaims: ["sub", "exp", "iat"],
    }));
  } catch (e) {
    return { ok: false, status: 401, code: e instanceof errors.JWTExpired ? "token_expired" : "invalid_token" };
  }
  if (claims.role !== "authenticated") return { ok: false, status: 401, code: "not_authenticated_role" }; // JWT role, not app role
  if (claims.is_anonymous === true) return { ok: false, status: 403, code: "anonymous_user" };
  const sub = String(claims.sub);
  if (!UUID.test(sub)) return { ok: false, status: 401, code: "invalid_token" };   // also keeps the filter below injection-free

  // 3. Fresh role lookup through RLS, as the user, with the publishable key.
  let res: Response;
  try {
    res = await (cfg.fetch ?? fetch)(`${cfg.supabaseUrl}/rest/v1/profiles?select=role&id=eq.${sub}`, {
      headers: {
        apikey: cfg.publishableKey,
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.pgrst.object+json",    // exactly one row, else 406
      },
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    return { ok: false, status: 503, code: "role_unavailable" };
  }
  if (res.status === 401) return { ok: false, status: 401, code: "invalid_token" };
  if (res.status === 406) return { ok: false, status: 403, code: "no_profile" };
  if (!res.ok) return { ok: false, status: 503, code: "role_unavailable" };
  const body = (await res.json()) as { role?: unknown };
  const role = body.role;
  if (role !== "user" && role !== "super_admin") return { ok: false, status: 403, code: "unknown_role" };

  // 4. Authorisation.
  if (!allowed.includes(role)) return { ok: false, status: 403, code: "forbidden" };
  return { ok: true, userId: sub, role, sessionId: typeof claims.session_id === "string" ? claims.session_id : undefined };
}

// ----------------------------------------------------------------------------------------------- tests
const URL_ = "https://abcdefghijklmnopqrst.supabase.co";
const PUB = "sb_publishable_TESTONLY_not_a_real_key";
const ISS = `${URL_}/auth/v1`;
const ALICE = "aaaaaaaa-0000-4000-8000-000000000001"; // super_admin
const BOB = "bbbbbbbb-0000-4000-8000-000000000002";   // user
const CAROL = "cccccccc-0000-4000-8000-000000000003";  // signed up, but no profile row

const { publicKey, privateKey } = await generateKeyPair("ES256");
const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "ES256", use: "sig" };
const jwks = createLocalJWKSet({ keys: [jwk] });
const other = await generateKeyPair("ES256");

async function token(sub: string, o: { iss?: string; aud?: string; exp?: string | number; key?: CryptoKey; extra?: Record<string, unknown> } = {}) {
  return new SignJWT({ role: "authenticated", session_id: "s-1", is_anonymous: false, ...o.extra })
    .setProtectedHeader({ alg: "ES256", kid: "k1", typ: "JWT" })
    .setSubject(sub).setIssuer(o.iss ?? ISS).setAudience(o.aud ?? "authenticated")
    .setIssuedAt().setExpirationTime(o.exp ?? "1h").sign(o.key ?? privateKey);
}

const roles: Record<string, AppRole> = { [ALICE]: "super_admin", [BOB]: "user" };
const seen: { url: string; headers: Record<string, string> }[] = [];
let postgrestDown = false;
const mockFetch: typeof fetch = async (input, init) => {
  const url = String(input);
  const headers = Object.fromEntries(new Headers(init?.headers).entries());
  seen.push({ url, headers });
  if (postgrestDown) return new Response("{}", { status: 500 });
  const id = /id=eq\.([0-9a-f-]{36})$/.exec(url)?.[1] ?? "";
  // Real PostgREST + RLS returns only the caller's row; the mock trusts the URL id, which is the verified sub.
  if (!roles[id]) return new Response(JSON.stringify({ code: "PGRST116" }), { status: 406 });
  return Response.json({ role: roles[id] });
};
const cfg: AuthConfig = { supabaseUrl: URL_, publishableKey: PUB, jwks, fetch: mockFetch };
const CONSOLE: readonly AppRole[] = ["super_admin"];
const SIGNED_IN: readonly AppRole[] = ["user", "super_admin"];
const req = (auth?: string) => new Request("https://manna.example/api/console/chat", { method: "POST", headers: auth ? { authorization: auth } : {} });
const check = async (name: string, r: Promise<AuthResult>, want: Partial<AuthResult>) => {
  const got = await r;
  for (const [k, v] of Object.entries(want)) assert.equal((got as any)[k], v, `${name}: ${k} = ${JSON.stringify((got as any)[k])}`);
  console.log(`ok - ${name} -> ${got.ok ? `200 ${(got as any).role}` : `${(got as any).status} ${(got as any).code}`}`);
};

await check("super_admin on console endpoint", requireRole(req(`Bearer ${await token(ALICE)}`), cfg, CONSOLE), { ok: true, role: "super_admin" });
await check("user on console endpoint", requireRole(req(`Bearer ${await token(BOB)}`), cfg, CONSOLE), { ok: false, status: 403, code: "forbidden" });
await check("user on signed-in endpoint (recipe)", requireRole(req(`Bearer ${await token(BOB)}`), cfg, SIGNED_IN), { ok: true, role: "user" });
await check("no Authorization header", requireRole(req(), cfg, CONSOLE), { status: 401, code: "no_token" });
await check("publishable key sent as Bearer", requireRole(req(`Bearer ${PUB}`), cfg, CONSOLE), { status: 401, code: "no_token" });
await check("expired token", requireRole(req(`Bearer ${await token(ALICE, { exp: Math.floor(Date.now() / 1000) - 10 })}`), cfg, CONSOLE), { status: 401, code: "token_expired" });
await check("wrong issuer (other project)", requireRole(req(`Bearer ${await token(ALICE, { iss: "https://evil.supabase.co/auth/v1" })}`), cfg, CONSOLE), { status: 401, code: "invalid_token" });
await check("wrong audience", requireRole(req(`Bearer ${await token(ALICE, { aud: "anon" })}`), cfg, CONSOLE), { status: 401, code: "invalid_token" });
await check("signed by another key, same kid", requireRole(req(`Bearer ${await token(ALICE, { key: other.privateKey })}`), cfg, CONSOLE), { status: 401, code: "invalid_token" });
const hs = await new SignJWT({ role: "authenticated" }).setProtectedHeader({ alg: "HS256", kid: "k1" }).setSubject(ALICE)
  .setIssuer(ISS).setAudience("authenticated").setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode("x".repeat(32)));
await check("HS256 token (algorithm confusion)", requireRole(req(`Bearer ${hs}`), cfg, CONSOLE), { status: 401, code: "invalid_token" });
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const none = `${b64({ alg: "none" })}.${b64({ sub: ALICE, role: "authenticated", iss: ISS, aud: "authenticated", exp: 9e9, iat: 1 })}.x`;
await check("alg none", requireRole(req(`Bearer ${none}`), cfg, CONSOLE), { status: 401, code: "invalid_token" });
await check("forged 'app_role: super_admin' claim is ignored", requireRole(req(`Bearer ${await token(BOB, { extra: { app_role: "super_admin", user_metadata: { role: "super_admin" } } })}`), cfg, CONSOLE), { status: 403, code: "forbidden" });
await check("anonymous sign-in user", requireRole(req(`Bearer ${await token(BOB, { extra: { is_anonymous: true } })}`), cfg, SIGNED_IN), { status: 403, code: "anonymous_user" });
await check("sub is not a UUID", requireRole(req(`Bearer ${await token("x&role=eq.super_admin")}`), cfg, CONSOLE), { status: 401, code: "invalid_token" });
await check("user without profile row", requireRole(req(`Bearer ${await token(CAROL)}`), cfg, SIGNED_IN), { status: 403, code: "no_profile" });
postgrestDown = true;
await check("role lookup fails -> fail closed", requireRole(req(`Bearer ${await token(ALICE)}`), cfg, CONSOLE), { status: 503, code: "role_unavailable" });

// What went over the wire to Supabase: publishable key in apikey, the USER's token as Bearer, never a secret key.
const last = seen.at(-1)!;
assert.equal(last.headers["apikey"], PUB);
assert.ok(last.headers["authorization"].startsWith("Bearer eyJ"));
assert.ok(!JSON.stringify(seen).includes("sb_secret_") && !JSON.stringify(seen).includes("service_role"));
console.log(`role lookup request: GET ${last.url.replace(URL_, "<SUPABASE_URL>")} | apikey=<publishable> | Authorization=Bearer <user token>`);
console.log("OK verify-request: 16 scenarios passed");
