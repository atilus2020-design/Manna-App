# Claude Code subagents: how delegation actually works
Source: https://code.claude.com/docs/en/sub-agents
Retrieved: 2026-12-10

Facts the orchestrator needs when it plans and hands work to the other 12 Manna agents.

## How a subagent is chosen
- Claude picks a subagent from the task text, the subagent's `description` field and the current context. The description is the routing signal, so the orchestrator should name the agent explicitly when it matters ("use the qa-engineer subagent to ...").
- Three ways to invoke explicitly: name it in natural language, `@"name (agent)"` mention, or run the whole session as that agent with `claude --agent <name>` (or the `agent` setting).
- Including "use proactively" in a description encourages automatic delegation.
- All descriptions together should stay under 15,000 tokens; above that Claude Code warns at startup (still loads them).

## What a subagent starts with (fresh context)
A non-fork subagent does NOT see the conversation history, files already read, or skills already invoked. It starts with:
- its own system prompt (the agent file body) plus environment details;
- the task message Claude writes when delegating;
- the CLAUDE.md hierarchy (unless `omitClaudeMd: true`);
- a git status snapshot;
- preloaded `skills`, if any.

Consequence for Manna: every delegation prompt must be self-contained: goal, why, exact files, acceptance criteria, reviewers, and how to report back. "Fix the recipe thing" will fail; the subagent cannot see what you discussed.

## Tools and nesting
- `tools` is an allowlist; if omitted the subagent inherits all tools available to subagents. `disallowedTools` removes tools (applied first, then `tools`).
- Listing `Agent` in a subagent's `tools` lets it spawn subagents of its own. Default nesting depth: up to **three layers** below the main conversation; at the limit the `Agent` tool is withheld and the subagent does the work itself. Override with `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH` (`1` turns nesting off).
- `Agent(worker, researcher)` type allowlists only apply when the agent runs as the main thread with `claude --agent`. Inside a subagent definition, the list in parentheses is ignored and plain `Agent` behaviour applies.
- Manna: `orchestrator` has `tools: Agent, Read, Grep, Glob, Bash`. It can delegate, read and run checks, but has no `Edit`/`Write`: it cannot fix code itself, which enforces "you do not write feature code yourself".
- In version 2.1.63 the Task tool was renamed Agent; `Task(...)` still works as an alias.

## Concurrency and background
- By default at least **20** subagents can run at once; beyond that the spawn fails with `Concurrent subagent limit reached` (do not retry). Change with `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS`.
- Custom subagents spawned from the main conversation start in the background by default. Background subagents keep a reduced built-in tool set (Read, Grep, Glob, Bash, Edit, Write, WebFetch, WebSearch, ... are kept).

## Models
- `model` accepts `sonnet`, `opus`, `haiku`, `fable`, a full model ID, or `inherit`. Order of precedence: per-invocation `model` parameter, then the file's `model`, then `CLAUDE_CODE_SUBAGENT_MODEL`, then the parent's model.
- A nested subagent with no `model` (or `inherit`) runs on its parent's model, not the main conversation's.

## Patterns the docs recommend
- **Isolate high-volume work** (test runs, log processing) so only a summary returns.
- **Parallel research**: separate subagents for independent areas, then synthesize. Warning from the docs: many subagents returning detailed results consume a lot of the main context, and each spends its own tokens.
- **Chain**: one subagent's result is passed by Claude to the next ("code-reviewer finds issues, then optimizer fixes them").
- Use the main conversation instead when the task needs back-and-forth, shares a lot of context across phases, is a quick targeted change, or latency matters.

## Gotchas for the orchestrator
- Ask for short summaries back, not full logs.
- Do not let two agents edit the same file in parallel (repo rule); the docs offer `isolation: worktree` for isolated copies, but Manna does not use it in agent files today.
- Restate any rule a subagent must follow in the delegation prompt if it lives only in the conversation; CLAUDE.md still loads, conversation memory does not.
- To block a subagent entirely: `permissions.deny: ["Agent(name)"]` in settings.
