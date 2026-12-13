# Manna auth design (as decided, not built)
Source: Manna-internal. `docs/adr/0005-supabase-auth-and-roles.md`, `docs/security/threat-model.md`, `docs/design/flows.md` §9, `docs/build-plan.md`.
Written: 2026-12-13

## Who can do what
| Caller | Scan, allergy, compare (browser only) | `POST /api/recipe` | `/console`, `/api/console/*` (agents, chat, proposals, approve) |
|---|---|---|---|
| Not signed in | yes | 401 | 401 (UI shows sign-in) |
| Signed in, role `user` | yes | yes | 403 (page not shown) |
| Signed in, role `super_admin` | yes | yes | yes; Approve also needs the step-up password |

## Function guard (every function, every request)
`requireRole(req, cfg, allowed)` in `netlify/functions/_lib/supabase-auth.mts` (planned; reference implementation and 16 tested cases in `examples/verify-request.ts`):
1. `Authorization: Bearer <jwt>` only; no cookies.
2. `jose.jwtVerify` with the project JWKS, `issuer = ${SUPABASE_URL}/auth/v1`, `audience = "authenticated"`, `algorithms = ["ES256","RS256"]`; JWT `role` must be `authenticated`; `is_anonymous` must not be true; `sub` must be a UUID.
3. Role read fresh: `GET ${SUPABASE_URL}/rest/v1/profiles?select=role&id=eq.<sub>` with `apikey: <publishable>`, `Authorization: Bearer <user jwt>`, `Accept: application/vnd.pgrst.object+json`, 3 s timeout.
4. 401 / 403 / 503 (fail closed). Responses keep the console's headers (`no-store`, `noindex`, CSP `default-src 'none'`).
5. Approve additionally calls `GET /auth/v1/user` with the token (server-side session check) and the existing step-up password.

## Env vars
| Name | Where | Secret |
|---|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | browser bundle | no (public by design) |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Functions | no |
| anything `sb_secret_...` / `service_role` | **nowhere** | n/a: `check:secrets` fails the build if one appears in `dist/` |

## Retired by this design
`console-login` and `CONSOLE_SESSION_SECRET` (cookie session + CSRF token). `CONSOLE_PASSWORD_HASH` stays as the Approve step-up.
