// Example: the browser side of Manna sign-in with supabase-js v2 (tested with 2.120.0).
// Planned home: src/lib/auth/supabase.ts + the auth screens in docs/design/flows.md section 9. Not app code yet.
//
// Shows the exact calls and what they send to Supabase Auth:
//   createClient(url, PUBLISHABLE key, { auth: { flowType: "pkce" } })
//   signUp / signInWithPassword / signInWithOAuth({ provider: "google" }) / resetPasswordForEmail /
//   updateUser({ password }) after PASSWORD_RECOVERY / signOut({ scope: "local" })
// The network is a mocked fetch playing Supabase Auth; it asserts what the client sends.
// Run:  node auth-client.ts
import assert from "node:assert/strict";
import { createClient, type SupportedStorage } from "@supabase/supabase-js";

const SUPABASE_URL = "https://abcdefghijklmnopqrst.supabase.co";       // VITE_SUPABASE_URL (public)
const PUBLISHABLE = "sb_publishable_TESTONLY_not_a_real_key";            // VITE_SUPABASE_PUBLISHABLE_KEY (public)
const SITE = "https://manna.example";

// Only the publishable key may ever reach the browser bundle. A guard like this belongs in the client module.
function assertPublishable(key: string): string {
  if (!key.startsWith("sb_publishable_")) throw new Error("Supabase key must be the publishable key (sb_publishable_...)");
  return key;
}

type Seen = { method: string; path: string; query: string; headers: Record<string, string>; body: any };
const seen: Seen[] = [];
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const fakeJwt = b64({ alg: "ES256", kid: "k1" }) + "." + b64({ sub: "u1", exp: Math.floor(Date.now() / 1000) + 3600, role: "authenticated" }) + ".sig";
const user = { id: "u1", aud: "authenticated", role: "authenticated", email: "bob@example.test", app_metadata: {}, user_metadata: {}, created_at: "2026-12-13T00:00:00Z" };
const session = { access_token: fakeJwt, refresh_token: "r1", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user };

const mockFetch: typeof fetch = async (input, init) => {
  const u = new URL(String(input));
  const headers = Object.fromEntries(new Headers(init?.headers).entries());
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  seen.push({ method: init?.method ?? "GET", path: u.pathname, query: u.search, headers, body });
  const ok = (o: unknown) => Response.json(o);
  switch (u.pathname) {
    case "/auth/v1/signup": return ok({ ...user, identities: [{}] });                 // Confirm email ON -> user, no session
    case "/auth/v1/token": return ok(session);                                        // password grant
    case "/auth/v1/recover": return ok({});
    case "/auth/v1/user": return ok(user);
    case "/auth/v1/logout": return new Response(null, { status: 204 });
    default: return new Response("not mocked: " + u.pathname, { status: 500 });
  }
};

// In the browser, omit `storage` (defaults to localStorage). Node has none, so use a Map.
const mem = new Map<string, string>();
const storage: SupportedStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) };

const supabase = createClient(SUPABASE_URL, assertPublishable(PUBLISHABLE), {
  auth: { flowType: "pkce", detectSessionInUrl: false /* true in the browser */, autoRefreshToken: false, persistSession: true, storage },
  global: { fetch: mockFetch },
});
const events: string[] = [];
supabase.auth.onAuthStateChange((event) => { events.push(event); });

// 1. Register
const r1 = await supabase.auth.signUp({ email: "bob@example.test", password: "correct horse battery staple",
  options: { emailRedirectTo: `${SITE}/auth/callback` } });
assert.equal(r1.error, null); assert.equal(r1.data.session, null);   // must confirm email first
const s1 = seen.at(-1)!;
assert.equal(s1.headers["apikey"], PUBLISHABLE);
assert.equal(s1.headers["authorization"], `Bearer ${PUBLISHABLE}`);  // auth-js 2.120.0 sends the (public) key as Bearer to /auth/v1 too; harmless, it is not a user token
assert.equal(s1.body.code_challenge_method, "s256"); assert.ok(s1.body.code_challenge);
assert.equal(new URLSearchParams(s1.query).get("redirect_to"), `${SITE}/auth/callback`);
assert.deepEqual(s1.body.data, {});                                   // never send a role here; the DB ignores it anyway
console.log("ok - signUp: POST /auth/v1/signup, PKCE challenge, redirect_to=/auth/callback, session=null until email confirmed");

// 2. Log in
const r2 = await supabase.auth.signInWithPassword({ email: "bob@example.test", password: "correct horse battery staple" });
assert.equal(r2.error, null); assert.equal(r2.data.session?.access_token, fakeJwt);
assert.equal(seen.at(-1)!.path + seen.at(-1)!.query, "/auth/v1/token?grant_type=password");
console.log("ok - signInWithPassword: POST /auth/v1/token?grant_type=password -> session");

// 3. Calling our own Netlify Function: send the access token explicitly (no cookies).
const { data: { session: cur } } = await supabase.auth.getSession();
const apiHeaders = { Authorization: `Bearer ${cur!.access_token}` };
assert.ok(apiHeaders.Authorization.startsWith("Bearer eyJ"));
console.log("ok - function call carries Authorization: Bearer <access token>");

// 4. Continue with Google (skipBrowserRedirect only so the test can read the URL; the app lets it redirect)
const r4 = await supabase.auth.signInWithOAuth({ provider: "google",
  options: { redirectTo: `${SITE}/auth/callback`, skipBrowserRedirect: true } });
assert.equal(r4.error, null);
const g = new URL(r4.data.url!);
assert.equal(g.origin + g.pathname, `${SUPABASE_URL}/auth/v1/authorize`);
assert.equal(g.searchParams.get("provider"), "google");
assert.equal(g.searchParams.get("redirect_to"), `${SITE}/auth/callback`);
assert.equal(g.searchParams.get("code_challenge_method"), "s256"); assert.ok(g.searchParams.get("code_challenge"));
console.log(`ok - signInWithOAuth(google): ${g.origin}${g.pathname}?provider=google&redirect_to=<site>/auth/callback&code_challenge=...`);

// 5. Forgot password
const r5 = await supabase.auth.resetPasswordForEmail("bob@example.test", { redirectTo: `${SITE}/auth/reset` });
assert.equal(r5.error, null);
const s5 = seen.at(-1)!;
assert.equal(s5.path, "/auth/v1/recover"); assert.equal(new URLSearchParams(s5.query).get("redirect_to"), `${SITE}/auth/reset`);
assert.ok(s5.body.code_challenge);
console.log("ok - resetPasswordForEmail: POST /auth/v1/recover, redirect_to=/auth/reset, PKCE");

// 6. Set the new password (in the app: after the PASSWORD_RECOVERY event on /auth/reset)
const r6 = await supabase.auth.updateUser({ password: "a new long passphrase 2026" });
assert.equal(r6.error, null);
assert.equal(seen.at(-1)!.method, "PUT"); assert.equal(seen.at(-1)!.path, "/auth/v1/user");
assert.equal(seen.at(-1)!.headers["authorization"], `Bearer ${fakeJwt}`);
console.log("ok - updateUser({password}): PUT /auth/v1/user with the user's token");

// 7. Log out (this device only)
const r7 = await supabase.auth.signOut({ scope: "local" });
assert.equal(r7.error, null);
assert.equal(seen.at(-1)!.path + seen.at(-1)!.query, "/auth/v1/logout?scope=local");
assert.equal((await supabase.auth.getSession()).data.session, null);
console.log("ok - signOut({scope:'local'}): POST /auth/v1/logout?scope=local, local session cleared");

assert.throws(() => assertPublishable("sb_secret_whatever"));
console.log("ok - a secret key is refused by the client guard");
await new Promise((r) => setTimeout(r, 0));
console.log("auth events:", events.join(" -> "));
console.log("OK auth-client: 8 checks passed");
