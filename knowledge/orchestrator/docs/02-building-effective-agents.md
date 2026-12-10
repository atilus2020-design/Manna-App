# Building effective agents (Anthropic engineering)
Source: https://www.anthropic.com/engineering/building-effective-agents
Retrieved: 2026-12-10
Published: Dec 19, 2024. The page now carries a note that much of the tooling landscape has changed since then; the patterns below are still the vocabulary the article uses.

## Key definitions
- **Workflows**: LLMs and tools orchestrated through predefined code paths.
- **Agents**: LLMs dynamically direct their own process and tool use.
- Advice: find the simplest solution and add complexity only when it demonstrably improves outcomes. Agentic systems trade latency and cost for task performance.

## The patterns (and when each fits)
| Pattern | What it is | Use when |
|---|---|---|
| Prompt chaining | fixed sequence of steps, each consumes the previous output; optional programmatic "gate" between steps | task cleanly decomposes into fixed subtasks |
| Routing | classify input, send to a specialised follow-up | distinct categories handled better separately, and classification is accurate |
| Parallelization | *sectioning* (independent subtasks in parallel) or *voting* (same task several times) | speed, or several perspectives for confidence |
| Orchestrator-workers | central LLM breaks the task down dynamically, delegates, synthesises | you cannot predict the subtasks in advance (e.g. which files need changing) |
| Evaluator-optimizer | one call generates, another evaluates and gives feedback, in a loop | clear evaluation criteria and iteration measurably helps |

Manna's team uses all of these:
- **Routing**: the review routing table in `docs/expert-roster.md` §3 (file path -> required reviewers), and bug triage to an owner.
- **Orchestrator-workers**: the orchestrator decides which specialists a feature needs.
- **Prompt chaining with gates**: the typical feature flow (Wren -> Sable -> frontend-engineer -> qa-engineer -> netlify Deploy Preview -> sign-off), where each step's output is checked before the next starts.
- **Evaluator-optimizer**: implementer + reviewer loop (e.g. security-expert review, fix, re-review).

## Agents in practice
- Agents need "ground truth" from the environment at each step (tool results, code execution) and can pause for human feedback at checkpoints or blockers. Include stopping conditions (e.g. max iterations).
- Higher autonomy means higher cost and compounding errors: test in sandboxes, add guardrails.
- Coding agents work well because solutions are verifiable by automated tests, but "human review remains crucial for ensuring solutions align with broader system requirements". Manna's equivalent: Approve-to-commit is human-only.

## Three principles the authors follow
1. Keep the agent design simple.
2. Be transparent: show the agent's planning steps explicitly.
3. Craft the agent-computer interface (tool docs and tests) carefully.

## Tool-design notes (Appendix 2)
- Give tools as much prompt-engineering attention as prompts. Put yourself in the model's shoes; write tool descriptions like a docstring for a junior developer; include examples, edge cases and boundaries from other tools.
- "Poka-yoke" tools so mistakes are hard (their example: requiring absolute file paths removed a class of errors).
