# Claude Code subagent files: format, frontmatter, models, loading rules
Source: https://code.claude.com/docs/en/sub-agents
Retrieved: 2026-12-10

## File and location
- A subagent is a Markdown file: YAML frontmatter between `---` lines, then the body. **The body becomes the subagent's system prompt.** Subagents get this prompt plus environment details, not the Claude Code system prompt.
- Scopes and priority when names collide (1 = wins): managed settings (1), `--agents` CLI JSON (2), project `.claude/agents/` (3), user `~/.claude/agents/` (4), plugin `agents/` (5).
- Project and user directories are scanned recursively; subfolders don't change identity: **identity comes only from `name`**. Two files in the same directory with the same `name`: only one loads (`/doctor` reports it).
- Claude Code watches `.claude/agents/` and picks up edits within a few seconds, no restart (except for `--add-dir` directories or `--disable-slash-commands` sessions).
- Check `.claude/agents/` into version control so the team shares the agents (Manna does).

## Frontmatter reference (exact names; camelCase)
Only `name` and `description` are required by Claude Code. **An unrecognised field is ignored without an error**; `claude --debug` logs "does not recognize or apply" for misspelled top-level fields (v2.1.296+).

| Field | Notes |
|---|---|
| `name` | required; unique; max 256 chars; no `:`; must not start with `-`. Filename does not have to match (Manna's standard requires it to). Hooks get it as `agent_type`. |
| `description` | required; "When Claude should delegate to this subagent". |
| `tools` | comma-separated string or YAML list; omitted = inherit all tools available to subagents. If no entry resolves, the subagent usually fails to launch. |
| `disallowedTools` | removed from the inherited/specified list; a specifier entry like `Bash(git push *)` removes the whole tool. |
| `model` | `sonnet`, `opus`, `haiku`, `fable`, a full model ID (e.g. `claude-opus-5-5`), or `inherit`. |
| `permissionMode` | `default`, `acceptEdits`, `auto`, `dontAsk`, `bypassPermissions`, `plan` (`manual` = `default`). Ignored for plugin subagents. |
| `maxTurns`, `autoCompactWindow` (>= 100000), `skills`, `mcpServers`, `hooks`, `memory` (`user`/`project`/`local`), `background`, `omitClaudeMd`, `effort` (`low`...`max`), `isolation` (`worktree`), `color`, `initialPrompt`, `experimental.cacheTtl` | optional; see the page for details. |

**Manna consequence:** our `personality` key is not a Claude Code field. Claude Code silently ignores it; only the Agent Console reads it, via its index builder `scripts/build-agents-index.mjs` (owner: agent-console-engineer; being added, uncommitted, on 2026-12-10). That builder also parses flat `key: value` frontmatter without a YAML library and falls back to the body's first sentence when `personality` is missing. So a typo in `personality` (or in any key) will not be caught by Claude Code. The meta-agent's validator example catches it.

## Files Claude Code skips (silently or with a debug-log entry)
- no `name` -> treated as documentation;
- opening `---` not on line 1 -> no frontmatter, treated as documentation;
- `name` starts with `-`, contains `:` or is > 256 chars -> skipped, debug-log error;
- `name` but no `description` -> skipped;
- **YAML that doesn't parse -> no fields read, file skipped**. Common cause: an unquoted value containing `: ` (e.g. `description: Sable: visual designer`). Manna files use ` - ` instead of `: ` inside values for this reason.
- `claude plugin validate .claude/agents` finds files whose frontmatter doesn't parse (not files missing `name`).

## Models
- Default: the conversation's model. Precedence: per-invocation `model` parameter (aliases only) > file `model` > `CLAUDE_CODE_SUBAGENT_MODEL` > parent's model.
- A family alias like `opus` runs on the parent conversation's version when the parent is the same family; to pin a version, set a full model ID.
- `CLAUDE_CODE_SUBAGENT_MODEL` + `CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1` forces one model for all subagents and ignores the `model` field.
- An `availableModels` allowlist can substitute a blocked model.
- There is no per-subagent thinking setting; subagents inherit extended-thinking config. `effort` can be set per subagent.
- **Manna:** our standard allows `opus | sonnet | haiku | inherit`. The Agent Console maps these to API IDs in `netlify/functions/_lib/models.mts` (owner: agent-console-engineer), separate from Claude Code's own alias resolution.

## Descriptions
- Claude delegates based on the request text, each subagent's `description`, and context. "use proactively" in the description encourages automatic delegation.
- Keep descriptions short: combined custom descriptions over **15,000 tokens** trigger a startup warning. Move detail into the body, which only loads when the subagent runs.

## Context a subagent starts with
Own system prompt, the delegation message, CLAUDE.md files (unless `omitClaudeMd: true`), a git status snapshot, preloaded `skills`. Not the conversation history. So the body must contain everything the agent needs every time (Manna: the shared project-context block and "Before you answer" pointer to `knowledge/<agent>/`).

## Example from the docs (minimal valid file)
```markdown
---
name: code-reviewer
description: Reviews code for quality and best practices
tools: Read, Glob, Grep
model: sonnet
---
You are a code reviewer. When invoked, analyze the code and provide
specific, actionable feedback on quality, security, and best practices.
```
