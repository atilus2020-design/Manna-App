# Manna — research and design docs

**Manna** is an installable, mobile-first web app (PWA) deployed on Netlify. You scan a food barcode and see its ingredients, nutrition, allergens, and **additive / chemical risk** graded *low → moderate → high → extremely high*. It then suggests **healthier alternatives** or, if none exist, a **healthier homemade version**. Scanning needs no account. Signing in (email and password, or Google, via Supabase Auth, [ADR 0005](adr/0005-supabase-auth-and-roles.md)) is needed for features that call a server function. Product data comes from the free [Open Food Facts](https://world.openfoodfacts.org) API, called straight from the browser and politely cached.

The app also contains an **Agent Console**: a page only for the `super_admin` role, to chat with the project's Claude agents (`.claude/agents/`) and approve the code changes they propose. Approved changes are committed to GitHub, and Netlify redeploys.

These documents are the shared context for the team of expert agents that will build the app.

## Index

| # | Document | Covers |
|---|---|---|
| 01 | [Open Food Facts API](01-open-food-facts-api.md) | Endpoints (v3 product, v2 search, additives taxonomy), verified response shape, **rate limits (15/min product, 10/min search)**, caching and politeness design, licence, open CORS check |
| 02 | [Use case and scoring](02-use-case-and-scoring.md) | Personas, **allergy checker** rules, **nutrition compare**, **chemical-risk levels** from EFSA data in the OFF taxonomy, the Manna score, alternatives and healthier-recipe fallback, sources. |
| 03 | [PWA installability](03-pwa-installability.md) | Android/Chrome install criteria, iPhone (Add to Home Screen, iOS 26 behaviour), **no `BarcodeDetector` on iOS, so use a WASM fallback**, manifest, service-worker caching, **when to use Capacitor** |
| 04 | [Architecture](04-architecture.md) | Static Vite site + Netlify Functions, repo layout, `netlify.toml`, **Netlify limits (60 s sync / streaming, 15 min background, Blobs consistency)**, env vars, request flows, deploys |
| 05 | [Agent Console](05-agent-console.md) | Agent file format and model mapping, chat via a streaming function, tools, **propose → Approve → atomic GitHub commit → redeploy**, long jobs (background functions + Blobs + self-chaining), **security checklist** (password gate, fine-grained PAT on one repo, path allow-list, no secrets in the browser, rate limits, prompt injection) |
| 06 | [Testing and accessibility](06-testing-and-accessibility.md) | Test pyramid (Vitest, Playwright, axe, Lighthouse CI), must-pass scenarios, WCAG 2.2 AA requirements, CI pipeline, **auth and role test plan (§5)** |
| — | [Build plan](build-plan.md) | Ordered phases, owners and gates for features not built yet; starts with **Supabase Auth and roles** |
| — | [Security threat model](security/threat-model.md) | Assets, trust boundaries and threats T1–T14 for auth, roles, tokens, redirects and keys, with mitigations, tests and the security review |

## Key decisions (summary)

1. **Browser calls OFF directly.** OFF rate limits are per IP, so client-side calls keep each user within their own quota. The client uses an IndexedDB cache, a service-worker cache, a token bucket (10/min product, 6/min search), and backoff on 429/503.
2. **Risk levels come from cited data, not opinion.** They are derived from EFSA overexposure fields in the OFF additives taxonomy, plus a small curated list of EU- or FDA-banned substances where every entry carries a citation. Unknown is shown as unknown, never as safe.
3. **Stay a PWA for v1.** A WASM barcode decoder covers iOS. Capacitor only if App Store presence, native scanning quality, or iOS-wide push becomes a requirement.
4. **Secrets only in Netlify Functions.** Claude and GitHub are called only server-side. Agents can only *propose* changes, and a human Approve is the only path to a commit.
5. **Chat uses streaming functions (60 s per request)** with a `continue` marker for multi-step turns. Background functions (15 min) with state in Netlify Blobs and UI polling are the **designed but deferred** path for long agent jobs; they are not built yet (see [05](05-agent-console.md) §5 and §7).
6. **Sign-in with Supabase Auth; roles enforced by the database and checked in every function** (designed, not built). Email/password and Google (PKCE). `profiles.role` can't be changed by users (grants + RLS + guard trigger). Every Netlify Function verifies the access token (JWKS, pinned issuer and audience) and reads the role fresh; only `super_admin` reaches the console. Only the publishable key is used, never a secret key. See [ADR 0005](adr/0005-supabase-auth-and-roles.md).

## Architecture decision records

Decisions are recorded in [`adr/`](adr/) (Nygard format plus an Alternatives section; numbers are never reused; a reversed decision is marked superseded). Owner: `software-architect`.

| ADR | Title | Status |
|---|---|---|
| [0001](adr/0001-off-in-browser-secrets-in-functions.md) | Call Open Food Facts from the browser; Claude and GitHub only from Netlify Functions | Accepted (OFF CORS check still unverified) |
| [0002](adr/0002-recipe-function-server-side-off-fetch.md) | Recipe function fetches the product from OFF server-side; client sends only `{code, allergens}` | Accepted |
| [0003](adr/0003-console-same-origin-direct-to-main.md) | Agent Console on the same origin, approved commits go straight to `main` (residual risk B1) | Accepted, with PR-mode triggers |
| [0004](adr/0004-two-layer-off-cache.md) | Two-layer OFF cache: service worker plus IndexedDB | Accepted |
| [0005](adr/0005-supabase-auth-and-roles.md) | Supabase Auth sign-in, `profiles.role` guarded by RLS + trigger, token-and-role check in every function | Accepted, not built (build plan phase A) |

## The agent team

- [expert-roster.md](expert-roster.md): the 14 roles, the skills matrix, and who reviews what.
- [agent-brains.md](agent-brains.md): each agent's first name, model, why that model, personality and knowledge folder.
- Each agent's reference notes and worked examples are in `knowledge/<agent-name>/`.

## Verification status and caveats

- **Verified live (Dec 10 2026):**
  - an OFF v3 product response for barcode `3017624010701`;
  - OFF additives taxonomy fields (`efsa_evaluation_overexposure_risk` etc.);
  - the OFF docs intro page (rate limits, User-Agent, staging);
  - Netlify docs (Functions API, Background Functions, Blobs, configuration defaults);
  - web.dev install criteria;
  - MDN and caniuse for `BarcodeDetector`;
  - GitHub fine-grained PAT permission tables.
- **Still to verify when building:**
  - OFF CORS headers from a real browser (the research environment's network proxy blocked direct requests to OFF; pages were read through a fetch service);
  - the regulatory facts in doc 02 (E171 EU ban, Red No. 3 FDA revocation, IARC aspartame 2023) against the primary documents;
  - Netlify plan-dependent features (site password protection, secret env-var scoping);
  - Supabase Auth facts marked **[re-check]** in `knowledge/supabase-auth-engineer/` (supabase.com was unreachable from the session that wrote ADR 0005; the API surface was checked in the supabase-js 2.120.0 source and the RLS design on PostgreSQL 16).
- The data is crowd-sourced and the app is **not medical advice**. Every screen with a verdict must say so and link to Open Food Facts (ODbL attribution).
