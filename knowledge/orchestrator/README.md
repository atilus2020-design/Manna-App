# Knowledge: orchestrator

Read all of this before planning. Retrieved/written 2026-12-10.

## docs/ (from official sources)
| File | What it is for | Retrieved |
|---|---|---|
| [docs/01-claude-code-subagents-delegation.md](docs/01-claude-code-subagents-delegation.md) | How Claude Code picks and starts subagents: description routing, fresh context, `Agent` tool and nesting depth (3), concurrency (20), models | 2026-12-10 |
| [docs/02-building-effective-agents.md](docs/02-building-effective-agents.md) | Anthropic's workflow patterns (chaining, routing, parallelization, orchestrator-workers, evaluator-optimizer) mapped to Manna | 2026-12-10 |
| [docs/03-multi-agent-research-system.md](docs/03-multi-agent-research-system.md) | Lessons from Anthropic's multi-agent Research system: how to write delegation prompts, effort scaling, token cost (15x), end-state evaluation | 2026-12-10 |
| [docs/04-claude-code-best-practices-and-workflows.md](docs/04-claude-code-best-practices-and-workflows.md) | Claude Code best practices: specific prompts, give every task a pass/fail check, ask for evidence, subagent cost; PR and bug-fix workflows | 2026-12-10 |
| [docs/05-github-branches-and-pull-requests.md](docs/05-github-branches-and-pull-requests.md) | GitHub branches, protected branches, three-dot diffs, PRs and drafts; how Manna uses them | 2026-12-10 (read via FireCrawl; host blocked by proxy) |

## examples/
| File | What it shows | Written |
|---|---|---|
| [examples/01-delegation-plan-create-recipe-button.md](examples/01-delegation-plan-create-recipe-button.md) | Full plan for deferred item N-d: tasks, one owner each, reviewers from the routing table, the Playwright tests to update, a delegation prompt, done criteria | 2026-12-10 |
| [examples/02-bug-triage-first-run-sheet.md](examples/02-bug-triage-first-run-sheet.md) | Triage and owner routing for the real QA bug "first-run sheet never opens" (fixed in 5170b37) | 2026-12-10 |
| [examples/03-release-go-no-go-checklist.md](examples/03-release-go-no-go-checklist.md) | Release go/no-go checklist with gates, required reviews, manual checks, rollback | 2026-12-10 |
| [examples/README.md](examples/README.md) | How each example's repo facts were verified (commands and real output) | 2026-12-10 |
