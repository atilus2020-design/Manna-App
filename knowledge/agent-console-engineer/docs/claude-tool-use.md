# Tool use: defining tools, the tool_use / tool_result loop, tool_choice
Source: https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview
Source: https://platform.claude.com/docs/en/agents-and-tools/tool-use/define-tools
Source: https://platform.claude.com/docs/en/agents-and-tools/tool-use/handle-tool-calls
Source: https://platform.claude.com/docs/en/api/errors (section "Forced tool use not supported")
Retrieved: 2026-12-10

## Defining a client tool
| Field | Rule |
|---|---|
| `name` | Must match `^[a-zA-Z0-9_-]{1,128}$` |
| `description` | Detailed plain text: what it does, when to use it (and when not), what each parameter means, caveats. The docs call detailed descriptions "by far the most important factor in tool performance" and suggest at least 3–4 sentences per tool. |
| `input_schema` | JSON Schema object |
| `input_examples` | Optional example inputs |
| Optional | `cache_control`, `strict`, `defer_loading`, `allowed_callers` |
- `strict: true` (top-level on the tool) guarantees inputs match the schema. Use `additionalProperties: false` and list `required`.
- Other best practices on the page: consolidate related actions into fewer tools with an `action` parameter; namespace names when tools span services; return only high-signal fields; for a "why" parameter ask for a short explanation, not step-by-step reasoning (reasoning requests can trigger a `reasoning_extraction` refusal). Manna's `propose_change.rationale` should stay a short explanation.
- With `tools` present the API builds a tool-use system prompt from the definitions plus your system prompt.

## The loop for client tools (handle-tool-calls page, steps 1-5)
1. For each `tool_use` block (`id`, `name`, `input`), run the tool.
2. Next request: keep earlier messages and add the response `content` **unchanged** as an `assistant` message.
3. Add a `user` message with **one `tool_result` per `tool_use`**, even if the tool failed.
4. Send with the **same `tools`**.
5. Repeat while `stop_reason` is `tool_use`.
- `tool_result` fields: `tool_use_id`, optional `content` (string or blocks: text, image, document, search_result), optional `is_error`.
- Text **before** a `tool_result` in that user message is a 400; text after the results is allowed.
- Parallel calls: return all results in a single user message.
- Errors: send `is_error: true` with an instructive message ("what went wrong and what to try next"). Claude may call again, so **limit retries in your loop**.
- Parse tool `input` as JSON data; current models may escape strings differently, so never string-match serialized input.

## tool_choice
| Value | Meaning |
|---|---|
| `{type: "auto"}` | Default. Model decides. `disable_parallel_tool_use: true` → at most one call. |
| `{type: "any"}` / `{type: "tool", name}` | Forces a call (and skips thinking). |
| `{type: "none"}` | No tools. |
- **Forced `any` / `tool` returns 400 on Claude Fable 5.2, Mythos 5.2, Opus 5.5, Sonnet 5.5, Fable 5.1, Mythos 5.1**, including on token counting. Message: `tool_choice: type "tool" and "any" are not supported for this model.` Use `auto` + `strict: true` and steer with the prompt, or structured outputs for fixed JSON.
- Prompt steering from the docs: "Use the tools to investigate before responding." increases tool use; "Use your judgment about whether to call a tool or respond directly." keeps it conservative.

## Server tools
Run on Anthropic's side (`web_search`, `web_fetch`, `code_execution`, `tool_search`). Manna's Console uses only client tools (`list_files`, `read_file`, `propose_change`).

## Manna notes
- Manual loop, not the SDK tool runner: Approve is a human step outside the loop, and every `propose_change` input is validated server-side (allow-list, size, secrets) before storing. See examples/propose-change-loop.ts.
- Tool results that contain repo file text are untrusted data; say so in the system prompt.
