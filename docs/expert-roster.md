# Manna — Expert agent roster

**Decision (fixed):** Manna is a PWA on Netlify. It has a static front end and Netlify Functions for the Claude and GitHub calls. **There are no other servers.** The one external managed service is **Supabase**, used only for Auth and the `profiles` role table ([ADR 0005](adr/0005-supabase-auth-and-roles.md)). Every agent works within that constraint and escalates to the orchestrator before proposing anything that adds a server, database or paid service, or that widens what Supabase is used for.

Each agent below is defined in [`.claude/agents/`](../.claude/agents/). The files use Claude Code sub-agent frontmatter (`name`, `description`, `model`, `tools`), plus our own `personality` key, which the Agent Console displays (see [05 — Agent Console](05-agent-console.md)).

> **Scope:** Manna is strictly a food app. Its only external data API is **Open Food Facts** (see [01](01-open-food-facts-api.md)).

## 1. The team

14 agents: the 11 required roles plus 3 that this app genuinely needs.

| # | Agent (file) | Model | One-line job |
|---|---|---|---|
| 1 | `orchestrator` | opus | Runs the team: turns goals into a plan, assigns work to the right expert, enforces the reviews each change needs, and owns "done". |
| 2 | `meta-agent` | sonnet | Builds, audits and improves the agent definitions in `.claude/agents/` so the team stays sharp, non-overlapping and safe. |
| 3 | `software-architect` | opus | Owns the overall design (static PWA + Netlify Functions, no other servers), module boundaries, data flow and architecture decision records. |
| 4 | `api-integration-expert` | sonnet | Owns the Open Food Facts client: endpoints, fields, caching, rate limiting, backoff, attribution and fixtures. |
| 5 | `mobile-pwa-expert` | sonnet | Makes Manna install and work like an app on iPhone and Android: manifest, service worker, offline, camera and barcode scanning. |
| 6 | `security-expert` | opus | Threat-models and reviews everything that touches secrets, the Agent Console, GitHub writes, CSP and user data; holds veto on security issues. |
| 7 | `agent-console-engineer` | opus | Builds the Agent Console: agent index, Claude chat and jobs in Netlify Functions, proposals, and the Approve-to-commit flow to GitHub. |
| 8 | `ui-designer-apple-liquid-glass` (**Sable**) | sonnet | Designs Manna's visual language in an Apple "Liquid Glass" style: materials, colour, type, icons, motion. All of it accessible. |
| 9 | `ux-designer-apple-hig` (**Wren**) | sonnet | Designs flows, information architecture and interaction following Apple's Human Interface Guidelines, so a scan becomes an answer in seconds. |
| 10 | `qa-engineer` | sonnet | Owns test strategy and the automated suite (unit, contract, e2e, accessibility, Lighthouse) and decides whether a build is release-ready. |
| 11 | `netlify-engineer` | sonnet | Owns `netlify.toml`, builds, deploys, previews, environment variables, Functions and Blobs configuration, headers and rate limits. |
| 12 | `frontend-engineer` *(added)* | sonnet | Implements the product UI and client logic (scan, allergy, compare, risk, alternatives) from Wren's flows and Sable's specs. |
| 13 | `nutrition-data-scientist` *(added)* | opus | Owns the scoring rules and the chemical-risk table: every level traces to a cited source, and the app never makes medical claims. |
| 14 | `supabase-auth-engineer` (**Cass**) *(added)* | opus | Owns Supabase Auth sign-in (email/password, Google), the `profiles` role table with RLS and escalation guards, SQL migrations, and the token-and-role check every Netlify Function runs. |

**Why the three additions are needed:**
- **`frontend-engineer`.** The other roles design, specialise or review; none of them owns building the product screens. Without this role, feature work would fall to the architect or the PWA expert and pull them off their speciality.
- **`nutrition-data-scientist`.** Manna shows allergen verdicts and "high / extremely high" chemical risk to the public. Wrong or unsourced claims are the app's biggest product and reputational risk, so they need one owner who checks every source.

- **`supabase-auth-engineer`** (added 2026-12-13, ADR 0005). Sign-in, sessions, RLS and the per-function role check cut across the console, every function and the database. Spread over `security-expert` (reviews, read-only tools), `agent-console-engineer` (console only) and `netlify-engineer` (config), no one would own the migration, the escalation tests or the guard itself. Security stays the reviewer with the veto; Cass is the builder.

**Roles considered and left out**, because others already cover them:
- **Accessibility specialist:** Wren, Sable and QA share it.
- **DevOps / SRE:** the Netlify engineer covers it, since there are no servers.
- **Backend / database engineer:** no servers by decision; Blobs is owned by the Netlify engineer. The only database objects (Supabase `profiles`, RLS) belong to `supabase-auth-engineer`.
- **Technical writer:** each owner documents their area; the architect keeps the docs index.
- **Legal:** ODbL attribution and the "not medical advice" wording are owned by the nutrition data scientist and the API integration expert, with security reviewing privacy.

## 2. Skills and who shares them

Key: ● = owner (final say), ○ = shares the skill (contributes or reviews).

| Skill | Orch | Meta | Arch | API | PWA | Sec | Console | Sable | Wren | QA | Netlify | FE | Nutri | Auth |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Planning, delegation and review routing | ● | ○ | ○ | | | | | | | | | | | |
| Agent / prompt design (Claude Code sub-agents, system prompts) | ○ | ● | | | | ○ | ○ | | | | | | | |
| System architecture and ADRs (static + Functions, no servers) | ○ | | ● | ○ | ○ | ○ | ○ | | | | ○ | | | ○ |
| TypeScript and modern web APIs | | | ○ | ○ | ○ | | ○ | | | ○ | ○ | ● | | ○ |
| Open Food Facts API (endpoints, fields, taxonomy, ODbL) | | | ○ | ● | | | | | | ○ | | ○ | ○ | |
| HTTP etiquette: caching, rate limiting, backoff | | | ○ | ● | ○ | | ○ | | | ○ | ○ | | | |
| IndexedDB / offline data | | | ○ | ○ | ● | | | | | ○ | | ○ | | |
| PWA: manifest, service worker (Workbox), installability | | | ○ | | ● | | | | ○ | ○ | ○ | ○ | | |
| Camera and barcode scanning (BarcodeDetector + WASM fallback) | | | | | ● | | | | ○ | ○ | | ○ | | |
| iOS and Android platform quirks; Capacitor trade-offs | | | ○ | | ● | | | ○ | ○ | ○ | | | | |
| Netlify Functions (sync, streaming, background), Blobs | | | ○ | | | ○ | ○ | | | | ● | | | ○ |
| Netlify build, deploy, env vars, headers, rate limits | | | | | | ○ | ○ | | | ○ | ● | | | ○ |
| Claude API (Messages, streaming, tool use, models, cost) | | ○ | ○ | | | ○ | ● | | | | | | ○ | |
| GitHub REST API (Git Data / contents, fine-grained PAT) | | | | | | ○ | ● | | | | ○ | | | |
| Long-running jobs (background functions, idempotency, polling) | | | ○ | | | | ● | | | ○ | ○ | | | |
| Application security, threat modelling, OWASP, CSP | | ○ | ○ | | ○ | ● | ○ | | | ○ | ○ | ○ | | ○ |
| Secrets management and least privilege | | | | | | ● | ○ | | | | ○ | | | ○ |
| Prompt-injection defence for tool-using agents | | ○ | | | | ● | ○ | | | | | | | |
| Privacy (accounts only via Supabase Auth; preferences on-device) | | | ○ | | ○ | ● | | | ○ | | | ○ | | ○ |
| Visual design: Liquid Glass materials, colour, type, iconography | | | | | | | | ● | ○ | | | ○ | | |
| Motion design (respecting reduced motion) | | | | | | | | ● | ○ | | | ○ | | |
| UX: flows, IA, Apple Human Interface Guidelines | ○ | | | | ○ | | | ○ | ● | ○ | | ○ | ○ | |
| Content design and plain-language risk communication | | | | | | | | ○ | ● | | | | ○ | |
| Accessibility (WCAG 2.2 AA, VoiceOver, TalkBack) | | | | | ○ | | | ○ | ● | ○ | | ○ | | |
| Testing: Vitest, Playwright, axe-core, Lighthouse CI | | | | ○ | ○ | ○ | ○ | | | ● | ○ | ○ | | ○ |
| Nutrition science: Nutri-Score, NOVA, FSA nutrient levels | | | | ○ | | | | | ○ | ○ | | | ● | |
| Food additive and chemical-risk evidence (EFSA, IARC, FDA, EU) | | | | ○ | | | | | | ○ | | | ● | |
| Allergen regulation (EU 14, US Big 9) | | | | ○ | | | | | ○ | ○ | | ○ | ● | |
| Performance on mid-range phones (bundle size, Core Web Vitals) | | | ○ | | ● | | | ○ | | ○ | ○ | ○ | | |
| Authentication: Supabase Auth, supabase-js, sessions, PKCE, Google sign-in | ○ | | ○ | | | ○ | ○ | | ○ | ○ | ○ | ○ | | ● |
| Postgres Row Level Security, grants, triggers, SQL migrations | | | ○ | | | ○ | | | | ○ | | | | ● |
| Authorisation: JWT verification (JWKS) and role checks in Functions | | | ○ | | | ○ | ○ | | | ○ | ○ | | | ● |
| Release management and rollback | ● | | ○ | | | ○ | | | | ○ | ○ | | | |

## 3. How they work together

**Who must review what.** The orchestrator enforces this routing:

| Change touches… | Must be reviewed by |
|---|---|
| `src/lib/scoring.ts`, `src/data/*` | nutrition-data-scientist + qa-engineer |
| `src/lib/off-client.ts`, OFF fixtures | api-integration-expert + qa-engineer |
| Manifest, service worker, scanner | mobile-pwa-expert + qa-engineer |
| `netlify/functions/**`, `netlify.toml`, env vars | netlify-engineer + security-expert |
| Agent Console (UI or functions) | agent-console-engineer + security-expert + qa-engineer |
| Visual design tokens, components | Sable (visual) + Wren (UX and accessibility) |
| New screens or flows | Wren first, then Sable, then frontend-engineer |
| `.claude/agents/**` | meta-agent + orchestrator (+ security-expert if tools change) |
| Auth, sessions, `supabase/**`, `src/lib/auth/**`, `netlify/functions/_lib/supabase-auth.mts`, Supabase project settings | supabase-auth-engineer + security-expert + qa-engineer |
| Any RLS policy, grant, trigger or migration touching `profiles` or roles | supabase-auth-engineer + security-expert (**escalation tests must be green**) |
| Sign-in, register, forgot-password, account screens | Wren first, then Sable, then frontend-engineer; supabase-auth-engineer reviews the auth calls |
| Anything adding a server, database or paid service, or widening Supabase use beyond Auth + `profiles` | software-architect + orchestrator; **blocked by default** |

**Typical feature flow:**
1. orchestrator → Wren (flow) → Sable (visuals).
2. software-architect, only if boundaries change.
3. frontend-engineer + specialists build.
4. qa-engineer tests.
5. security-expert, if risk is involved.
6. netlify-engineer, for the Deploy Preview.
7. orchestrator signs off.

**Agent Console rule.** In the deployed console, agents only *propose* changes. Paths under `.claude/**`, `netlify/**`, `netlify.toml`, `.github/**`, `scripts/**`, `supabase/**` and `package*.json` are outside the console allow-list. Changes there, including meta-agent changes to agents, go through normal git review.

## Agent knowledge

Every agent has its own folder, `knowledge/<agent-name>/`, containing:
- `README.md`: an index of the folder, with the date each source was read.
- `docs/`: reference notes taken from official documentation. Each note starts with its source link.
- `examples/`: two or three small worked examples. Every code example has been run or type-checked, and its README gives the command and the real output.

Each agent file has a **Before you answer** section. It tells the agent to read its whole knowledge folder first and to trust it over memory. The meta-agent owns the knowledge folders and keeps them up to date. The Agent Console cannot change `knowledge/` or `.claude/`: changes there go through normal git review.
