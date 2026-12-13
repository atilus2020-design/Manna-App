# Manna build plan

Owner: `orchestrator` (Marlow). Each step has one owner, its reviewers (from [expert-roster](expert-roster.md) §3) and a pass/fail check. A step starts only when the steps it depends on are done **with evidence** (command + output, or a named person's check). The features already built are described in docs 01–06; this file covers work that is designed but not built.

## Phase A: Supabase Auth and roles ([ADR 0005](adr/0005-supabase-auth-and-roles.md))

Status (2026-12-13): **design done, nothing built.** Done so far: ADR 0005, the [threat model](security/threat-model.md) with its design review, the migration draft `supabase/migrations-draft/20261213120000_profiles_and_roles.sql` (14 escalation tests passing on PostgreSQL 16.15), flows [§9](design/flows.md) and copy [§11](design/content.md), the test plan [06 §5](06-testing-and-accessibility.md), runbook [§2 and §11](ops/runbook.md), and the new agent `supabase-auth-engineer` with its knowledge folder.

**Before A1: answers needed from the owner** (see "Open questions" below): Q1 (does the recipe need sign-in?), Q2 (domain and redirect URLs), Q3 (who becomes the first `super_admin`), Q4 (MFA for admins), Q5 (Supabase plan and region), Q6 (privacy notice and account deletion).

| Step | Task | Owner | Depends on | Reviewers | Done when |
|---|---|---|---|---|---|
| A0 | Re-check every **[re-check]** fact in `knowledge/supabase-auth-engineer/` against the live supabase.com / Google pages, and fix the notes. Do an independent read of ADR 0005 and the threat model | `meta-agent` (notes) + `security-expert` (read) | none | orchestrator | No [re-check] tags left, or each one says what the page says; security-expert confirms the design or raises findings |
| A1 | Create `manna-dev` and `manna-prod` Supabase projects and the Google OAuth clients; apply the settings in runbook §11 (asymmetric JWT key, Confirm email, exact redirect URLs, custom SMTP) | **human owner** with `netlify-engineer` | Q2, Q5 | `security-expert` (settings screenshot/checklist) | Runbook §11 checklist ticked for both projects; no secret key created |
| A2 | Move the migration to `supabase/migrations/`, apply it to `manna-dev`, and port the RLS tests to `tests/db/` running in CI | `supabase-auth-engineer` | A1 | `security-expert` + `qa-engineer` | A-D1…A-D6 green in CI and once against `manna-dev` (output pasted) |
| A3 | `src/lib/auth/` client module (PKCE, publishable-key guard, `useAuth`, role read via RLS) | `supabase-auth-engineer` | A2 | `qa-engineer` | `npm run typecheck`, `npm test`; smoke test against `manna-dev`: register, confirm, sign in, reset, sign out |
| A4 | `netlify/functions/_lib/supabase-auth.mts` (`requireRole`) + the A-F tests | `supabase-auth-engineer` | A2 | `security-expert` + `netlify-engineer` + `qa-engineer` | A-F1…A-F6 and the 16 guard cases green |
| A5 | Console gating: every console function calls `requireRole(["super_admin"])` first; Approve adds `/auth/v1/user` and keeps the step-up password; retire `console-login`, the cookie session and CSRF token; hide the Agents entry for non-admins | `agent-console-engineer` | A4 | `security-expert` + `qa-engineer` | A-F2, A-F4, A-E8 green; docs/05 §6 rewritten to match the new design |
| A6 | Auth screens (flows §9) and recipe gating | Wren → Sable → `frontend-engineer` (`src/features/auth/**`); `recipe.mts` guard by `supabase-auth-engineer` | A3, A4 | Wren (a11y) + `qa-engineer` | A-E1…A-E9 green, axe clean in light and dark, reflow at 320 px |
| A7 | Env vars (runbook §2), CSP `connect-src` + Supabase origin, `check:secrets` adds `sb_secret_` and the `service_role` JWT check | `netlify-engineer` | A1 | `security-expert` | A-B checks green; `npm run build && npm run check:secrets` exit 0 |
| A8 | Deploy Preview against `manna-dev`; manual A-M checks on an iPhone and an Android phone | `netlify-engineer` + `qa-engineer` (`mobile-pwa-expert` for the iOS Home Screen OAuth check) | A5, A6, A7 | orchestrator | Preview URL, test output and device notes recorded |
| A9 | **Independent implementation review** by `security-expert`, QA go/no-go, then production: switch env vars to `manna-prod`, deploy, promote the first `super_admin` (runbook §11) | `security-expert`, `qa-engineer`, `orchestrator`, human owner | A8 | release checklist (`knowledge/orchestrator/examples/03-release-go-no-go-checklist.md`) | No open Blockers; owner signs in to `/console` as `super_admin`; a `user` account gets "Not available" |

**Can run in parallel:** A0 alongside A1. A3, A4 and A7 after A2, with different owners and different files. A6's design work (Wren, Sable) can start now; its build waits for A3 and A4.
**Never in parallel:** A4 and A5 both touch `netlify/functions/**`, so A5 starts after A4 merges (one owner per file).

## Phase B: auth hardening (after A9)
- B1: MFA (TOTP) required for `super_admin`; the guard checks `aal = "aal2"` on console functions (if Q4 = yes). Owner `supabase-auth-engineer`.
- B2: CAPTCHA on sign-up and reset if abuse shows up in the Auth logs.
- B3: In-app "Delete my account" (needs a server-side path that doesn't use a secret key; design first with `software-architect` + `security-expert`, Q6).

## Phase C: PR mode for approvals ([ADR 0003](adr/0003-console-same-origin-direct-to-main.md) triggers)
- Required **before a second `super_admin` is added** or agents are used routinely for `src/**`. With ADR 0005 the session is readable by same-origin scripts (threat model R1), so treat this as the next item after Phase A. Owner `agent-console-engineer`; reviewers `security-expert`, `netlify-engineer`.

## Open questions for the owner
- **Q1:** "Every Netlify Function verifies the token and role" makes the healthier-recipe feature need an account (any role). Is that intended, or should the recipe stay anonymous with only its existing rate limits?
- **Q2:** Production domain (custom domain or `<site>.netlify.app`), so the Site URL and the exact redirect URLs (`/auth/callback`, `/auth/reset`) can be set.
- **Q3:** Which account becomes the first `super_admin`? It is set by you in the Supabase SQL editor (runbook §11), never from the app.
- **Q4:** Require MFA for `super_admin` (recommended, Phase B1)?
- **Q5:** Supabase plan and region (free-plan projects have limits and may pause when idle; re-check the current terms). Leaked-password protection and session time-boxing may need a paid plan.
- **Q6:** Privacy notice text (emails are now stored by Supabase), and how account deletion should work.
