# Knowledge: agent-console-engineer

Reference notes and worked examples for building the Agent Console (chat, tools, propose → Approve → GitHub commit). Read with `docs/05-agent-console.md` and `.claude/agents/agent-console-engineer.md`. All retrieved 2026-12-10.

## docs/
| File | What it is for | Retrieved |
|---|---|---|
| [docs/claude-models.md](docs/claude-models.md) | Current model IDs (`claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`, `claude-fable-5-2`), prices, context, default effort, Manna alias mapping | 2026-12-10 |
| [docs/claude-messages-api.md](docs/claude-messages-api.md) | `POST /v1/messages` parameters, `anthropic-version: 2026-10-21` changes, `stop_reason` values, server-side fallback beta | 2026-12-10 |
| [docs/claude-streaming.md](docs/claude-streaming.md) | SSE event types and deltas, SDK `stream()` / `finalMessage()`, mid-stream errors, error recovery | 2026-12-10 |
| [docs/claude-tool-use.md](docs/claude-tool-use.md) | Tool definitions, `strict`, the tool_use / tool_result loop rules, `tool_choice` (forced = 400 on Opus 5.5) | 2026-12-10 |
| [docs/claude-errors-rate-limits.md](docs/claude-errors-rate-limits.md) | HTTP error types, SDK retry rules, rate-limit headers, request size limits | 2026-12-10 |
| [docs/github-commits-api.md](docs/github-commits-api.md) | GitHub API versions (`2026-03-10`), Contents PUT (`sha` rule), Git refs/trees/commits for atomic commits | 2026-12-10 |
| [docs/manna-console-as-built.md](docs/manna-console-as-built.md) | Manna-internal (source: `docs/05-agent-console.md` §6-7): env vars and cookie, step-up password on approve, `pendingCommitSha` recovery, audit order, CSP on API responses, random `read_file` delimiters | written 2026-12-10 |

## examples/
| File | What it is for | Verified |
|---|---|---|
| [examples/streaming-chat.ts](examples/streaming-chat.ts) | Streaming chat function body with fallback, stop_reason check and a `continue` marker before the 60 s limit | Run with mocked fetch + type-checked, pass |
| [examples/propose-change-loop.ts](examples/propose-change-loop.ts) | Manual tool loop with server-side allow-list validation of `propose_change` | Run with mocked fetch + type-checked, pass |
| [examples/github-commit.ts](examples/github-commit.ts) | Atomic multi-file commit via Git Data API, plus single-file Contents PUT with `sha` | Run with mocked GitHub + type-checked, pass |
| [examples/README.md](examples/README.md) | Exact commands and trimmed output for the runs above | 2026-12-10 |

## Source notes
- Claude docs were fetched directly as markdown from platform.claude.com.
- docs.github.com is blocked by this session's network proxy; GitHub pages were read through the FireCrawl scrape tool (GitHub's own markdown article endpoint). Content is GitHub's official docs.
- No page failed to fetch.
