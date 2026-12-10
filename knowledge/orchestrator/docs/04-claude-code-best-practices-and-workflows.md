# Claude Code best practices and common workflows
Source: https://code.claude.com/docs/en/best-practices
Source: https://code.claude.com/docs/en/common-workflows
Retrieved: 2026-12-10

## Why sessions go wrong (best-practices page)
The page groups failures into four causes; each maps to an orchestrator duty:
1. Claude built something different / rediscovers the same fact: missing information. -> Put the facts in the delegation prompt.
2. Claude said done and it wasn't: it had no check to run. -> Give every task a pass/fail check.
3. Claude did something that must never happen, or skipped a must-do step: a prompt alone cannot guarantee it. -> Enforce with hooks, permission rules or tool restrictions.
4. Right result, too costly: change a default (model, effort, permission mode).

## Specific prompts
- Name the file, describe the symptom, say what "fixed" looks like. Example from the page: instead of "fix the login bug", say what fails, where to look, "write a failing test that reproduces it, then fix it".
- "be ambitious" tells Claude about scope (edge cases, empty/error states) when you want more than the minimal version. "think step by step" is ordinary text; effort level is the real control.

## Give Claude a check to run
- "Give Claude something it can run that comes back pass or fail." Tests, build exit code, linter, diff against a fixture, a screenshot next to the mockup.
- Strictness ladder: in the prompt ("keep going until they pass") -> `/goal` condition -> a `Stop` hook (exit code 2 sends Claude back) -> review by someone who didn't write the code (`/code-review` in a fresh subagent).
- **Ask for evidence**: the command run and its output. "All tests pass" alone tells you little.
- Reviewer prompts: review against the spec, report correctness gaps, "skip style" (a reviewer asked to find problems always finds something).

## What subagents cost
- Pay off for: parallel independent work, keeping long output out of the main context, a reviewer that hasn't seen the code being written, a task needing fewer tools.
- Cost: tokens (same usage pool) and sometimes time (fresh context to rebuild). Same model on the same task = parallelism or fresh eyes, not a smarter answer.
- Cheaper: `model: haiku` for simple jobs; short summaries back; read-only reviewers via `tools: Read, Grep, Glob` (enforced by Claude Code, not by prompt).

## Parallel work
- Give each parallel piece its own checkout (`claude -w <name>` / `--worktree`) so edits can't collide. A worktree is a fresh checkout: gitignored files like `.env` are absent and dependencies are not installed.

## Common workflows page
- Fix bugs: share the error and the command that reproduces it, say whether it is intermittent or consistent.
- Create PRs: summarise changes, "create a pr", then refine the description; review the generated PR and ask Claude to highlight risks.
- Plan mode (`claude --permission-mode plan`, or Shift+Tab) for changes you want to review first.
- Delegate research to a subagent so only findings return.

## Manna application
- Each task the orchestrator delegates must carry its check: `npm run typecheck`, `npm test` (Vitest), `npx playwright test --trace off` (e2e + axe), `npm run check:secrets` after a build. These are the commands in `package.json`.
- The orchestrator's own `tools` already make every specialist-reviewer independent of the implementer, which is the "someone who didn't write the code" rung.
