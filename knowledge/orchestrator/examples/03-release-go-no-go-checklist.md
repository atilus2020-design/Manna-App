# Example: release go/no-go checklist

Owner of the call: `orchestrator`, together with `qa-engineer` (release-readiness) and `netlify-engineer` (deploy and rollback), per `.claude/agents/orchestrator.md`. Every line needs **evidence** (the command and its output, a link, or a named person's check), not "done". Sources: package.json scripts, docs/06-testing-and-accessibility.md, docs/ops/runbook.md, docs/expert-roster.md §3.

Release: `<short sha>` on branch `<branch>` -> `main`   Date: `<date>`

## A. Automated gates (all must be green)
| # | Gate | Command / place | Evidence | Owner |
|---|---|---|---|---|
| A1 | Typecheck | `npm run typecheck` | exit 0 | qa |
| A2 | Unit, contract, function tests | `npm test` (Vitest) | "Tests N passed" | qa |
| A3 | Build + secret grep on dist | `npm run build && npm run check:secrets` | exit 0 (no `sk-ant-` / `github_pat_` in `dist`) | netlify |
| A4 | E2E + axe | `npx playwright test --trace off` (projects mobile-390, reflow-320, camera) | all passed; axe: zero serious/critical, light and dark | qa |
| A5 | Deploy Preview built | Netlify Deploy Preview for the PR | preview URL | netlify |
| A6 | Lighthouse CI on the preview | Lighthouse CI | installable, PWA checks pass, performance >= 90 mobile, accessibility = 100 | qa |

## B. Required reviews (from the routing table, for what this release touches)
- [ ] `src/lib/scoring.ts`, `src/data/*` changed? -> nutrition-data-scientist + qa-engineer approved.
- [ ] `src/lib/off-client.ts` or OFF fixtures? -> api-integration-expert + qa-engineer.
- [ ] Manifest, service worker, scanner? -> mobile-pwa-expert + qa-engineer.
- [ ] `netlify/functions/**`, `netlify.toml`, env vars? -> netlify-engineer + security-expert.
- [ ] Agent Console? -> agent-console-engineer + security-expert + qa-engineer.
- [ ] Design tokens/components? -> Sable + Wren. New screens/flows -> Wren, Sable, frontend-engineer.
- [ ] `.claude/agents/**`? -> meta-agent + orchestrator (+ security-expert if tools changed).
- [ ] Anything adding a server, database or paid service? -> **No-go** unless software-architect + orchestrator approved an ADR.
- [ ] Open security vetoes: none. (Security vetoes win.)

## C. Manual checks (docs/06: "Manual checks per release")
- [ ] VoiceOver on iOS Safari, TalkBack on Android Chrome, keyboard-only desktop, 200% zoom.
- [ ] One real iPhone (Safari and the Home Screen app) and one mid-range Android (Chrome): scan a real barcode.
- [ ] Every verdict screen shows "not medical advice" + Open Food Facts attribution link.

## D. Operational readiness
- [ ] Env vars for production set in Netlify (secrets only in Functions, never in the client).
- [ ] Rollback path known: Netlify -> Deploys -> last good deploy -> **Publish deploy** (seconds; functions roll back too). Note: this locks auto publishing until "Start auto publishing" is clicked (runbook §3).
- [ ] Code rollback path: `git revert <bad-sha>` on a branch, PR, check the Deploy Preview, merge.
- [ ] Known open issues listed in the release note with owners.

## E. Decision
- **GO** only if every A gate is green, every applicable B review is approved, C has no blocker, D is ready.
- **NO-GO** if any must-pass test fails, axe has a serious/critical violation, a security veto is open, or a change adds a server/database/paid service without an approved ADR.
- Record: decision, who (orchestrator, qa-engineer, netlify-engineer), evidence links, open items. Then merge to `main` (Netlify publishes production) and watch the first production deploy.

## Worked fill-in (state at commit 5170b37, for illustration)
- A4 was **red** at `fc40163` (6 e2e failures: first-run sheet, duplicate label copy, Compare tab label-in-name) -> NO-GO.
- After `5170b37` fixed them, A4 must be re-run and pasted before GO; B: changes touched `netlify/`? No. `src/data/chemical-risk.json` changed -> nutrition-data-scientist + qa-engineer review required.
