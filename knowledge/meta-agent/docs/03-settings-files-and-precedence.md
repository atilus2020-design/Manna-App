# Claude Code settings files and precedence
Source: https://code.claude.com/docs/en/settings
Source: https://code.claude.com/docs/en/permissions  (section "Settings precedence")
Retrieved: 2026-12-10

## The four files (+ managed)
| Scope | File | Affects | Use for |
|---|---|---|---|
| User | `~/.claude/settings.json` | you, every project on this machine | personal prefs, your own permission rules |
| Shared project | `.claude/settings.json` | everyone in the repo once committed | team permissions, hooks, plugins, env vars the project needs |
| Project local | `.claude/settings.local.json` | you, this project only | personal overrides; Claude Code adds `**/.claude/settings.local.json` to your global git excludes when it creates the file (if you create it by hand, gitignore it yourself) |
| Managed | `managed-settings.json` / MDM / server-managed | everyone the org deploys to | security policy and compliance |

Subagent definitions are **not** settings: they live in `.claude/agents/` (project) and `~/.claude/agents/` (user). Settings control what those agents may do (permission rules, env such as `CLAUDE_CODE_SUBAGENT_MODEL`, `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH`).

## Precedence (highest first)
1. Managed settings (nothing in your files or `--settings` overrides a managed key)
2. Command line `--settings <file-or-json>` (one session)
3. Project local `.claude/settings.local.json`
4. Shared project `.claude/settings.json`
5. User `~/.claude/settings.json`

- Environment variables are not a level in this stack; each variable/key pair has its own rule (e.g. `ANTHROPIC_MODEL` beats `model` in any file). An `env` block inside a settings file is an ordinary key and follows the levels.
- **List keys merge** (e.g. `permissions.allow` from every file is combined). Exceptions: `fallbackModel`, `modelPicker`, `availableModels`, `modelSettings` have their own rules.
- Permission rules: a deny at any level blocks; an allow elsewhere can't override it. A managed deny can't be undone with `--allowedTools`.

## Where approvals land
- "Yes, and don't ask again" on a Bash/WebFetch prompt writes an allow rule to `.claude/settings.local.json` at the git repository root (main checkout for worktrees), applying repo-wide.

## Manna application
- Manna currently has no `.claude/settings.json` (only `.claude/agents/`, checked 2026-12-10). If the team wants a repo-wide rule, e.g. `"deny": ["Read(./.env)", "Read(./.env.*)"]` or `"deny": ["Bash(git push --force *)"]`, it belongs in a committed `.claude/settings.json` and goes through normal git review (`.claude/**` is outside the Agent Console allow-list).
- Never commit `.claude/settings.local.json`; it is personal and may contain approvals.
- Tool restrictions that must hold for one agent belong in that agent's `tools` field; restrictions that must hold for every agent and the main session belong in `permissions.deny`.
