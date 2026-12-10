# Orchestrator examples: how they were verified

These are process examples (plans, triage, checklist), not code. Every repo fact in them was checked on 2026-12-10 against branch `claude/hopeful-maxwell-i3a0lm` (HEAD `7620bd6`).

## 01-delegation-plan-create-recipe-button.md
- Test names confirmed with `npx playwright test --list` (no browser run needed). Trimmed real output:
  ```
  [mobile-390] › a11y/axe.spec.ts:39:7 › axe light › recipe (200)
  [mobile-390] › a11y/axe.spec.ts:39:7 › axe light › recipe (503 swap cards)
  [mobile-390] › a11y/axe.spec.ts:39:7 › axe dark › recipe (200)
  [mobile-390] › a11y/axe.spec.ts:39:7 › axe dark › recipe (503 swap cards)
  [mobile-390] › e2e/scan-flow.spec.ts:206:3 › recipe › 200 renders the recipe as plain text (no HTML injection)
  [mobile-390] › e2e/scan-flow.spec.ts:217:3 › recipe › 503 falls back to swap cards
  [reflow-320] › e2e/reflow.spec.ts:10:3 › no horizontal page scroll at 320px: /product/3017624010701/recipe
  Total: 78 tests in 4 files
  ```
- Current recipe tests pass before the change (baseline), command and output:
  `npx playwright test --trace off tests/e2e/scan-flow.spec.ts -g "first run|recipe" --project mobile-390`
  ```
  ✓ recipe › 200 renders the recipe as plain text (no HTML injection) (150ms)
  ✓ recipe › 503 falls back to swap cards (138ms)
  5 passed (5.9s)
  ```
- Fetch-on-load confirmed by reading `src/features/alternatives/RecipeView.tsx` (the `useEffect` calls `fetchRecipe` on mount). `DEFAULT_DAILY_LIMIT = 300` confirmed in `netlify/functions/recipe.mts` line 28. `net.recipeCalls` confirmed in `tests/e2e/fixtures.ts` line 38.
- Note: the item ID "N-d" was given by the requester; it is not written anywhere in the repo's docs yet. The brief said "the 3 Playwright tests"; by the list above the affected tests are 2 in `scan-flow.spec.ts` plus the `axe.spec.ts` recipe states (2 states x 2 colour schemes), with `reflow.spec.ts` needing a new post-click case. The example spells this out.

## 02-bug-triage-first-run-sheet.md
- Bug and fix confirmed in git: `git show fc40163` message ("6 e2e tests currently fail on known bugs (first-run setup sheet, ...)") and `git show 5170b37 -- src/lib/store.ts src/components/Modal.tsx` (subscribe-then-resync in `useStore`, `useLayoutEffect` in `Modal`).
- The three `first run` tests pass on HEAD (same command as above):
  ```
  ✓ first run › skip path: no profile gives 'Set up your allergies' instead of a verdict (695ms)
  ✓ first run › setup sheet: pick peanuts + tree nuts, save, then Nutella says Contains (773ms)
  ✓ first run › setup sheet does not reappear after skip + reload (543ms)
  ```
- The triage, routing and delegation prompt are a reconstruction of how the orchestrator should handle it, not a record of what was said at the time.

## 03-release-go-no-go-checklist.md
- Commands checked against `package.json` scripts (`typecheck`, `test`, `build`, `check:secrets`, `test:e2e`). Lighthouse thresholds, manual checks and CI order from `docs/06-testing-and-accessibility.md`; rollback steps from `docs/ops/runbook.md` §3; review rows from `docs/expert-roster.md` §3.
- The checklist itself was not executed end to end (no Deploy Preview or Lighthouse run from this environment).
