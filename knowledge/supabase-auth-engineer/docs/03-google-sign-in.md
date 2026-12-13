# "Continue with Google" with Supabase Auth, and redirect URL allow-listing
Source: https://supabase.com/docs/guides/auth/social-login/auth-google
Source: https://supabase.com/docs/guides/auth/redirect-urls
Source: https://supabase.com/docs/guides/auth/auth-identity-linking
Source: https://developers.google.com/identity/protocols/oauth2/web-server
Source: https://developers.google.com/identity/protocols/oauth2
Source: https://developers.google.com/identity/branding-guidelines
Retrieved: 2026-12-13. **None of these pages could be fetched in this session** (supabase.com refused by the proxy; Google hosts not tried). The client call is checked in the supabase-js 2.120.0 source **[pkg]** and by `examples/auth-client.ts` **[test]**; the console set-up steps are from memory **[re-check]** and must be followed from the live pages when the operator does them (runbook §11).

## Flow (server-side OAuth via Supabase, PKCE between Manna and Supabase)
1. Manna calls `supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: "https://<site>/auth/callback" } })` **[pkg][test]**.
2. Browser goes to `https://<ref>.supabase.co/auth/v1/authorize?provider=google&redirect_to=...&code_challenge=...` **[test]**, which redirects to Google's consent screen.
3. Google redirects to **Supabase's** callback `https://<ref>.supabase.co/auth/v1/callback` (this is the "Authorized redirect URI" registered in Google Cloud) **[re-check]**.
4. Supabase creates/links the user (the `on_auth_user_created` trigger makes the `profiles` row, role `user`) and redirects to `redirect_to` with `?code=` **[re-check]**; the client exchanges it (PKCE) **[pkg]**.

## Google Cloud set-up (operator, once) **[re-check all]**
- OAuth consent screen: app name "Manna", support email, scopes **`openid`, `email`, `profile` only** (non-sensitive, so no Google verification review needed for these).
- Credentials → OAuth client ID → type **Web application**.
  - Authorized JavaScript origins: the production site origin (and `http://localhost:8888` only in a separate dev Google client).
  - Authorized redirect URIs: `https://<project-ref>.supabase.co/auth/v1/callback` (exact).
- Paste the Client ID and Client secret into Supabase → Authentication → Providers → Google. **The Google client secret lives only in Supabase's dashboard**: never in this repo, in Netlify env vars or in the browser.

## Redirect URL allow-list (Supabase → Authentication → URL Configuration) **[re-check syntax]**
- **Site URL**: the production origin. Used when `redirectTo` is missing or not allowed **[pkg]**.
- **Additional Redirect URLs**: exact URLs only for production: `https://<site>/auth/callback`, `https://<site>/auth/reset`.
- Wildcards (`*`, `**`) are supported; the docs recommend exact URLs in production **[re-check]**. Manna does **not** allow-list `https://*.netlify.app/**` or `deploy-preview-*` patterns on the production project: anyone can create a `*.netlify.app` site, and a permissive pattern turns Supabase into an open redirect that hands them a login code. Previews use a separate dev project (ADR 0005).

## Identity linking
- Supabase links a Google identity to an existing user with the **same verified email** automatically **[re-check]**. Keep **Confirm email** on, so nobody can pre-register an unverified email/password account that a later Google sign-in merges into.

## Button
- Label "Continue with Google", Google "G" logo, follow Google's branding guidelines (colours, logo unaltered) **[re-check]**. Wren owns the layout in `docs/design/flows.md` §9.
