# Tool restriction for subagents, and Claude Code permission rules
Source: https://code.claude.com/docs/en/sub-agents  (sections "Control subagent capabilities", "Permission modes", "Disable specific subagents")
Source: https://code.claude.com/docs/en/permissions
Retrieved: 2026-12-10

## Restricting a subagent's tools (frontmatter)
- `tools` = allowlist. Omit it and the subagent inherits every tool available to subagents, including MCP tools. That is the opposite of least privilege, so Manna always sets `tools`.
- `disallowedTools` = denylist, applied first; then `tools` resolves against what remains. A tool in both is removed.
- **`tools: Read, Grep, Glob, Bash` does not make an agent read-only**: "The subagent can still change files through Bash." A truly read-only reviewer is `tools: Read, Grep, Glob` (enforced by Claude Code, not by the prompt).
- A `disallowedTools` entry with a specifier (`Bash(git push *)`) removes the whole Bash tool. To keep Bash but block some commands, use a `permissions.deny` rule in settings instead.
- MCP: `tools: mcp__github__*` gives one server's tools; `disallowedTools: mcp__*` withholds all MCP tools.
- `Agent` in `tools` lets the subagent spawn subagents (nesting up to 3 layers by default). `Agent(a, b)` type lists only work for an agent run as the main thread via `claude --agent`; inside a subagent the list is ignored. Omit `Agent` to stop an agent spawning others.
- Some tools are always removed from subagents (e.g. `AskUserQuestion`, `EnterPlanMode`); background subagents keep a reduced built-in set (Read, Grep, Glob, LSP, Bash, PowerShell, Edit, Write, NotebookEdit, WebFetch, WebSearch, TodoWrite, Skill, ToolSearch, ... plus all MCP tools). Other built-ins are removed silently unless the list resolves to nothing.
- If no `tools` entry resolves (typos, unavailable tools), the subagent usually fails to launch with "Agent would be spawned with zero tools".

## permissionMode on a subagent
- Values: `default` (Manual, prompts), `acceptEdits`, `auto`, `dontAsk`, `bypassPermissions`, `plan`.
- The parent's mode can override it: if the main conversation is in `bypassPermissions`, `acceptEdits` or `auto`, the subagent runs in that mode and the field is ignored; in `plan`, the subagent stays in plan mode. A subagent runs in `bypassPermissions` only when the main conversation does.
- Manna agent files don't set `permissionMode`; the Agent Console enforces propose-only on its own.

## Permission rules (settings `permissions.allow` / `ask` / `deny`)
- Format: `Tool` or `Tool(specifier)`. `Bash` (or `Bash(*)`) matches all Bash commands.
- **Evaluation order: deny, then ask, then allow; first match wins; specificity doesn't matter.** A broad deny (`Bash(aws *)`) beats a narrow allow (`Bash(aws s3 ls)`).
- A bare tool name in `deny` removes the tool from Claude's context entirely; a scoped rule (`Bash(rm *)`) leaves it and blocks matching calls.
- "Permission rules are enforced by Claude Code, not by the model." Prompt/CLAUDE.md text shapes intent but doesn't change rules.
- `Read(./.env)` / `Read(./secrets/**)` deny rules block file tools (and, since recent versions, Edit/Write on the same path). They don't stop a script run through Bash from reading the file; use the sandbox for OS-level limits. `.claudeignore` has no effect.
- `Write(path)`, `Grep(path)`, `Glob(path)` rules with a path are accepted but never match; write `Edit(path)` / `Read(path)` instead.
- `Agent(name)` rules control subagents, e.g. `"deny": ["Agent(Explore)"]`, or `--disallowedTools "Agent(Explore)"`.
- Across settings files, rules merge; a deny at any level can't be overridden by an allow at another level.

## Default approval behaviour (Manual mode)
| Tool type | Prompt? |
|---|---|
| Read-only (Read, Grep) | No, inside working dirs |
| Bash | Yes, except a built-in set of read-only commands; "don't ask again" saves per repository + command |
| File modification | Yes; approval lasts until session end |
| WebFetch | Yes, except preapproved documentation domains; saved per domain |
| WebSearch | Yes |
"Yes, and don't ask again" writes an allow rule to `.claude/settings.local.json` at the repo root.

## Manna application (least-privilege checklist for the meta-agent)
- Read-only reviewers: `Read, Grep, Glob` (no Bash). Currently `security-expert` has `Read, Grep, Glob, Bash, WebFetch`; Bash means it can modify files, which its role ("reviews", "holds veto") does not need for editing, only for running checks. That is a deliberate trade-off to document, not an accident.
- Adding `Bash`, `Write` or web tools needs a `security-expert` review (meta-agent rule).
- The orchestrator has `Agent` but not `Edit`/`Write`, matching "you do not write feature code yourself".
