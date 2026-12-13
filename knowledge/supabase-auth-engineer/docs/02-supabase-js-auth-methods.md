# supabase-js v2 auth methods Manna uses
Source: https://supabase.com/docs/reference/javascript/auth-signup
Source: https://supabase.com/docs/reference/javascript/auth-signinwithpassword
Source: https://supabase.com/docs/reference/javascript/auth-signinwithoauth
Source: https://supabase.com/docs/reference/javascript/auth-resetpasswordforemail
Source: https://supabase.com/docs/reference/javascript/auth-updateuser
Source: https://supabase.com/docs/reference/javascript/auth-signout
Source: https://supabase.com/docs/reference/javascript/auth-onauthstatechange
Source: https://supabase.com/docs/guides/auth/sessions/pkce-flow
Source: https://supabase.com/docs/guides/auth/passwords
Source (checked): `@supabase/auth-js` 2.120.0 `src/GoTrueClient.ts` and `src/lib/types.ts` (the reference pages above are generated from these JSDoc comments)
Retrieved: 2026-12-13. supabase.com was not reachable from this session; every line below was checked in the 2.120.0 source **[pkg]** or by `examples/auth-client.ts` **[test]** unless marked **[re-check]**.

## Client
```ts
createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { flowType: "pkce" } })
```
- `flowType` default is `'implicit'` (tokens come back in the URL fragment); `'pkce'` sends a `code_challenge` (`code_challenge_method: "s256"`) and returns a `?code=` that the client exchanges **[pkg][test]**. Manna uses **PKCE** for sign-up confirmation, Google and password recovery.
- `detectSessionInUrl` (default true in browsers) makes the client exchange the `?code=` automatically on the callback page; `exchangeCodeForSession(code)` does it by hand **[pkg]**.
- Register `onAuthStateChange` right after `createClient`, because OAuth and recovery arrive by redirect **[pkg]**.

## Methods
| Call | Request **[test]** | Notes |
|---|---|---|
| `signUp({ email, password, options: { emailRedirectTo } })` | `POST /auth/v1/signup?redirect_to=...` with `code_challenge` | With **Confirm email** on: returns `user`, `session: null` until the link is clicked. For an already-registered confirmed email with confirmations on, an **obfuscated fake user** comes back (no error), so the UI must not reveal whether an email exists **[pkg]**. Never pass a role in `options.data`. |
| `signInWithPassword({ email, password })` | `POST /auth/v1/token?grant_type=password` | Returns a session. Errors must be shown generically ("Email or password is wrong"). |
| `signInWithOAuth({ provider: "google", options: { redirectTo } })` | returns `url` = `/auth/v1/authorize?provider=google&redirect_to=...&code_challenge=...&code_challenge_method=s256` | Redirects the browser unless `skipBrowserRedirect: true`. `redirectTo` must be in the project's redirect allow-list, else Auth falls back to the Site URL **[pkg: "defaults to the SITE_URL"]**. Options: `scopes` (space-separated), `queryParams` (e.g. `prompt`). |
| `resetPasswordForEmail(email, { redirectTo })` | `POST /auth/v1/recover?redirect_to=...` with `code_challenge` | Always show the same "If an account exists, we sent a link" message. |
| `updateUser({ password })` | `PUT /auth/v1/user` with the user's token | Call after the `PASSWORD_RECOVERY` event on the reset page. Also used for `data` (user-controlled metadata: never for roles). |
| `signOut({ scope })` | `POST /auth/v1/logout?scope=local\|global\|others` | **Default scope is `global`** (every device). Manna's "Log out" button uses `local`; "Sign out everywhere" uses `global`. Issued access tokens stay valid until `exp` **[pkg]**. |
| `getSession()` | none (storage) | Fine in the browser for UI; never for server authorisation **[pkg]**. |
| `getUser(jwt?)` | `GET /auth/v1/user` | Server-validated **[pkg]**. |
| `getClaims(jwt?)` | JWKS fetch (cached) or `getUser` fallback | No `iss`/`aud` check **[pkg]**; see note 01. |

## Password policy and abuse
- Minimum password length, required character classes and leaked-password protection are project settings (Auth → Providers → Email / Attack protection) **[re-check]**; leaked-password protection may be plan-dependent **[re-check]**.
- Email sending uses Supabase's built-in SMTP by default, which is rate-limited and meant for testing; configure custom SMTP before launch **[re-check]**.
- CAPTCHA (`captchaToken` option on signUp, signIn, resetPasswordForEmail) is supported **[pkg]**; enabling it is a project setting plus a widget, deferred unless abuse appears.
