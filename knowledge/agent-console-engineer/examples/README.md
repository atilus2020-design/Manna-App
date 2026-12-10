# agent-console-engineer examples

All three are self-contained TypeScript files. None of them touches the network: the Anthropic SDK and the GitHub calls get a mocked `fetch` that returns responses shaped like the official docs show, and asserts what the code sends. Keys are read only from `ANTHROPIC_API_KEY` / `GITHUB_TOKEN`; the runs below had both unset.

| File | Shows |
|---|---|
| `streaming-chat.ts` | Streaming chat turn as in `chat.mts`: `client.beta.messages.stream` with adaptive thinking, explicit effort, `fallbacks: "default"`, cached system prompt; re-emits text as our own SSE; checks `stop_reason`; aborts and sends a `continue` marker before the 60 s wall. |
| `propose-change-loop.ts` | Manual tool loop with a `strict` `propose_change` tool and `tool_choice: auto`; server-side path allow-list / deny-list / size / secret / JSON checks; a rejected call returns `is_error: true`; the proposal is only stored, never committed. |
| `github-commit.ts` | Atomic multi-file commit (get ref → get commit → create tree with `base_tree` → create commit → update ref `force:false`), 409 on "repo moved" and on non-fast-forward; single-file `PUT /contents` with and without `sha`. |

## How they were verified (2026-12-10)

Copied to the scratchpad `/tmp/claude-0/s/945604994895/scratchpad/agent-console-engineer/` with a symlink to the repo's `node_modules` (`@anthropic-ai/sdk` 1.19.0), a `package.json` with `"type": "module"`, and a tsconfig (`strict`, `module`/`moduleResolution: NodeNext`, `lib: ES2022, DOM`, `types: node`, `allowImportingTsExtensions`, `noEmit`).

Commands, Node v22.23.5 (runs `.ts` by stripping types), TypeScript 7.0.2:

```sh
env -u ANTHROPIC_API_KEY -u GITHUB_TOKEN node streaming-chat.ts      # exit 0
env -u ANTHROPIC_API_KEY -u GITHUB_TOKEN node propose-change-loop.ts # exit 0
env -u ANTHROPIC_API_KEY -u GITHUB_TOKEN node github-commit.ts       # exit 0
npx tsc --noEmit -p tsconfig.json                                    # exit 0, no output
```

Trimmed real output:

```
normal turn events: [{"t":"Hello"},{"t":" from the agent."},{"done":true,"stop":"end_turn"}]
request headers: anthropic-version = 2026-10-21 | anthropic-beta = server-side-fallback-2026-07-01
over-budget turn events: [{"t":"Hello"},{"continue":true}]
OK streaming-chat: 2 scenarios passed

stop: end_turn | requests sent: 3 | proposals: ["prop_1"]
tool_result sent for the denied path: "Proposal rejected, nothing was stored. Fix and call propose_change again:\n- ../.env: path must be relative, with no '..', '.', backslashes or empty segments."
OK propose-change-loop: validator + 3-step loop passed

happy path: {"ok":true,"commitSha":"dddd…"} | calls: GET /repos/o/r/git/ref/heads/main -> GET /repos/o/r/git/commits/aaaa… -> POST /repos/o/r/git/trees -> POST /repos/o/r/git/commits -> PATCH /repos/o/r/git/refs/heads/main
repo moved: {"ok":false,"status":409,"reason":"repo_moved"} | calls: 1
non-fast-forward: {"ok":false,"status":409,"reason":"not_fast_forward"}
PUT update body: {"message":"docs: update x","content":"aMOpbGxvCg==","branch":"main","sha":"eeee…"}
OK github-commit: 5 scenarios passed
```

One finding from the run: SDK 1.19.0 sends `anthropic-version: 2026-10-21` and puts beta flags in the `anthropic-beta` header; the URL stays `/v1/messages` (the first draft asserted `?beta=true` and failed, so the assertion was corrected to match the real request).

## Limits of these checks
- The mocks follow the documented shapes; they do not prove the live APIs accept these exact bodies. Before shipping, run each once against a real key and a test repo.
- The validator's allow/deny lists are illustrative. The real lists belong in `netlify/functions/_lib/` and need `security-expert` review.
