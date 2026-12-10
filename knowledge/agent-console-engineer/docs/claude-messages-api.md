# Messages API: request shape, versioning, server-side fallback
Source: https://platform.claude.com/docs/en/api/messages
Source: https://platform.claude.com/docs/en/api/versioning
Source: https://platform.claude.com/docs/en/build-with-claude/refusals-and-fallback
Retrieved: 2026-12-10

## Endpoint and headers
- `POST /v1/messages`. Stateless: send the whole conversation each time.
- `anthropic-version` header is required on raw HTTP. Latest version is **`2026-10-21`**; the installed `@anthropic-ai/sdk` 1.19.0 sends `2026-10-21` itself (seen in the mocked run of examples/streaming-chat.ts). Older supported version: `2023-06-01`.
- Version `2026-10-21` removes `temperature`, `top_p`, `top_k`: sending any of them is a 400 on every model. It also rejects a `document` block in an `assistant` message.
- Beta features use the `anthropic-beta` header (SDK: `betas: [...]` on `client.beta.messages.*`).

## Body parameters Manna uses
| Field | Notes |
|---|---|
| `model` (required) | e.g. `claude-opus-5-5` |
| `max_tokens` (required) | Per model call; model may stop earlier. `0` only pre-warms the cache. |
| `messages` (required) | Alternating `user` / `assistant`; consecutive same-role turns are merged. A final partial `assistant` turn is a prefill, which returns 400 on models that don't support it (current models). |
| `system` | String or array of text blocks; put `cache_control: {type: "ephemeral"}` on the last stable block. |
| `thinking` | `{type: "adaptive"}` (Claude decides). `enabled` needs `budget_tokens` ≥ 1024 and is rejected on current models. `display: "summarized" \| "omitted"` controls visibility only. |
| `output_config.effort` | `low`, `medium`, `high`, `xhigh`, `max`. `output_config.format` = JSON schema structured output. |
| `tools`, `tool_choice` | See claude-tool-use.md. |
| `stream` | SDK `messages.stream()` sets it and accumulates events. |
| `cache_control` (top level) | Auto-marks the last cacheable block. |
| `metadata`, `stop_sequences`, `service_tier`, `speed`, `inference_geo`, `container` | Not needed for Manna today. |

## Response: `stop_reason` values (documented list)
`end_turn`, `max_tokens`, `stop_sequence`, `tool_use`, `pause_turn` (send the response back as-is to continue), `refusal` (classifiers intervened; `stop_details` explains), `model_context_window_exceeded`. Null only in the streaming `message_start` event.

## Thinking cannot be disabled on Opus 5.5
From the errors page: `thinking: {type: "disabled"}` on Opus 5.5 returns 400 `"thinking.type.disabled" is not supported for this model. Use "thinking.type.adaptive" and "output_config.effort" to control thinking behavior.` Omit `thinking` or send adaptive; lower effort to reduce spend.

## Server-side fallback (beta)
- Set `fallbacks: "default"` plus beta header `server-side-fallback-2026-07-01`. On a refusal, the API retries on the fallback model Anthropic recommends for that refusal category. If the category has no recommended fallback, or you lack access to it, the refusal stands.
- Available in beta on the Claude API and Claude Models on Google Cloud (Anthropic managed). Not supported on the Message Batches API. **Claude Haiku 5.5 has no server-side fallback** ("default" leaves a refusal as is; a list of models is a 400). Agents mapped to `haiku` must handle `refusal` themselves.
- A final `stop_reason: "refusal"` means the whole chain refused.

## Manna notes
- chat.mts and agent-job.mts use `client.beta.messages.stream(...)` because `fallbacks`/`betas` live on the beta namespace (examples/streaming-chat.ts).
- Never accept `temperature` etc. from the browser and forward it: it would 400 under `2026-10-21`.
