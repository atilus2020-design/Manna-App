# 06 — Testing and accessibility

## 1. Test pyramid

| Layer | Tool | What it covers |
|---|---|---|
| Unit | **Vitest** | `scoring.ts` (allergy verdicts, the Manna score, risk levels), the OFF client's cache and token bucket, the path allow-list and secret scanner, model-alias mapping, and frontmatter parsing |
| Contract | Vitest + recorded fixtures | Real OFF JSON for 10–20 barcodes saved in `tests/fixtures/off/`: found, not found, missing nutriments, no `nova_group`, many additives, a drink (per 100 ml). **Tests never hit the live OFF API.** |
| Function | Vitest calling the handler with `new Request(...)` | Auth gate, CSRF, rate-limit responses, the approve flow against a mocked GitHub, and (once background jobs are built) job idempotency when the same step is replayed. Mocking uses Vitest only, with no extra library: `vi.stubGlobal("fetch", …)` fakes GitHub and Claude HTTP, and `vi.mock("@netlify/blobs", …)` gives an in-memory store. `fake-indexeddb` (loaded in `tests/setup.ts`) backs the IndexedDB cache in unit tests. |
| End-to-end | **Playwright** (`--trace off` by default) | Scan via manual entry, allergy verdicts, compare, offline re-scan, install hint, and the console flow login → chat (mocked Claude) → proposal → approve (mocked GitHub). Network is mocked with Playwright's own `context.route` / `page.route` (OFF fixtures, `/api/recipe`, `/api/console/**`). |
| PWA / performance | **Lighthouse CI** on the Deploy Preview | Installable manifest, service worker, performance ≥ 90 on mobile, accessibility = 100 |
| Accessibility | **axe-core** (`@axe-core/playwright`) on every page and state | Zero serious or critical violations (fails CI) |
| Data integrity | A script in CI | Every "Extremely high" entry in `chemical-overrides.json` has `regulator`, `document`, `date` and `url`; the generated risk table is non-empty; `agents.json` validates |

Scenarios that must stay green:
1. Unknown barcode leads to "not found" and offers manual entry. The negative result is cached for 24 h, so no second network call happens.
2. A product with `allergens_tags` empty **and** no ingredients shows **Unknown**, never ✅.
3. A user allergen found only in `traces_tags` shows **May contain**.
4. E250 shows **High** with a source link, and E951 shows **Low** with the IARC context line.
5. The 16th product request in one minute is queued by the client token bucket and not sent.
6. A proposal touching `netlify.toml` or `.claude/agents/x.md` is rejected at propose time **and** at approve time, even if the Blobs record is tampered with.
7. Approving twice creates exactly one commit.
8. `dist/` contains no `sk-ant-` or `github_pat_` strings, checked by a grep step.
9. (ADR 0005, once auth is built) A `user` can never become `super_admin` through the Data API, and every function returns 401 without a token and 403 for the wrong role (§5: A-D1…A-D6, A-F1). `dist/` contains no `sb_secret_` key or `service_role` JWT.

Camera scanning in CI: Chromium launched with `--use-fake-device-for-media-stream --use-file-for-fake-video-capture=tests/fixtures/ean13.y4m`. Test real devices manually before each release: one iPhone (Safari and the Home Screen app) and one mid-range Android phone (Chrome).

## 2. Accessibility (target: WCAG 2.2 AA)

**Scanner**
- The camera view has a text alternative: "Point the camera at a barcode". Results are announced through an `aria-live="polite"` region, and allergy "Contains" through `role="alert"`.
- **Manual barcode entry is always visible**, not hidden behind an error. This covers users who cannot aim a camera (WCAG 2.5.1 / 2.5.7 alternatives to gestures and dragging).
- A haptic buzz (`navigator.vibrate`, where available) is an *addition* to the on-screen and announced result, never a replacement.

**Verdicts and scores**
- Never use colour alone (1.4.1). Every verdict has an icon, a text label and a shape.
- Contrast is at least 4.5:1 for text and 3:1 for icons and focus rings (1.4.3 / 1.4.11). Nutri-Score letters also get a text label ("Nutri-Score E, lowest").
- Risk levels are words (Low / Moderate / High / Extremely high), not only colour bars.

**Layout and input**
- Touch targets are at least 24×24 CSS px (2.5.8); 44×44 is preferred for primary actions.
- The layout works at 320 px width and 200 % zoom (1.4.10). It respects `prefers-reduced-motion` and `prefers-color-scheme`. Dynamic type uses `rem`, so it follows OS text size.
- Order is logical and focus is visible (2.4.7 / 2.4.11). Moving between views moves focus to the new view's `<h1>`.
- Compare is a real `<table>` with `<th scope>`, horizontally scrollable on narrow screens, with a caption.

**Language and content**
- `lang` is set. Plain-language summaries come first, then details. Abbreviations are expanded: "E250 (sodium nitrite)".
- The "Not medical advice / check the label" text is real text, not an image.

**Agent Console**
- The chat log is `role="log"` with `aria-live="polite"`. The streaming text is announced in chunks, not every token (buffer about 1 sentence).
- Diffs show additions and deletions with `+`/`−` prefixes and text, not only red/green.
- The Approve confirm dialog uses `<dialog>` with focus trapped and Esc to cancel.

**Manual checks per release:** VoiceOver (iOS Safari), TalkBack (Android Chrome), keyboard-only on desktop, and 200 % zoom.

## 3. CI pipeline (GitHub Actions or Netlify build)

```
lint + typecheck → vitest (unit, contract, function) → build (+ secret grep on dist/)
→ Netlify Deploy Preview → Playwright e2e + axe against the preview URL → Lighthouse CI
```

`main` is deploy-ready only when all of these pass. In PR mode (see [05](05-agent-console.md)), branch protection enforces it for agent-made changes too.

## 4. Sources

- WCAG 2.2: https://www.w3.org/TR/WCAG22/
- axe-core: https://github.com/dequelabs/axe-core. Playwright accessibility testing: https://playwright.dev/docs/accessibility-testing
- Lighthouse CI: https://github.com/GoogleChrome/lighthouse-ci
- web.dev, *What does it take to be installable?*: https://web.dev/articles/install-criteria

## 5. Auth and role test plan (ADR 0005; owner `qa-engineer`, with `supabase-auth-engineer`)

Written before the build so each build step has its check. IDs are referenced from the [threat model](security/threat-model.md) and the [build plan](build-plan.md). Nothing here runs against a live Supabase project in CI: the database tests use a local Postgres or a local Supabase stack, function tests use generated keys and a mocked PostgREST, and e2e mocks `/auth/v1/**` and `/api/**` with Playwright routes.

**Database (A-D), run on every change to `supabase/**`.** Today: `knowledge/supabase-auth-engineer/examples/sql/run-rls-tests.sh` (14 checks, passing on PostgreSQL 16.15). At build time: the same file in `tests/db/`, run in CI against `supabase start` (or Postgres + the shim).
| ID | Must hold |
|---|---|
| A-D1 | Sign-up (as `supabase_auth_admin`) creates exactly one profile with role `user`, even with `{"role":"super_admin"}` in metadata |
| A-D2 | `authenticated` reads only its own row; `anon` gets permission denied |
| A-D3 | `authenticated` cannot UPDATE (own or other), INSERT or DELETE profiles |
| A-D4 | With a mistakenly added UPDATE grant + policy, the guard trigger still refuses a role change |
| A-D5 | `service_role` cannot change a role |
| A-D6 | SQL editor (`postgres`) can promote and demote; the migration re-runs without changing roles; deleting the auth user deletes the profile |

**Function guard and contract (A-F), Vitest.** `requireRole` unit cases are the 16 in `knowledge/supabase-auth-engineer/examples/verify-request.ts` (no token, publishable key as token, expired, wrong `iss`, wrong `aud`, other key, HS256, `alg none`, forged claims, anonymous user, non-UUID `sub`, no profile, lookup failure → 503, user vs super_admin).
| ID | Must hold |
|---|---|
| A-F1 | **Every** file in `netlify/functions/*.mts` (listed dynamically, so a new function can't skip it) returns 401 with no `Authorization` header and never touches Claude, GitHub or Blobs before the check |
| A-F2 | Console functions (`agents`, `chat`, `proposals`, `approve`) return 403 for a `user` token and work for `super_admin` |
| A-F3 | `recipe` returns 401 signed out, 200 for `user` and `super_admin` |
| A-F4 | `approve` with a valid `super_admin` token but a wrong step-up password → 401 `invalid_password`; with `/auth/v1/user` returning 401 (session revoked) → 401 |
| A-F5 | Demotion: the same token gets 200, then the mocked profile changes to `user`, then the next request gets 403 (no caching) |
| A-F6 | Error responses keep `Cache-Control: no-store`, `X-Robots-Tag: noindex`, and never echo the token or email; logs contain neither |

**Browser (A-E), Playwright + axe, light and dark, mobile-390 and reflow-320.**
| ID | Scenario |
|---|---|
| A-E1 | Register: valid form → "Check your email"; too-short password → inline error with `aria-invalid`, focus on field |
| A-E2 | Sign in → returns to the `next` page; Settings shows "Signed in as …"; Log out → signed-out state |
| A-E3 | Wrong password and unknown email show the **same** text |
| A-E4 | Forgot password for a known and an unknown email shows the **same** text |
| A-E5 | `/auth/reset?code=…` → new password saved; `code` removed from the URL afterwards; expired link → "This link has expired" |
| A-E6 | Continue with Google → navigation to `<supabase>/auth/v1/authorize?provider=google…` (route intercepted); `/auth/callback?error=access_denied` → friendly error; `next=//evil.example` and `next=https://evil.example` are ignored |
| A-E7 | Recipe signed out → "Sign in to make a recipe" + swap cards (no dead end); after sign-in the recipe loads |
| A-E8 | `user` role: no Agents row; `/console` shows "Not available"; mocked `/api/console/*` 403 handled. `super_admin`: Agents row visible, console loads |
| A-E9 | axe zero serious/critical on every state in flows §9; keyboard-only path through register, sign in, forgot |

**Build and config (A-B).** `npm run check:secrets` fails on a planted `sb_secret_` string and on a planted JWT whose payload has `"role":"service_role"` (test the scanner itself); the built bundle contains the publishable key and project URL only; CSP `connect-src` includes the Supabase origin.

**Manual per release (A-M).**
- Real Google sign-in on iPhone (Safari and the Home Screen app) and on Android Chrome.
- A real email confirmation and a real password reset with the production mailer.
- The redirect allow-list in the Supabase dashboard matches runbook §11 exactly.
- The list of `super_admin` accounts is the expected one.

