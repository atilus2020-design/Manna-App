# Example: skills-gap analysis (template, then filled in for one real gap)

## Template
```markdown
# Skills gap: <short name>
Date: <YYYY-MM-DD>   Raised by: <agent or human>   Status: open | proposed | done

## 1. Evidence (facts only, with file paths / commits)
- ...

## 2. Which skill is missing or unowned?
- Skill (as it would appear in docs/expert-roster.md §2):
- Current matrix row (owner ● / sharers ○):
- Files affected and their current "You own" entries:

## 3. Diagnosis (pick one or more)
- [ ] vague description   - [ ] missing skill   - [ ] wrong tools   - [ ] wrong model   - [ ] overlap   - [ ] unowned files

## 4. Options (smallest first)
| Option | Change | Pros | Cons |
|---|---|---|---|

## 5. Recommendation
- Change:
- Files to edit (same PR): .claude/agents/<...>.md, docs/expert-roster.md (team table / matrix / routing)
- Reviews needed: meta-agent + orchestrator (+ security-expert if `tools` change)

## 6. How we'll know it worked
- ...
```

## Filled in: "Who owns the Claude call inside the recipe function?"
Date: 2026-12-10   Raised by: meta-agent (audit)   Status: proposed

### 1. Evidence
- `netlify/functions/recipe.mts` calls the Claude API (`import Anthropic from "@anthropic-ai/sdk"`, `const MODEL = "claude-opus-5-5"` at line 26, `SYSTEM_PROMPT`, `RECIPE_SCHEMA`, `PROMPT_VERSION = "v3"`, `DEFAULT_DAILY_LIMIT = 300`).
- Its header says `Owner: netlify-engineer (Claude call per agent-console-engineer conventions).`
- But `netlify-engineer.md` "You own" lists `netlify.toml`, headers, env vars, Blobs store names and function `config`, not the function's code or its prompt. `agent-console-engineer.md` "You own" lists only the console functions (`console-login, agents, chat, agent-job, job-status, approve`) and `_lib/**`.
- `nutrition-data-scientist.md` ("Recipe fallback") reviews the prompt and JSON schema and spot-checks outputs, but does not own the code.
- Skills matrix (`docs/expert-roster.md` §2), row "Claude API (Messages, streaming, tool use, models, cost)": owner agent-console-engineer ●; sharers meta-agent, architect, security, nutrition ○; **netlify-engineer has no mark**. So the agent named as owner in the code has no Claude API skill in the matrix.
- Three commits changed the function (`d4d5a66`, `410fce2`, `775493f`), including a safety fix (S-A, widened allergen checks) and `PROMPT_VERSION` bumps: it is active, risky code.
- Observed during the audit: `netlify/functions/_lib/models.mts` (new, owner agent-console-engineer) says "Keep this the ONLY place that maps models", while `recipe.mts` hard-codes its own model ID.

### 2. Skill
- Skill: "Claude API in product features (prompt, schema, model choice, cost ceiling, output checks)".
- Current matrix row: covered only by the generic Claude API row, whose owner (agent-console-engineer) does not own `recipe.mts`.
- Files: `netlify/functions/recipe.mts` - no agent lists it under "You own".

### 3. Diagnosis
- [x] unowned files (the code comment and the agent files disagree)
- [x] missing skill (netlify-engineer, named in the code, has no Claude API skill)
- [ ] wrong tools / wrong model: no; agent-console-engineer already has `Read, Write, Edit, Grep, Glob, Bash, WebFetch`.

### 4. Options
| Option | Change | Pros | Cons |
|---|---|---|---|
| A | Add `netlify/functions/recipe.mts` to **agent-console-engineer**'s "You own"; netlify-engineer keeps its `config` block; nutrition-data-scientist keeps prompt/output review | owner already has the Claude API skill and owns `_lib/models.mts`, so it can make recipe use the single model map; no new agent; tools unchanged | console engineer's scope grows beyond the console; its description must say so |
| B | Add Claude API skill to netlify-engineer and list recipe.mts in its "You own" | matches the code comment | dilutes an ops role with prompt/LLM work; second Claude API owner to keep in sync |
| C | New "ai-features-engineer" agent | clean boundary | a 14th agent for one file; meta-agent rule: add an agent only if no existing one can absorb the skill |

### 5. Recommendation
- **Option A.** Smallest change, no tool change (so no security-expert review needed for tools), keeps one Claude API owner.
- Edits in one PR:
  - `.claude/agents/agent-console-engineer.md`: add `netlify/functions/recipe.mts` (Claude call, prompt version, model, spend ceiling) to "You own"; in the description, add "and the Claude call in the recipe function".
  - `.claude/agents/netlify-engineer.md`: no change to ownership; add a hand-off line "recipe.mts code -> agent-console-engineer; its `config` (path, rateLimit) stays with you".
  - `.claude/agents/nutrition-data-scientist.md`: unchanged (reviewer of prompt and outputs).
  - `docs/expert-roster.md`: routing table row for `netlify/functions/recipe.mts` -> agent-console-engineer (code) + netlify-engineer (config) + security-expert + nutrition-data-scientist (prompt and wording).
  - Fix the header comment in `recipe.mts` in the same PR (owner: agent-console-engineer).
- Reviews: meta-agent + orchestrator (agents change); security-expert reviews because `netlify/functions/**` routing changes.

### 6. How we'll know it worked
- `grep -l "recipe.mts" .claude/agents/*.md` lists agent-console-engineer under "You own" and nobody else as owner.
- The next recipe change is routed by the orchestrator to one owner on the first try (no hand-back).
- Follow-up task for the new owner: decide whether `recipe.mts` should take its model from `_lib/models.mts` (the cache key already includes `MODEL`, line 130, so a model change does not serve stale recipes).
