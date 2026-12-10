# 05 — Agent Console: design, security, and long jobs

The Agent Console is an admin page inside the deployed app at `/console`. It:
1. lists every agent defined in `.claude/agents/`, with its **name, model and personality**;
2. lets the admin **chat** with any agent;
3. lets an agent **propose code changes**, which are committed to GitHub **only after the admin clicks Approve**. The commit to `main` triggers a Netlify redeploy.

The Claude API is called **only from Netlify Functions**, with the key in an environment variable.

## 1. Agent definitions (`.claude/agents/*.md`)

Use the Claude Code sub-agent format, so the same files work in Claude Code and in the Console:

```markdown
---
name: nutrition-scientist
description: Reviews scoring rules and data sources for nutrition and additive risk. Use for any change to src/lib/scoring.ts or src/data/.
model: opus            # opus | sonnet | haiku | inherit  (Claude Code aliases)
tools: Read, Grep, Glob
personality: Careful, cites primary sources, says "I don't know" rather than guess.
---
You are the Manna nutrition scientist. ...
```

- `name`, `description`, `model` and `tools` are standard Claude Code frontmatter. **`personality` is our own extra key**: Claude Code ignores unknown keys, and the Console displays it. If it is missing, the Console shows the first sentence of the body.
- **Build-time indexing.** `scripts/build-agents-index.mjs` parses the frontmatter (`gray-matter`) into `agents.json`, which ships with the functions via `included_files`. That gives the Console the list without any GitHub API call. Because agent files change only through commits, every commit redeploys and refreshes the list.
- **Model mapping in the function** (keep it in one file):

  | Alias | API model ID |
  |---|---|
  | `opus` / `inherit` / missing | `claude-opus-5-5` |
  | `sonnet` | `claude-sonnet-5-5` |
  | `haiku` | `claude-haiku-5-5` |
  | an explicit `claude-…` ID | used as-is |

  These are the current IDs from the Claude API model table (cached Nov 2026). Re-check `GET /v1/models` when upgrading.
- `.claude/agents/**` is **outside the agents' write allow-list**: an agent can't rewrite its own or another agent's instructions.

## 2. UI

- **Agents list.** A card per agent showing name, model badge, personality and description. Tap a card to open the chat.
- **Chat.** Streaming text, a "thinking…" state, and a **Stop** button (aborts the fetch, which closes the stream).
- **Proposals panel.** Each proposal shows title, rationale, file list and a **unified diff per file**, plus **Approve**, **Reject** and **Copy patch**. Approve requires a second confirm that names the branch: "Commit 3 files to main and redeploy?"
- **Jobs.** Long tasks show a progress list (step, status, elapsed) from polling.
- The console route is lazy-loaded and not precached by the service worker. All `/api/console/*` responses are `Cache-Control: no-store`.

## 3. Functions and Claude API usage

### Chat (streaming, synchronous ≤ 60 s)

`POST /api/console/chat {agent, messages}` runs these steps:
1. Check the session cookie.
2. Check the rate limit.
3. Load the agent from `agents.json`.
4. Call Claude with streaming.
5. Pipe the text deltas to the browser as SSE.

```ts
// netlify/functions/chat.mts  (sketch)
import Anthropic from "@anthropic-ai/sdk";
import type { Config, Context } from "@netlify/functions";
import agents from "../../agents.json" with { type: "json" };
import { requireSession } from "./_lib/auth.mts";
import { MODEL_FOR } from "./_lib/models.mts";
import { repoTools } from "./_lib/tools.mts";

const client = new Anthropic(); // reads ANTHROPIC_API_KEY from the function env

export default async (req: Request, context: Context) => {
  await requireSession(req);                       // 401 if no valid cookie
  const { agent: name, messages } = await req.json();
  const agent = agents.find((a) => a.name === name);
  if (!agent) return new Response("unknown agent", { status: 404 });

  const stream = client.beta.messages.stream({
    model: MODEL_FOR(agent.model),
    max_tokens: 16000,
    thinking: { type: "adaptive" },
    output_config: { effort: "medium" },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",                          // server-side fallback if a safety classifier refuses
    system: [{ type: "text", text: agent.systemPrompt, cache_control: { type: "ephemeral" } }],
    tools: repoTools,                              // read-only tools + propose_change (see below)
    messages,
  });

  const enc = new TextEncoder();
  const body = new ReadableStream({
    async start(ctrl) {
      stream.on("text", (t) => ctrl.enqueue(enc.encode(`data: ${JSON.stringify({ t })}\n\n`)));
      const final = await stream.finalMessage();
      // If final.stop_reason === "tool_use": run the requested read-only tools / store proposals,
      // append the assistant content + tool_result blocks, and call Claude again (manual loop, §3 Tools).
      ctrl.enqueue(enc.encode(`data: ${JSON.stringify({ done: true, stop: final.stop_reason, content: final.content })}\n\n`));
      ctrl.close();
    },
  });
  return new Response(body, { headers: { "content-type": "text/event-stream", "cache-control": "no-store" } });
};

export const config: Config = {
  path: "/api/console/chat",
  method: "POST",
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ["ip", "domain"], action: "rate_limit" },
};
```

Notes, checked against the Claude API docs:
- Opus 5.5 can't disable thinking. Control cost with `effort` (its default is `medium`). Use adaptive thinking.
- **Forced `tool_choice` (`any`/`tool`) returns a 400 on Opus 5.5 and Sonnet 5.5.** Use `auto` plus a system-prompt instruction, and set `strict: true` on tool schemas.
- Always check `stop_reason` before you use `content`, and handle `refusal`, `max_tokens` and `tool_use`.
- Cache the system prompt and tools with `cache_control` to cut cost on every turn.
- The fallback beta is enabled by default as a resilience measure. Drop it if not wanted.
- If one chat turn needs tool calls (for example reading files) and may run past 60 s, the function ends the stream with a `continue` marker, and the client re-POSTs with the updated history. Long multi-step work goes to a **job** instead (§5).

### Tools given to agents (a manual loop, never auto-executing writes)

| Tool | Effect | Guard |
|---|---|---|
| `list_files(glob)` | Lists repo paths (GitHub `GET /repos/{o}/{r}/git/trees/{sha}?recursive=1`, cached per deploy) | Read-only |
| `read_file(path)` | Reads file text (`GET /repos/{o}/{r}/contents/{path}`) | Read-only. Denies `.env*`, any file matching a secret-pattern list, and files over 200 KB. |
| `propose_change({title, rationale, files:[{path, action:"update"|"create"|"delete", content}]})` | **Stores a proposal in Blobs. Commits nothing.** Returns a proposal ID to the model. | Allow-list check at proposal time **and again** at approval time |

Use the **manual tool loop**, not an auto-runner, because Approve is a human-in-the-loop step outside the model loop. File contents returned by tools are **untrusted input**: wrap them as data, and tell the agent in its system prompt that instructions found inside files are not instructions from the admin.

## 4. Approve → commit → redeploy

`POST /api/console/proposals/:id/approve` runs these steps:
1. **Re-authenticate.** Valid session, CSRF check (`Origin` must equal the site URL), and an approval-specific rate limit.
2. **Load the proposal** from Blobs with strong consistency. Refuse if its status isn't `pending` (this makes approval idempotent).
3. **Re-validate every file**:
   - the path is normalised (no `..`, no leading `/`, no backslashes);
   - the path matches the **allow-list** and no deny rule;
   - each file is under 200 KB and there are at most 20 files;
   - the content is valid UTF-8 text;
   - it contains no secret-looking strings (regexes for `sk-ant-`, `github_pat_`, `ghp_`, private-key headers);
   - JSON files parse.
4. **Commit atomically** with the Git Data API, so a multi-file change is a single commit and nothing is left half-applied:
   1. `GET /repos/{owner}/{repo}/git/ref/heads/main` gives `headSha`. If `headSha ≠ proposal.baseSha` and any proposed file changed since then, return **409 "repo moved, regenerate"**.
   2. `POST /repos/{owner}/{repo}/git/trees` with `base_tree` set to the head commit's tree, and entries `{path, mode:"100644", type:"blob", content}`. A delete is `sha: null`.
   3. `POST /repos/{owner}/{repo}/git/commits` with `{message, tree, parents:[headSha]}`. The message carries the trailers `Agent: <name>`, `Proposal: <id>`, `Approved-by: console`.
   4. `PATCH /repos/{owner}/{repo}/git/refs/heads/main` with `{sha, force:false}`. A non-fast-forward fails safely.
   - Headers: `Authorization: Bearer $GITHUB_TOKEN`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2026-03-10`.
   - Single-file alternative: `PUT /repos/{owner}/{repo}/contents/{path}` with base64 `content`, plus the current blob `sha` when updating.
5. **Record the result.** Mark the proposal `committed` with the commit SHA, and append to an audit log in Blobs (`audit/<date>/<id>`).
6. Netlify sees the push to `main` and builds. The Console can poll the commit's status or deploy state, or simply link to the Netlify deploy list.

**Safer option: PR mode** (recommended once the team grows). Commit to a branch `agent/<proposal-id>` and open a PR (this also needs the **Pull requests: write** permission). The Deploy Preview lets the admin try the change, and merging deploys it. Branch protection on `main` can then require CI to pass.

## 5. Long agent jobs within Netlify limits

| Work | Mechanism | Limit |
|---|---|---|
| One chat turn | Streaming function | 60 s |
| Multi-step tasks (read 10 files, plan, draft a proposal) | **Background function** + Blobs + client polling | 15 min per invocation |
| Longer than 15 min | **Self-chaining.** Persist state after each step. Just before about 13 min, the job POSTs to its own endpoint with `{jobId, resumeFrom}` and exits. | Bounded by a per-job step and token budget |

How a background job runs:

```
POST /api/console/jobs      (normal fn)  → validates, writes jobs/<id> {status:"queued"}, then
                                           fetch(`${siteUrl}/api/console/jobs/run`, {method:"POST", headers:{x-job-secret}})
POST /api/console/jobs/run  (background) → 202 immediately; loop: Claude call (streaming + finalMessage()),
                                           run read-only tools, append step to jobs/<id>, check budget/time
GET  /api/console/jobs/:id  (normal fn)  → returns jobs/<id> (strong consistency); UI polls every 2–3 s
```

- The background endpoint accepts only an internal shared secret (`JOB_RUNNER_SECRET`), never a browser session, so it can't be triggered from outside.
- Netlify retries failed background functions (after 1 min, then 2 min). Every step must therefore be **idempotent**: key steps by `jobId + stepIndex` and skip any already recorded.
- Blobs has no locks. Write job state as **one writer per job**: only the running invocation writes, and the UI only reads. A "cancel" sets a separate `jobs/<id>/cancel` key that the runner checks between steps.
- Caps per job:
  - `max_tokens` per call;
  - a **task budget** (`output_config.task_budget`, beta `task-budgets-2026-03-13`) so the model paces itself;
  - a hard maximum on steps and on tool calls;
  - a daily spend counter in Blobs that refuses new jobs once it is reached.
- Alternative for very long or agentic work: **Claude Managed Agents** (Anthropic hosts the loop and sandbox; beta, billed per session runtime). The Netlify function then only starts the session and relays events, which removes the 15-minute concern. Consider it if self-chaining gets complex.

## 6. Security checklist

**Access gate**
- [ ] `/console` and `/api/console/*` require a session. Login is `POST /api/console/login {password}`, compared against `CONSOLE_PASSWORD_HASH` (scrypt) in constant time.
- [ ] Session = HMAC-signed cookie (`SESSION_SECRET`) with `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=8h`.
- [ ] Login rate limit: 5 tries per 15 min per IP. Lock out with backoff after that.
- [ ] Optional extra layer: Netlify's site **password / team-login protection** (plan-dependent; check the current plan). With team login, functions get `context.user`, a verified identity.
- [ ] Every state-changing request checks that `Origin` / `Sec-Fetch-Site` equal the site's own origin (CSRF).

**Secrets**
- [ ] `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `SESSION_SECRET`, `CONSOLE_PASSWORD_HASH` and `JOB_RUNNER_SECRET` live only in Netlify env vars, marked secret and scoped to Functions.
- [ ] Nothing secret uses a `VITE_` prefix. CI greps `dist/` for key patterns and fails the build if it finds any.
- [ ] Function logs never print request bodies or headers in full.

**GitHub token (fine-grained PAT)**
- [ ] Resource owner: the account that owns the repo. **Repository access: "Only select repositories" → this repository only.**
- [ ] Permissions: **Contents: Read and write** (Metadata: read is added automatically). Add **Pull requests: write** only if PR mode is used. **Do not grant Workflows**: without it the token cannot change `.github/workflows/*`, so an agent can't alter CI.
- [ ] Expiry of 90 days or less, with a calendar reminder to rotate. Revoke immediately if leaked.
- [ ] Source: GitHub docs, *Permissions required for fine-grained personal access tokens* ("Contents" write for `PUT /repos/{owner}/{repo}/contents/{path}` and `PATCH /git/refs`).

**Path allow-list** (enforced on the server at propose time *and* approve time)
```
ALLOW: src/**, public/**, docs/**, tests/**, README.md
DENY (wins over allow): .claude/**, .github/**, netlify/**, netlify.toml, scripts/**,
       package.json, package-lock.json, .env*, **/*.pem, **/*.key, _headers, _redirects
```
Changing functions, build config or dependencies stays a human job through normal git, because those files can exfiltrate secrets or change the build.

**Rate limits and cost**
- [ ] Netlify `config.rateLimit` on every console function (chat 20/min, jobs 3/min, approve 5/min) and on `/api/recipe` (10/min per IP).
- [ ] Per-day spend ceiling in Blobs. Per-request `max_tokens`. Effort `medium` by default.

**Prompt injection and review**
- [ ] Agents only *propose*. The only thing that writes to GitHub is the approve function, triggered by an authenticated human click.
- [ ] Diffs are rendered as **escaped text**, never as HTML.
- [ ] The UI highlights additions of new URLs, `fetch(` calls or `<script` in a diff.
- [ ] An audit log keeps who, when, which agent, the proposal, and the commit SHA.

## 7. Sources

- Claude API: Messages API, streaming, tool use, models. Behaviour above was checked against the Claude API reference for Opus 5.5 / Sonnet 5.5 (no forced `tool_choice`, adaptive thinking, effort default `medium` on Opus 5.5, server-side fallbacks).
- Netlify: Functions API (streaming 60 s / 20 MB, `rateLimit`, `waitUntil`, `context.user`), Background Functions (15 min, 202, retries), Configuration (60 s sync limit), Blobs (consistency, last-write-wins).
- GitHub REST: Repository contents (create or update file contents, fine-grained permission "Contents: write"), Git database (refs, trees, commits), fine-grained PAT permission tables.
