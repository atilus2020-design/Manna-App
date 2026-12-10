# Streaming Messages (SSE)
Source: https://platform.claude.com/docs/en/build-with-claude/streaming
Retrieved: 2026-12-10

## Event flow (exact names)
1. `message_start`: a `Message` with empty `content` (`stop_reason` is null here).
2. Per content block: `content_block_start`, any number of `content_block_delta`, `content_block_stop`. Each block has an `index` matching its position in the final `content` array. Some blocks arrive whole with no deltas: `redacted_thinking`, server tool results, and `fallback` blocks at a server-side-fallback model boundary.
3. One or more `message_delta` (top-level changes such as `stop_reason`). **`usage` in `message_delta` is cumulative.**
4. `message_stop`.
- Any number of `ping` events may appear anywhere.
- `error` events can arrive after a 200, e.g. `event: error` / `data: {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}` (529 equivalent). With the SDK you don't see this event: the stream ends and your code gets an error. The SDK does **not** retry errors that happen inside a stream.
- New event types may be added; ignore unknown ones.

## Delta types
| `delta.type` | Updates | Notes |
|---|---|---|
| `text_delta` | `text` block | `{"type":"text_delta","text":"..."}` |
| `input_json_delta` | `tool_use.input` | `partial_json` strings; parse after `content_block_stop` (or use SDK helpers). By default the API buffers each key/value until complete, so there can be pauses. |
| `thinking_delta` | `thinking` block | With `display: "omitted"` (default on current models) one empty `thinking_delta` then a `signature_delta`. |
| `signature_delta` | `thinking` block | Sent just before `content_block_stop`; keep it for multi-turn continuity. |

## SDK usage (TypeScript)
- `client.messages.stream({...})` (or `client.beta.messages.stream` for beta params) returns a MessageStream: `.on("text", cb)` for text deltas, `await stream.finalMessage()` for the accumulated `Message` (same shape as `messages.create`). `stream.abort()` cancels.
- The docs recommend streaming (or `finalMessage()`) for large `max_tokens`; the SDK refuses non-streaming requests expected to exceed 10 minutes.

## Error recovery (Claude 4.6 and later)
Capture the partial text, then send a new request with a **user** message containing the partial response and an instruction to continue (e.g. "Your previous response was interrupted and ended with [previous_response]. Continue from where you left off."). Do not put the partial text in an assistant prefill (prefill is a 400 on current models). Tool-use and thinking blocks cannot be partially recovered; resume from the last text block.

## Manna notes
- chat.mts re-emits only what the browser needs (`{t}` text chunks, then `{done, stop}`), not raw Anthropic events. Keeps signatures and thinking out of the browser.
- Netlify streaming functions have a 60 s execution limit and 20 MB response limit (docs/04). Abort the Claude stream before that and send a `continue` marker; the client re-POSTs (examples/streaming-chat.ts tests this path).
