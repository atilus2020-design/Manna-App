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
- **Build-time indexing.** `scripts/build-agents-index.mjs` parses the flat frontmatter (own small parser, no YAML dependency) into `agents.json` (gitignored). The console functions `import` it, so esbuild inlines it into their bundles (no `included_files` needed). That gives the Console the list without any GitHub API call. Because agent files change only through commits, every commit redeploys and refreshes the list.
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
- **Proposals panel.** Each proposal shows title, rationale, file list and a **unified diff per file**, plus **Approve**, **Reject** and **Copy patch**. Approve requires a second confirm that names the branch ("Commit 3 files to main and redeploy?") **and asks for the console password again** (step-up; `autocomplete="current-password"`). A proposal that touches executable code (`src/**/*.ts(x)`, `tests/**`) shows a warning banner on its card and in the confirm step. Invisible and bidirectional control characters are shown as visible `⟦U+202E⟧` markers and flagged on the line.
- **Jobs.** Long tasks show a progress list (step, status, elapsed) from polling.
- The console route is lazy-loaded and not precached by the service worker. All `/api/console/*` responses are `Cache-Control: no-store`.

## 3. Functions and Claude API usage

### Chat (streaming, synchronous ≤ 60 s)

`POST /api/console/chat {agent, conversationId?, message | continue:true}` runs these steps (as built: the full API history, including thinking blocks and tool results, is stored server-side in Blobs `conv/<id>`, so the browser sends only the new message and can't forge tool results):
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
1. **Re-authenticate.** Valid session, CSRF check (`Origin` must equal the site URL), an approval-specific rate limit, and a **step-up password**: the request body carries the console password, verified with the same scrypt check as login and counted against the same per-IP lockout and site-wide budget. A stolen session cookie alone can't approve.
2. **Load the proposal** from Blobs with strong consistency. Refuse if its status isn't `proposed`; the `proposed → committing` change is a compare-and-swap on the Blobs etag (this makes approval idempotent).
3. **Re-validate every file**:
   - the path is normalised (no `..`, no leading `/`, no backslashes);
   - the path matches the **allow-list** and no deny rule;
   - each file is under 200 KB and there are at most 20 files;
   - the content is valid UTF-8 text without invisible or bidirectional control characters (U+200B–U+200F, U+202A–U+202E, U+2066–U+2069; also refused in the title and rationale);
   - the title and rationale contain no line starting with `Agent:`, `Proposal:` or `Approved-by:` (they would imitate the commit trailers);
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

**Safer option: PR mode** (the stronger control; recommended once the team grows, see §7). Commit to a branch `agent/<proposal-id>` and open a PR (this also needs the **Pull requests: write** permission). The Deploy Preview lets the admin try the change, and merging deploys it. Branch protection on `main` can then require CI to pass.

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

> **Planned change ([ADR 0005](adr/0005-supabase-auth-and-roles.md), not built yet).** The password login and cookie session below will be replaced by Supabase Auth.
> - Every console function first runs `requireRole(req, cfg, ["super_admin"])`: Bearer access token, verified against the project JWKS with pinned issuer, audience and algorithms, then the role read fresh from `profiles` through RLS, failing closed.
> - The `/console` route and the Agents entry render only for `super_admin`. That is UX; the functions enforce it.
> - `console-login`, the `__Host-manna_console` cookie, the CSRF token and `CONSOLE_SESSION_SECRET` are retired.
> - **Approve keeps the step-up password** and adds a server-side `/auth/v1/user` check.
> - Threats and tests: [security/threat-model.md](security/threat-model.md). Until the switch ships, the checklist below describes production.

**Access gate**
- [x] `/console` and `/api/console/*` require a session. Login is `POST /api/console/login {password}`, verified against **`CONSOLE_PASSWORD_HASH`** = `scrypt$N$r$p$saltB64$hashB64` (N=2^17, r=8, p=1, maxmem 256 MiB; input capped at 1 KB; scrypt always runs; `timingSafeEqual`). No plaintext password is configured anywhere; `npm run console:hash` (`scripts/hash-console-password.mjs`, reads the password without echo) prints the value. A missing or malformed hash, or one weaker than N=2^17/r=8, makes every console endpoint return 503.
- [x] Session = HMAC-signed cookie `__Host-manna_console` (`CONSOLE_SESSION_SECRET`, ≥ 32 chars, separate from the password) with `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=2h`. Sessions are stateless, so **rotating `CONSOLE_SESSION_SECRET` revokes every session at once** (the way to sign everyone out).
- [x] Login rate limit: 5 tries per 15 min per IP (IPv6 counted per /64), counted atomically in Blobs **before** the password check (Netlify `rateLimit` windows max out at 180 s, so it is only the first layer). Lockout 15 min doubling to 24 h; plus 100 verifications/hour site-wide. A locked IP is refused before the site-wide counter is touched, so a locked-out attacker can't burn the global budget.
- [x] Approve needs the password again (step-up), checked like login and counted against the same lockout.
- [ ] Optional extra layer: Netlify's site **password / team-login protection** (plan-dependent; check the current plan). With team login, functions get `context.user`, a verified identity.
- [x] Every state-changing request checks that `Origin` / `Sec-Fetch-Site` equal the site's own origin **and** carries `x-csrf-token` = HMAC(secret, session id), returned only in JSON bodies (CSRF).

**Secrets**
- [ ] (operator) `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `CONSOLE_SESSION_SECRET`, `CONSOLE_PASSWORD_HASH` (and later `JOB_RUNNER_SECRET`) live only in Netlify env vars, marked secret and scoped to Functions (runbook §2).
- [x] Nothing secret uses a `VITE_` prefix. The Netlify build command ends with `npm run check:secrets`, which greps `dist/` for `sk-ant-`, `github_pat_`, `gh[pousr]_…`, and private-key headers and fails the deploy on a match.
- [x] Function logs never print request bodies or headers in full.

**GitHub token (fine-grained PAT)**
- [ ] Resource owner: the account that owns the repo. **Repository access: "Only select repositories" → this repository only.**
- [ ] Permissions: **Contents: Read and write** (Metadata: read is added automatically). Add **Pull requests: write** only if PR mode is used. **Do not grant Workflows**: without it the token cannot change `.github/workflows/*`, so an agent can't alter CI.
- [ ] Expiry of 90 days or less, with a calendar reminder to rotate. Revoke immediately if leaked.
- [ ] Source: GitHub docs, *Permissions required for fine-grained personal access tokens* ("Contents" write for `PUT /repos/{owner}/{repo}/contents/{path}` and `PATCH /git/refs`).

**Path allow-list** (enforced on the server at propose time *and* approve time)
```
ALLOW (case-sensitive): src/**, docs/**, tests/**,
       public/** only with extension png|svg|ico|webp|jpg|jpeg|json|txt|webmanifest|woff2
DENY (wins; case-insensitive): .claude/**, knowledge/**, .github/**, netlify/**, netlify.toml, scripts/**, supabase/**,
       src/lib/auth/**, src/features/auth/** (ADR 0005: sign-in and role code),
       package.json, package-lock.json, vite.config.ts, docs/ops/**, docs/security/**, docs/05-agent-console.md,
       the review tool and what loads it: src/console/**, src/app.tsx, src/main.tsx, src/lib/router.ts, src/lib/pwa.ts,
       public/console*, public/index.html, public/sw.js, public/workbox-*, public/registerSW.js,
       public/_headers, public/_redirects,
       anywhere: package.json, package-lock.json, tsconfig*.json, *.config.*, any dotfile or dot-directory,
       .env*, *.pem, *.key, _headers, _redirects
PATHS: printable ASCII [A-Za-z0-9._-] segments only; no "..", ".", empty segments, segments ending in "."
       (NTFS alias), leading "/", drive letters or backslashes; ≤ 200 chars, ≤ 12 segments. Writes are always
       mode 100644, and approve refuses any path that is, or passes through, a symlink/submodule in the head
       tree, or that replaces a directory.
CONTENT: UTF-8 text, no NUL, no U+200B–U+200F / U+202A–U+202E / U+2066–U+2069, no secret patterns,
       JSON must parse, ≤ 200 KB per file, ≤ 1 MB and ≤ 20 files per proposal.
```
Implemented in `netlify/functions/_lib/allowlist.mts` (one table, used by `propose_change` and `approve`).
Changing functions, build config, dependencies, the console itself or the security docs stays a human job through normal git, because those files can exfiltrate secrets, change the build or weaken the review tool.

**Rate limits and cost**
- [x] Netlify `config.rateLimit` on every console function (login 10/min, chat 20/min, approve 5/min, agents/proposals 60/min; jobs 3/min once built) and on `/api/recipe` (10/min per IP).
- [x] Per-day call ceiling in Blobs (`CONSOLE_DAILY_CALL_LIMIT`, fails closed). Per-request `max_tokens`. Effort `medium` by default.

**Prompt injection and review**
- [x] Agents only *propose*. The only thing that writes to GitHub is the approve function, triggered by an authenticated human click plus the step-up password.
- [x] Diffs are rendered as **escaped text**, never as HTML. Invisible/bidi control characters are rendered as visible `⟦U+XXXX⟧` markers.
- [x] The UI highlights additions of new URLs, `fetch(` calls, `<script`, network APIs, `eval`, DOM sinks and invisible/bidi characters in a diff, and shows a warning banner when a proposal touches `src/**/*.ts(x)` or `tests/**`.
- [x] An audit log keeps who, when, which agent, the proposal, and the commit SHA (written before the final status save; `committed_unrecorded` if that save fails after a push).
- [x] `read_file` output is wrapped in a random per-call delimiter (`<<<FILE-<tag>` … `FILE-<tag>>>>`), which the console preamble explains, so file text can't close its own data block.
- [x] Every console function response carries `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `no-store`, `noindex`, `nosniff`, `no-referrer`; an uncaught error becomes a generic JSON 500 with the same headers.

## 7. As built (Dec 2026) and deferred work

- **Functions:** `console-login` (login + logout), `agents`, `chat` (streaming SSE), `proposals` (list, detail, reject), `approve`. All set `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow` and `nosniff` in code (netlify.toml `[[headers]]` don't apply to function responses). Rate limits: login 10/min, chat 20/min, approve 5/min, agents/proposals 60/min.
- **Chat loop:** manual tool loop with `client.beta.messages.stream()` + `finalMessage()`, adaptive thinking, `effort: "medium"`, `max_tokens` 16000, strict tool schemas with `tool_choice` left at `auto`, `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`) except for Haiku 5.5, which has no server-side fallback. System prompt = agent body + a console preamble block carrying `cache_control`; top-level `cache_control` caches the growing history. `stop_reason` is checked before content is used: `refusal` and `max_tokens`-with-tool_use never run tools and aren't stored. After a mid-output fallback, thinking/tool_use blocks before the last `fallback` block are not echoed back. Eager input streaming is off on purpose so strict schema validation stays server-side.
- **60 s wall:** no new Claude call starts after 30 s; a call is aborted at 44 s; either way the turn is saved and the stream ends with `{type:"continue"}`; the UI shows **Continue**, which re-POSTs `{continue:true}`. Caps: 6 calls and 24 tool calls per request, 60 calls and 10 proposals per conversation, 4 MB per conversation; every call first reserves one unit of `CONSOLE_DAILY_CALL_LIMIT` (fails closed).
- **Read tools** pin the commit per conversation (first `GET ref`), so `propose_change` records the same `baseSha` the agent read. `propose_change` stores the full new content plus the file text at `baseSha` (for the diff) and a `contentHash`.
- **Approve:** the id must match `p_<32 hex>` as sent (no URL decoding; else 400 `invalid_proposal_id`). The body carries the `contentHash` of the diff the client displayed and the console password (step-up, same scrypt verify and lockout as login; 401 `invalid_password`, 429 `locked`). The server recomputes the hash from the stored files and refuses a mismatch (409 `changed`). `proposed → committing` is a compare-and-swap on the Blobs etag; a missing etag fails closed. Then re-validation (paths, content, title/rationale), symlink/submodule check on the head tree, compare `baseSha...head` (409 if a proposed path changed, or if history diverged / 300+ files), tree → commit → **save `pendingCommitSha` (CAS)** → `PATCH ref force:false` (non-fast-forward → 409) → audit entry (`onlyIfNew`) → `committed`.
- **After the push** the record never goes back to `proposed`. If saving `committed` fails, the audit log gets `committed_unrecorded` with the SHA and the admin gets 200 with a warning. If GitHub doesn't confirm the ref update (5xx/timeout after `pendingCommitSha` was saved), the record stays `committing` (502 `github_uncertain`).
- **Crash recovery** happens only for a stale `committing` record (older than 90 s): if its `pendingCommitSha` is the branch head or an ancestor of it (`GET /compare/<pending>...<head>` is `ahead`/`identical`), the proposal is recorded as committed; otherwise it is committed afresh. Commit-message trailers are never used to decide this, and titles/rationales may not contain trailer-like lines, so proposal B can't mark proposal A as committed.
- **Deferred:** background jobs (§5: `agent-job`, `job-status`, `JOB_RUNNER_SECRET`, self-chaining) are **not built**. Chat with the `continue` marker covers multi-step work within 60 s per request; a single very large `propose_change` (tens of thousands of output tokens) may not fit in one call and needs the job path.
- **PR mode is the stronger option and is still deferred.** Today an approved proposal goes straight to `main`. Committing to `agent/<proposal-id>` and opening a PR (§4) would add a Deploy Preview to try the change, branch protection with required CI on `main`, and GitHub's own review UI, which an agent can't influence. The step-up password and the executable-code banner reduce, but don't remove, the reliance on one human reading every line.
- **Residual risk (security review B1):** the console is a lazy chunk of the same SPA. Every module in the main bundle runs on `/console` too, so an approved change to *any* `src/**` module can still execute in the console page (and could read the step-up password as it is typed). The deny list protects the console's own files and loaders; the human review, the executable-code banner and PR mode are the controls for the rest. Only PR mode (the final merge happens on github.com) or serving the console from a separate origin closes this; a separate HTML entry on the same origin only narrows it, because main-app code can still call `/api/console/*` with the cookie and script a same-origin `/console` window. Accepted by security review of 5b959c8 as a documented residual risk. **Build PR mode before any of:** a second admin is added; agents are used routinely for `src/**` code rather than docs or data; the next security review cycle.
- **Security review follow-ups (review of 954d8b6), documented, not implemented:**
  - **N7, daily cap counts calls, not tokens:** a call late in a long conversation (up to 4 MB) costs far more than an early one. Follow-up: a daily token budget built from `message.usage`. The Anthropic workspace monthly spend limit remains the hard stop.
  - **Recovery status edge (re-review of 5b959c8):** if the ancestor check throws while taking over a stale `committing` record, the record reverts to `proposed` and drops `pendingCommitSha`. That is safe, because the next approve returns 409 instead of committing twice, but the status shown is wrong. Follow-up: treat `stale && pendingCommitSha` like `pendingStored` in the catch.
  - **SVG under `public/` (re-review of 5b959c8):** SVGs can carry `<script>`. The CSP `script-src 'self'` limits them. Follow-up: send `Content-Security-Policy: script-src 'none'` for `/*.svg`, or drop `svg` from the public extensions.
  - **N8, per-conversation proposal cap can be exceeded under concurrency:** proposals are stored before the conversation's compare-and-swap save, so parallel requests on one conversation can go past 10. Low impact, because each proposal still needs a human Approve.

## 8. Sources

- Claude API: Messages API, streaming, tool use, models. Behaviour above was checked against the Claude API reference for Opus 5.5 / Sonnet 5.5 (no forced `tool_choice`, adaptive thinking, effort default `medium` on Opus 5.5, server-side fallbacks).
- Netlify: Functions API (streaming 60 s / 20 MB, `rateLimit`, `waitUntil`, `context.user`), Background Functions (15 min, 202, retries), Configuration (60 s sync limit), Blobs (consistency, last-write-wins).
- GitHub REST: Repository contents (create or update file contents, fine-grained permission "Contents: write"), Git database (refs, trees, commits), fine-grained PAT permission tables.
