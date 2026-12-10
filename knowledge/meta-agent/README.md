# Knowledge: meta-agent

Read all of this before creating, auditing or changing an agent. Retrieved/written 2026-12-10.

## docs/ (from official sources)
| File | What it is for | Retrieved |
|---|---|---|
| [docs/01-subagent-file-format.md](docs/01-subagent-file-format.md) | Claude Code agent file format: frontmatter fields, which files are skipped (bad YAML, no name), scopes, model aliases and precedence, why `personality` is ignored by Claude Code | 2026-12-10 |
| [docs/02-tool-restriction-and-permissions.md](docs/02-tool-restriction-and-permissions.md) | `tools` / `disallowedTools`, `permissionMode`, permission rule syntax and deny > ask > allow order, `Agent(name)` rules; least-privilege checklist for Manna | 2026-12-10 |
| [docs/03-settings-files-and-precedence.md](docs/03-settings-files-and-precedence.md) | Settings files (user, project, local, managed), precedence, list merging, where approvals are saved | 2026-12-10 |
| [docs/04-prompt-engineering-for-agent-prompts.md](docs/04-prompt-engineering-for-agent-prompts.md) | Claude prompting best practices for agent bodies: be clear and direct, say why, examples (3-5), XML tags, roles, subagent over-use, over-engineering, safety | 2026-12-10 |

## examples/
| File | What it shows | Written |
|---|---|---|
| [examples/localization-specialist.md](examples/localization-specialist.md) | A complete, well-formed agent file for a hypothetical role | 2026-12-10 |
| [examples/validate-agent-frontmatter.mjs](examples/validate-agent-frontmatter.mjs) | Node validator for agent files (Claude Code load rules + Manna standard); run with `node validate-agent-frontmatter.mjs .claude/agents/*.md` | 2026-12-10 |
| [examples/02-description-before-after.md](examples/02-description-before-after.md) | Vague -> precise description rewrite, with reasons and a YAML trap | 2026-12-10 |
| [examples/03-skills-gap-analysis.md](examples/03-skills-gap-analysis.md) | Skills-gap template, filled in for the unowned Claude call in `netlify/functions/recipe.mts` | 2026-12-10 |
| [examples/README.md](examples/README.md) | Verification: commands and real output, incl. the run against all 13 real agent files (0 errors, 38 warnings) | 2026-12-10 |
