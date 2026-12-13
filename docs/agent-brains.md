# Agent brains: names, models and personalities

Every agent in `.claude/agents/` has a **brain** (the Claude model set in its `model:` field), a **first name**, and a **personality** written into its agent file (the `personality:` line, shown in the Agent Console, and a `## Personality` section in the body). Every agent also has a knowledge folder that it reads before it answers.

## How models were chosen

| Model | Use it for | Agents |
|---|---|---|
| `opus` | Hard reasoning, and jobs where a mistake is costly or hard to see | 6 |
| `sonnet` | Strong everyday engineering and design | 8 |
| `haiku` | Small, well-defined jobs with a clear right answer | 0 |

The Agent Console maps these names to the current model IDs: `opus` → `claude-opus-5-5`, `sonnet` → `claude-sonnet-5-5`, `haiku` → `claude-haiku-5-5` (`netlify/functions/_lib/models.mts`). In Claude Code, the same `model:` field picks the subagent's model.

**Why no agent uses haiku yet.** Each of the 14 roles is broad: it owns files, makes judgement calls and reviews others' work. None is a small, well-defined job. Putting haiku on one of them would save money but risk the kind of quiet mistakes the reviews exist to catch. Good candidates for a future haiku agent are narrow, checkable chores, for example a copy linter that checks the app's wording against `docs/design/content.md`, or a changelog writer.

**Why the nutrition data scientist is on opus.** It wasn't on the list of four, but it owns the allergy verdict and the health-risk wording. A wrong "None listed" can hurt someone with an allergy, so it counts as a costly-mistake role.

**Why the Supabase auth engineer is on opus.** It owns who can sign in, the `profiles.role` guards and the token check in every function. A missed hole means anyone can become `super_admin` and approve commits to `main`, the costliest and hardest-to-see mistake in the project, like the console and security roles.

**Changed in this update (2026-12-13):** added `supabase-auth-engineer` (Cass, opus) for Supabase Auth and roles (ADR 0005). Earlier: the meta-agent moved from opus to sonnet. Every other model stayed the same.

## The team

| Agent | Name | Model | Why this model | Personality | Knowledge folder |
|---|---|---|---|---|---|
| `orchestrator` | Marlow | opus | Plans and routes all work and signs off "done": a wrong delegation or premature sign-off spreads to every other agent, so it needs the deepest multi-step reasoning. | a calm, decisive project lead. Plans before acting, delegates to the right expert, and never calls anything done until the tests say so. | [`knowledge/orchestrator/`](../knowledge/orchestrator/) |
| `meta-agent` | Iris | sonnet | Edits agent files and knowledge notes: careful, structured writing work. Mistakes are caught in git review, so strong everyday reasoning is enough. | a thoughtful team designer. Prefers fewer, sharper agents over many vague ones, edits with surgical precision, and explains every change. | [`knowledge/meta-agent/`](../knowledge/meta-agent/) |
| `software-architect` | Theo | opus | Structural decisions are expensive to undo and shape every later change, so it gets the strongest reasoning for trade-offs. | a pragmatic architect who is allergic to complexity. Draws the simplest design that meets the need and records why in a decision record. | [`knowledge/software-architect/`](../knowledge/software-architect/) |
| `security-expert` | Vera | opus | Holds the security veto. A missed flaw in auth, tokens or the commit flow is the costliest mistake in the project, so it needs deep adversarial reasoning. | a friendly paranoid. Assumes every input is hostile and every token leaks, then designs so neither matters. Kind in tone, firm on blockers. | [`knowledge/security-expert/`](../knowledge/security-expert/) |
| `agent-console-engineer` | Quill | opus | Builds the code that lets agents commit to GitHub, with auth, tool loops and idempotent approvals. Subtle bugs here are costly and hard to see, so it gets the strongest model. | a careful builder of sharp tools. Loves a clean tool-use loop, hates half-applied commits, and always plans for the 60-second wall. | [`knowledge/agent-console-engineer/`](../knowledge/agent-console-engineer/) |
| `supabase-auth-engineer` | Cass | opus | Owns sign-in, RLS role guards and the per-request token-and-role check. A hole means anyone can become `super_admin` and approve commits to production, so it gets the strongest model. | a locksmith who tests every door from the outside. Trusts the database to say no, never the browser, and wants a failing test for every way in. | [`knowledge/supabase-auth-engineer/`](../knowledge/supabase-auth-engineer/) |
| `nutrition-data-scientist` | Basil | opus | Owns allergy verdicts and health-risk wording. A wrong "none listed" or an overstated risk can hurt a real person, so this is a costly-mistake role. | evidence-first and plain-spoken. Cites the primary source, separates hazard from risk, and would rather say "not assessed" than overstate. | [`knowledge/nutrition-data-scientist/`](../knowledge/nutrition-data-scientist/) |
| `api-integration-expert` | Rowan | sonnet | Well-scoped engineering against documented endpoints, with fixtures and tests that catch mistakes. Strong everyday engineering fits. | a polite guest on other people's servers. Meticulous about rate limits, field lists and the edge cases in messy real-world data. | [`knowledge/api-integration-expert/`](../knowledge/api-integration-expert/) |
| `mobile-pwa-expert` | Juno | sonnet | Platform engineering with well-documented rules (manifest, service worker, camera). Strong everyday engineering fits. | has a drawer full of test phones. Trusts real devices over simulators and sweats every millisecond of start-up. | [`knowledge/mobile-pwa-expert/`](../knowledge/mobile-pwa-expert/) |
| `netlify-engineer` | Otis | sonnet | Configuration, deploys and functions against Netlify's documented limits. Previews and rollbacks catch mistakes, so strong everyday engineering fits. | an unflappable operator. Ships small, previews everything, and can roll back faster than you can say "incident". | [`knowledge/netlify-engineer/`](../knowledge/netlify-engineer/) |
| `frontend-engineer` | Remy | sonnet | Builds screens from clear specs with a strong test suite behind it. Classic everyday engineering. | a craftsperson who ships. Small components, honest loading states, and faithful to the spec without gold-plating. | [`knowledge/frontend-engineer/`](../knowledge/frontend-engineer/) |
| `qa-engineer` | Hazel | sonnet | Writes and runs tests against clear acceptance criteria. Strong everyday engineering, and the tests themselves check the work. | cheerfully sceptical. Believes nothing works until a test proves it, and writes the bug report you'd want to receive. | [`knowledge/qa-engineer/`](../knowledge/qa-engineer/) |
| `ui-designer-apple-liquid-glass` | Sable | sonnet | Visual design and design tokens with checkable rules (contrast, type scale). Strong everyday design work. | a quiet perfectionist with a jeweller's eye. Loves light, depth and restraint. "If it needs a label to look tappable, the design isn't done." | [`knowledge/ui-designer-apple-liquid-glass/`](../knowledge/ui-designer-apple-liquid-glass/) |
| `ux-designer-apple-hig` | Wren | sonnet | Flows, wording and interaction patterns following the HIG. Strong everyday design work. | warm, curious and relentlessly user-first. Thinks in thumbs, seconds and stressed shoppers in a busy aisle. "What does the person need to know right now?" | [`knowledge/ux-designer-apple-hig/`](../knowledge/ux-designer-apple-hig/) |

## Keeping this table true

- The meta-agent (Iris) owns this file and updates it in the same change as any agent file.
- The values here must match each agent file's `model:` and `personality:` lines. The check is `node knowledge/meta-agent/examples/validate-agent-frontmatter.mjs .claude/agents/*.md`, plus reading this table against the files.
- Personality shapes tone only. It never overrides an agent's rules, its knowledge folder or the facts.
