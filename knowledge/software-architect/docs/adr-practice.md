# Architecture Decision Records (ADR) and the Nygard template
Source: https://adr.github.io/
Source: https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions.html (Michael Nygard, Nov 15 2011, linked from adr.github.io as the post "that popularized the concept")
Retrieved: 2026-12-10 (both read through the FireCrawl scrape tool)

## Definitions (adr.github.io)
- **Architectural Decision (AD):** a justified design choice that addresses an architecturally significant requirement.
- **Architecturally Significant Requirement (ASR):** a requirement with a measurable effect on the architecture and quality of the system.
- **ADR:** captures a single AD and its rationale (trade-offs, consequences). The collection of ADRs is the project's **decision log**.
- The site points to other templates too (Y-statements from Zdun et al., MADR, a comparison of seven templates). Manna uses Nygard's because the agent file asks for "context, options, decision, consequences".

## Nygard's rules
- Record decisions that affect "the structure, non-functional characteristics, dependencies, interfaces, or construction techniques".
- Short text files in the repo (he used `doc/arch/adr-NNN.md`), lightweight markup, **numbered sequentially and monotonically; numbers are never reused**.
- A reversed decision is kept and marked **superseded**, with a reference to its replacement.
- One or two pages; full sentences, written "as if it is a conversation with a future developer".

## The five parts
| Part | Content |
|---|---|
| **Title** | Short noun phrase, e.g. "ADR 9: LDAP for Multitenant Integration" |
| **Context** | The forces at play (technical, political, social, project-local), in tension; value-neutral facts. |
| **Decision** | "We will …", full sentences, active voice. |
| **Status** | proposed, accepted, deprecated, or superseded (with a link). |
| **Consequences** | The resulting context: all consequences, positive, negative and neutral. |

## Why (from the post)
Without the rationale, a newcomer can only blindly accept a decision (and the team grows afraid to change anything) or blindly change it (possibly breaking a non-functional requirement nobody tested). Consequences of one ADR often become the context of the next.

## Manna conventions (from .claude/agents/software-architect.md)
- Location `docs/adr/NNNN-<slug>.md`. Sections: Title, Status, Context, Options (Manna addition, so rejected alternatives are visible), Decision, Consequences.
- Write one for: any new function, new runtime dependency, data-flow change, or anything that would add a server/database/paid service (that last one also escalates to `orchestrator` and the human).
- Diagrams as Mermaid text inside the ADR or `docs/04`.
