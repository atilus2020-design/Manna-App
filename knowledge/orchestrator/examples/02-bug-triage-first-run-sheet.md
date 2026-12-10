# Example: bug triage and owner routing, "first-run sheet never opens"

A real Manna bug. QA's Playwright suite (commit `fc40163`) reported 6 failing e2e tests on known bugs, including the first-run setup sheet. It was fixed in commit `5170b37` ("First-run setup sheet opens (useStore re-syncs after subscribing)"). This example shows how the orchestrator should have triaged and routed it.

## 1. Intake (what QA reported)
- **Symptom:** on a fresh profile, `/` never shows the "Welcome to Manna" dialog.
- **Failing test:** `tests/e2e/scan-flow.spec.ts` > `first run` > "setup sheet: pick peanuts + tree nuts, save, then Nutella says Contains" (`expect(page.getByRole("dialog", { name: "Welcome to Manna" })).toBeVisible()` times out).
- **Reproduce:** `npx playwright test --trace off tests/e2e/scan-flow.spec.ts -g "first run"`.
- **Consistent or intermittent:** consistent for the open; a related flake (page left inert behind an emptied dialog) was intermittent.

## 2. Severity and release impact
- Users with no profile never get the guided allergy setup. The result screen still shows "Set up your allergies to see a verdict" (the `no_profile` state), so it is not unsafe, but the core first-run flow (docs/design/flows.md) is broken.
- Classified **release blocker**: a must-pass e2e scenario fails, and "main is deploy-ready only when all of these pass" (docs/06 §3).

## 3. Routing decision
Which area owns the faulty code? Narrow it before assigning:
- Is it data/scoring? No: the dialog's open condition depends on on-device state (`src/lib/store.ts`), not scoring.
- Is it the modal component's a11y? Partly: the flake involves `src/components/Modal.tsx` focus/inert handling.
- Is it PWA/service worker? No: Playwright config sets `serviceWorkers: "block"`, and the bug reproduces.

| Task | Owner | Why this owner | Reviewers |
|---|---|---|---|
| Root-cause + fix the store subscription so the sheet opens | `frontend-engineer` | owns product UI and client logic (`src/lib/store.ts`, components) | `qa-engineer` (the failing test must pass, unchanged) |
| Fix the inert-page flake in `Modal` and view-heading focus | `frontend-engineer` (same owner: same files, avoids parallel edits) | same | `ux-designer-apple-hig` (Wren: focus/sheet rules, WCAG) + `qa-engineer` |
| Confirm no test change is needed; re-run full e2e + axe | `qa-engineer` | owns the suite and release-readiness | orchestrator reads the output |

Not routed to `security-expert` (no secrets, functions or Console), nor `mobile-pwa-expert` (SW blocked in the failing test; not a manifest/SW issue).

## 4. Delegation prompt (as sent to frontend-engineer)
> Bug: on a fresh profile the "Welcome to Manna" first-run dialog never opens. Failing test: `tests/e2e/scan-flow.spec.ts` "first run > setup sheet: pick peanuts + tree nuts ...". Reproduce with `npx playwright test --trace off tests/e2e/scan-flow.spec.ts -g "first run"`. Suspect area: `useStore()` in `src/lib/store.ts` (the component may miss a store update that happens between its render and its effect subscribing) and `src/components/Modal.tsx`. Constraint: do not change the test; fix the app. Done when the three `first run` tests pass 5 runs in a row (`--repeat-each 5`), `npm run typecheck` and `npm test` pass. Report root cause in 2 lines, files changed, and the trimmed command output.

## 5. What the fix actually was (commit 5170b37)
- Root cause: `useStore()` subscribed in `useEffect`; a sibling's effect changed the store between render and subscription, so the component never re-rendered. Fix: keep a ref to the state seen at render and bump once after subscribing if it changed.
- Flake: `Modal` open/close and view-heading focus moved to `useLayoutEffect`, so the dialog opens/closes in the same commit that adds/removes its content and focus returns only to a still-connected opener.
- Also: allergen chips became real checkboxes (the test uses `getByRole("checkbox")`).

## 6. Close-out checklist
- [ ] Failing test now passes; whole e2e + axe suite green (output pasted).
- [ ] Root cause recorded in the commit message.
- [ ] If an agent misdiagnosed it or the bug pattern repeats (state-sync bugs), ask `meta-agent` whether `frontend-engineer` needs a rule (e.g. "subscribe-then-resync for external stores").
