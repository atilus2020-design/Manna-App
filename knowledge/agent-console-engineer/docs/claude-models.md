# Claude models: current IDs and limits
Source: https://platform.claude.com/docs/en/about-claude/models/overview (redirects to https://platform.claude.com/docs/en/models/overview)
Retrieved: 2026-12-10

## Latest models, as listed on the page

| | Claude Fable 5.2 | Claude Opus 5.5 | Claude Sonnet 5.5 | Claude Haiku 5.5 |
|---|---|---|---|---|
| Claude API ID (also the alias) | `claude-fable-5-2` | `claude-opus-5-5` | `claude-sonnet-5-5` | `claude-haiku-5-5` |
| Price per MTok, input / output | $8 / $40 | $4 / $20 | $2 / $10 | from $0.10 / from $0.50 |
| Thinking | Adaptive (always on) | Adaptive (always on) | Adaptive | Adaptive |
| Default effort | `high` | `medium` | `high` | `medium` |
| Context window | 1M tokens | 1M | 1M | 1M |
| Max output (sync Messages API) | 128K tokens | 128K | 128K | 128K |
| Comparative latency | Moderate | Moderate | Fast | Fastest |
| Retirement not sooner than | Nov 9, 2027 | Sep 22, 2027 | Sep 28, 2027 | Oct 7, 2027 |

- The page says: "If you're unsure which model to use, start with Claude Opus 5.5 for most workloads."
- Every model ID is a pinned snapshot, including the dateless IDs from the 4.6 generation on. Never append a date suffix.
- Prompt-cache reads cost 10% of base input price in general, 5% on Opus 5.5 and Sonnet 5.5. Batch API is 50% off.
- Extended thinking (`thinking.type: "enabled"` + `budget_tokens`) is deprecated on Opus 4.6 / Sonnet 4.6 and "not accepted on later models".
- Models API (`GET /v1/models`) returns `max_input_tokens`, `max_tokens` and a `capabilities` object per model. `capabilities.thinking.types.disabled.supported` is `false` where `thinking: {type: "disabled"}` is a 400. Read the `line` field (e.g. `opus`) instead of parsing the ID.
- Other listed models (older or limited): Claude Mythos 5.2 / 5.1 / 5 (verified organizations only), Fable 5.1, Fable 5, Opus 5, Opus 4.8 / 4.7 / 4.6 / 4.5, Sonnet 5, Sonnet 4.6, Haiku 4.5. Opus 4.1, Opus 4, Sonnet 4.5 and Sonnet 4 are marked retired on the first-party API.

## Manna mapping (from .claude/agents/agent-console-engineer.md, matches the IDs above)

| Agent frontmatter `model` | API model ID |
|---|---|
| `opus`, `inherit`, missing | `claude-opus-5-5` |
| `sonnet` | `claude-sonnet-5-5` |
| `haiku` | `claude-haiku-5-5` |

Opinion: because Opus 5.5 defaults to effort `medium` (one level below the others), always send `output_config.effort` explicitly so a model swap does not silently change cost or depth.
