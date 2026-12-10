# ADR 0003: Agent Console on the app's origin, with approved commits going straight to `main`

## Status

Accepted (2026-12-10) **with a documented residual risk (B1)** and binding triggers for moving to PR mode. This records the console as built ([05](../05-agent-console.md) §7). It is expected to be superseded by a "PR mode" ADR.

## Context

- The Agent Console lets the admin chat with the project agents and approve the changes they propose. An approval writes to GitHub, and the push to `main` redeploys production ([04](../04-architecture.md) §8).
- The console is a lazy chunk of the same SPA, served at `/console` on the same origin as the food app.
- Controls in place ([05](../05-agent-console.md) §4, §6):
  - scrypt password gate and a stateless HMAC session cookie;
  - CSRF checks;
  - a step-up password on Approve;
  - a path allow-list checked at propose time **and** at approve time (the deny list covers `.claude/**`, `knowledge/**`, `netlify/**`, `netlify.toml`, `scripts/**`, `package*.json`, the console and its loaders);
  - content checks;
  - an atomic Git Data API commit with `force:false`;
  - a fine-grained PAT (one repo, Contents R/W, **no Workflows**);
  - an audit log in Blobs;
  - an executable-code warning banner.
- **Residual risk B1** (security review of 5b959c8): every module in the main bundle also runs on `/console`. An approved change to *any* `src/**` module that isn't deny-listed can therefore run in the console page. It could read the step-up password as it is typed, or call `/api/console/*` with the session cookie. The deny list protects the console's own files; it can't protect against the rest of `src/**`.

## Decision

- We will keep the console on the app's origin and commit approved proposals directly to `GITHUB_BRANCH` (default `main`) for now, with the controls above.
- We accept B1 as a documented residual risk. The only controls for it today are human review of every line, the executable-code banner and the step-up password.
- **We will build PR mode before the first of these happens:**
  1. a second admin is added;
  2. agents are used routinely for `src/**` code rather than docs or data;
  3. the next security review cycle.
- PR mode means committing to `agent/<proposal-id>` and opening a PR (adds **Pull requests: write** to the PAT). The change gets a Deploy Preview, and branch protection on `main` requires CI. The final merge happens on github.com, which the app's code can't script.

## Consequences

- **Good:** there is one deploy and one codebase, and the approve flow is short. The allow-list, `force:false` and idempotent approval prevent half-applied or duplicated commits.
- **Bad:** B1 stays open until PR mode exists. Today one human reading every diff is the last line of defence for `src/**` changes, and an approved change reaches production with no preview.
- **Neutral:** changes to functions, build config, dependencies, agents and knowledge stay a human job through normal git.

## Alternatives

1. **PR mode now:** the stronger control, deferred only for build effort. It is required by the triggers above.
2. **Serve the console from a separate origin:** closes B1 but adds a second site to deploy. Revisit it if PR mode proves insufficient. (It is still Netlify, so no new server.)
3. **A separate HTML entry on the same origin:** rejected as a fix. It only narrows B1, because main-app code can still call `/api/console/*` with the cookie and script a same-origin `/console` window.
4. **No console (agents run only in Claude Code locally):** rejected because the product requires the console.

## Links

- [docs/05](../05-agent-console.md) §4, §6, §7, [docs/ops/runbook.md](../ops/runbook.md) §9, [docs/expert-roster.md](../expert-roster.md) §3 (Agent Console rule)
- Code: `netlify/functions/approve.mts`, `netlify/functions/_lib/allowlist.mts`
