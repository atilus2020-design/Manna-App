# How we built our multi-agent research system (Anthropic engineering)
Source: https://www.anthropic.com/engineering/multi-agent-research-system
Retrieved: 2026-12-10
Published: Jun 13, 2025

The article describes Claude's Research feature: a lead agent (orchestrator-worker pattern) that plans and spawns parallel subagents. The lessons transfer directly to how Manna's orchestrator delegates.

## Numbers worth remembering
- Multi-agent (Opus 4 lead + Sonnet 4 subagents) beat single-agent Opus 4 by **90.2%** on Anthropic's internal research eval.
- On BrowseComp, three factors explained 95% of performance variance; **token usage alone explained 80%**, then number of tool calls and model choice.
- Cost: agents use about **4x** the tokens of chat; multi-agent systems about **15x**. Only worth it when the task value is high.
- Poor fit: tasks where all agents must share the same context or have many inter-agent dependencies. "Most coding tasks involve fewer truly parallelizable tasks than research."

## Delegation lessons (apply to every Manna hand-off)
- **Teach the orchestrator how to delegate.** Each subagent needs: an objective, an output format, guidance on tools and sources, and clear task boundaries. Short vague instructions led to duplicated work and gaps (their example: three subagents researching overlapping parts of the chip shortage).
- **Scale effort to complexity.** Their embedded rules: simple fact-finding = 1 agent with 3-10 tool calls; direct comparisons = 2-4 subagents with 10-15 calls each; complex research = more than 10 subagents with clearly divided responsibilities. Early failure mode: 50 subagents for a simple query.
- **Think like your agents**: watch them step by step to find failure modes (continuing after enough results, wrong tool, verbose queries).
- **Tool choice matters**: examine available tools first; prefer specialised over generic; bad tool descriptions send agents down wrong paths.
- **Let agents improve themselves**: Claude can diagnose a failing prompt and propose fixes; a tool-testing agent rewrote a tool description and cut later task time by 40%. (Manna: that is the meta-agent's job.)
- **Start wide, then narrow.**
- **Parallel calls**: lead spins up 3-5 subagents in parallel; subagents use 3+ tools in parallel; cut research time by up to 90%.
- Prompts should define "frameworks for collaboration": division of labour, problem-solving approach, effort budgets; small changes to the lead agent can change subagent behaviour unpredictably.

## Evaluation
- Start evaluating immediately with small samples (~20 realistic queries were enough to see large effects).
- LLM-as-judge with a rubric (factual accuracy, citation accuracy, completeness, source quality, tool efficiency); a single call outputting 0.0-1.0 scores plus pass/fail matched humans best.
- Human testing still catches what automation misses.
- For agents that change state: evaluate the **end state**, with discrete checkpoints, not every intermediate step. (Manna: "done" = tests green, axe clean, Deploy Preview checked; not "the agent said it did X".)

## Reliability
- Errors compound in long-running agents; resume from checkpoints rather than restart.
- Full tracing helps debug non-deterministic behaviour.
- Lead agents waited synchronously for subagents: simpler, but the lead cannot steer mid-flight.
- Subagent outputs can go to a filesystem/artifact and pass back a lightweight reference, avoiding a "game of telephone". (Manna: agents write to files in their own area and report paths; the orchestrator integrates.)
