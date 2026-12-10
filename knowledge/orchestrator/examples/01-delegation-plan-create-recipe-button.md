# Example: delegation plan for "Add a 'Create recipe' button to the recipe screen" (deferred item N-d)

This is the plan the orchestrator should produce before delegating anything. All file paths, test names and routing below are checked against the repo as of 2026-12-10 (see `examples/README.md`).

## 1. Goal and acceptance criteria
Today `RecipeView` (`src/features/alternatives/RecipeView.tsx`) calls `fetchRecipe()` in a `useEffect` as soon as `/product/:code/recipe` opens. Every visit costs a Claude call on a cache miss (the function's default ceiling is `DEFAULT_DAILY_LIMIT = 300` calls per UTC day, `netlify/functions/recipe.mts`).

Acceptance criteria:
- Opening `/product/:code/recipe` makes **no** request to `/api/recipe`; it shows an intro (h1, what the user will get, "Made without: ..." allergen note) and a primary **Create recipe** button.
- Clicking the button starts the existing flow unchanged: loading state ("Writing a recipe... this can take up to 20 seconds.", `aria-busy`), then recipe or swap-card fallback (503 / offline / 429).
- Focus goes to the h1 on entry and to the new h1 when the result renders (docs/design/flows.md §5.3 AC); the button is at least 44x44 CSS px (docs/06: 24x24 minimum, 44x44 preferred for primary actions).
- No new server, dependency or paid service. The function and its contract are unchanged.

Architecture check: front-end only, inside the fixed design (static PWA + Netlify Functions). No `software-architect` involvement needed.

## 2. Tasks (one owner each, sequenced)
| # | Task | Owner | Inputs | Output | Reviewers (from docs/expert-roster.md §3) |
|---|---|---|---|---|---|
| 1 | Add the "idle" state to the Recipe flow spec: content order, button label, intro copy, focus rules | `ux-designer-apple-hig` (Wren) | docs/design/flows.md §5.3, docs/design/content.md | updated §5.3 with an Idle row in the States table + AC | Rule "New screens or flows: Wren first, then Sable, then frontend-engineer" |
| 2 | Visual treatment of the intro + primary button (existing `btn btn-primary btn-block`, no new tokens unless needed) | `ui-designer-apple-liquid-glass` (Sable) | task 1 output | note in docs/design/visual-language.md, or "no change" | Sable (visual) + Wren (UX and a11y) if any token/component changes |
| 3 | Implement: new `{ kind: "idle" }` state in `RecipeView`, the button triggers the existing effect (e.g. via the `nonce` already used by "Try again"); new strings in `src/lib/copy.ts` | `frontend-engineer` | tasks 1-2 | code change in `src/features/alternatives/RecipeView.tsx`, `src/lib/copy.ts` | qa-engineer (tests), Wren (a11y of the new state) |
| 4 | Update and extend the Playwright tests (below) | `qa-engineer` | task 3 branch | test changes in `tests/e2e/`, `tests/a11y/` | orchestrator checks evidence |
| 5 | Deploy Preview check | `netlify-engineer` | PR | preview URL + result of e2e/axe/Lighthouse against it | orchestrator |

Not needed (and why): `security-expert` (no change to `netlify/functions/**`, env vars, Console or CSP; the request body is unchanged), `api-integration-expert` (OFF client untouched), `nutrition-data-scientist` (no scoring or allergen logic change; it only reviews if the allergen note wording changes meaning).

Tasks 1 -> 2 -> 3 -> 4 are sequential (each consumes the previous output). Task 4 can start writing new assertions in parallel with task 3 only on a separate branch, because the rule is one owner per file and `tests/**` is QA's.

## 3. Playwright tests that must change
Found with `grep -rn "recipe" tests/e2e tests/a11y`. These currently assume the fetch starts on page load:

1. `tests/e2e/scan-flow.spec.ts` > `recipe` > **"200 renders the recipe as plain text (no HTML injection)"**: add a click on "Create recipe" before the h1/AI-label assertions.
2. `tests/e2e/scan-flow.spec.ts` > `recipe` > **"503 falls back to swap cards"**: click "Create recipe" before expecting "Simple swaps you can try".
3. `tests/a11y/axe.spec.ts` states **"recipe (200)"** and **"recipe (503 swap cards)"** (one spec, each runs in light and dark = 4 test runs): add the click; add a third state "recipe (idle)" so the new screen is scanned by axe.

Also review (passes unchanged but no longer covers the result screen): `tests/e2e/reflow.spec.ts` entry `/product/${CODES.nutella}/recipe` only waits for the h1, so it would now measure the idle screen. Add a post-click case so the 320 px check still covers the recipe content.

New assertions QA should add:
- On load: `net.recipeCalls === 0` (the `mockNetwork` fixture in `tests/e2e/fixtures.ts` already counts `/api/recipe` calls); after click: `=== 1`.
- The h1 is focused on entry and after the result renders.

## 4. Delegation prompt (task 3, as sent)
> You are frontend-engineer. Goal: the recipe screen must not call `/api/recipe` until the user asks. Why: each cache miss is a paid Claude call capped at 300/day. Files: `src/features/alternatives/RecipeView.tsx`, `src/lib/copy.ts` only. Spec: docs/design/flows.md §5.3 (Idle row added by Wren in task 1). Reuse the existing loading/recipe/fallback rendering; add an `idle` state shown first with a primary "Create recipe" button that starts the existing fetch. Do not change `recipe-api.ts` or the function. Done when: `npm run typecheck` and `npm test` pass, and you report the exact commands and trimmed output. Do not edit tests; qa-engineer owns them. Report: files changed, a 3-line summary, anything you could not do.

## 5. Definition of done (orchestrator signs off only with evidence)
- [ ] `npm run typecheck` exit 0, `npm test` green (output pasted).
- [ ] `npx playwright test --trace off` green, including the updated 3 tests above and the new idle/axe states (output pasted).
- [ ] axe: zero serious/critical violations in light and dark.
- [ ] Deploy Preview checked by netlify-engineer: idle screen, click, recipe renders; Lighthouse PWA/accessibility pass.
- [ ] docs/design/flows.md §5.3 updated in the same PR (docs are the source of truth).
- [ ] Report to the human: what changed, what was verified and how, what is still open.
