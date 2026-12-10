# Meta-agent examples: what they are and how they were verified

All runs on 2026-12-10, Node v22.23.5, no dependencies installed. Code was copied to the scratchpad and run there; repo agent files were read in place (read-only).

## Files
| File | What it is |
|---|---|
| `localization-specialist.md` | A well-formed agent file (frontmatter + body with every section the standard asks for) for a **hypothetical** role. Not a proposal to add it to the roster; the file name matches `name`, as the standard requires. |
| `validate-agent-frontmatter.mjs` | Dependency-free validator: Claude Code load rules (first-line `---`, `name`/`description`, name rules, YAML-breaking `: ` in unquoted values, unknown tools, model values) plus Manna's standard (exactly `name, description, model, tools, personality`; kebab-case name = file name; model in `opus|sonnet|haiku|inherit`; one-or-two-sentence description that says when to use the agent; body sections). Errors fail (exit 1); warnings don't. |
| `02-description-before-after.md` | Vague -> precise description rewrite for agent-console-engineer, and a 3 -> 2 sentence fix for security-expert, with reasons. |
| `03-skills-gap-analysis.md` | Skills-gap template, filled in for a real gap: no agent lists `netlify/functions/recipe.mts` (the Claude call in the recipe function) under "You own". |

## Verification

### Type-check of the validator
`tsc -p tsconfig.json` with `allowJs`, `checkJs`, `noEmit`, `module: nodenext`, `types: ["node"]` (temp tsconfig in the scratchpad, repo's TypeScript in `node_modules/.bin/tsc`):
```
tsc exit=0
```
(The first run found `Property 'test' does not exist on type 'string | RegExp'`; fixed with a JSDoc type on `SECTIONS`, then re-run clean.)

### Against the example file: PASS
`node validate-agent-frontmatter.mjs localization-specialist.md`
```
ok   localization-specialist.md  (0 errors, 0 warnings)
     INFO  tools needing security-expert review when added: Write
1 files, 0 errors, 0 warnings
exit=0
```

### Against all 13 real files in `.claude/agents/` (HEAD 7620bd6): PASS with warnings
`node validate-agent-frontmatter.mjs /home/user/Manna-App/.claude/agents/*.md`
```
ok   agent-console-engineer.md  (0 errors, 4 warnings)
ok   api-integration-expert.md  (0 errors, 2 warnings)
ok   frontend-engineer.md  (0 errors, 3 warnings)
ok   meta-agent.md  (0 errors, 4 warnings)
ok   mobile-pwa-expert.md  (0 errors, 3 warnings)
ok   netlify-engineer.md  (0 errors, 4 warnings)
ok   nutrition-data-scientist.md  (0 errors, 3 warnings)
ok   orchestrator.md  (0 errors, 3 warnings)
ok   qa-engineer.md  (0 errors, 3 warnings)
ok   security-expert.md  (0 errors, 3 warnings)
ok   software-architect.md  (0 errors, 1 warnings)
ok   ui-designer-apple-liquid-glass.md  (0 errors, 3 warnings)
ok   ux-designer-apple-hig.md  (0 errors, 2 warnings)
13 files, 0 errors, 38 warnings
exit=0
```
What the 38 warnings say (all are gaps against the meta-agent's own standard; none stops Claude Code loading a file):
- **No "Definition of done" section: 13 of 13 files.** The standard requires it; no agent has one.
- No "How you work"-style section: 9 files (agent-console-engineer, frontend-engineer, meta-agent, mobile-pwa-expert, netlify-engineer, nutrition-data-scientist, qa-engineer, ui-designer-apple-liquid-glass, ux-designer-apple-hig).
- No "Hand-offs" section: 5 files (meta-agent, netlify-engineer, orchestrator, qa-engineer, security-expert).
- No "Rules"-style section: 1 file (agent-console-engineer).
- Description says what the agent owns but not when to use it: 6 files (agent-console-engineer, api-integration-expert, frontend-engineer, mobile-pwa-expert, netlify-engineer, nutrition-data-scientist).
- Description has 3 sentences (standard: one or two): 4 files (meta-agent, orchestrator, security-expert, ui-designer-apple-liquid-glass).
- INFO lines (not warnings) list each agent's tools that need a security review when added (Bash, Write, WebFetch, WebSearch, Agent).

### Negative test: the validator catches real faults
A scratch `bad-agent.md` (unquoted `: ` in description, no personality, extra `color` key, name `Bad_Agent`, model `gpt-4`, tools `Read, Grep, Serch, Read`):
```
FAIL bad-agent.md  (7 errors, 10 warnings)
     ERROR line 3: 'description' contains ': ' in an unquoted value, which is invalid YAML (...)
     ERROR missing or empty required key 'personality'
     ERROR extra key 'color': the Manna standard allows exactly name, description, model, tools, personality
     ERROR name 'Bad_Agent' is not kebab-case
     ERROR name 'Bad_Agent' does not match the file name 'bad-agent.md' (Manna standard)
     ERROR model 'gpt-4' is outside the Manna set (opus|sonnet|haiku|inherit) and is not a Claude Code model value
     ERROR unknown tool 'Serch' (...)
     WARN  tool 'Read' listed twice
exit=1
```
A file without frontmatter: `ERROR first line is not '---' ...`, exit=1.

### Description variants (02-description-before-after.md)
Each variant was written into a scratch copy of the real agent file and validated:
- agent-console-engineer, vague draft: `ok (0 errors, 4 warnings)` incl. `WARN description does not say when to use the agent`.
- agent-console-engineer, "Agent Console: the ..." variant: `FAIL (1 errors)` with the `: ` YAML error.
- agent-console-engineer, proposed "after": `ok (0 errors, 3 warnings)`, no description warning (the 3 are body-section warnings).
- security-expert, proposed "after": `ok (0 errors, 2 warnings)`; the real file has 3 warnings including `description has 3 sentences`.

### 03-skills-gap-analysis.md
Facts checked by reading `netlify/functions/recipe.mts` (lines 2, 26-30, 130), the "You own" sections of `netlify-engineer.md`, `agent-console-engineer.md`, `nutrition-data-scientist.md`, the Claude API row in `docs/expert-roster.md` §2, and `git log --oneline -- netlify/functions/recipe.mts` (3 commits). Not code; nothing to run.

## Limits of the validator
- It parses only flat `key: value` frontmatter (what Manna uses), not full YAML. Lists, nested maps and block scalars are reported as errors on purpose.
- It cannot judge whether a description is vague or overlaps another agent; that needs a human review or a routing eval (several realistic requests, check which agent gets picked).
- The tool list is the built-in set named in the subagents docs; a newly added Claude Code tool will show as "unknown" until added to `KNOWN_TOOLS`.
