# Manna Agent Console: security design as built
Source: `docs/05-agent-console.md` §6 "Security checklist" and §7 "As built (Dec 2026) and deferred work" (in this repo; commit 5b959c8)
Also: `docs/ops/runbook.md` §2 (env vars) and §9 (console operations); code in `netlify/functions/_lib/auth.mts` and `_lib/allowlist.mts`
Written: 2026-12-10

This is a Manna-internal summary, not an official-docs note. docs/05 is the source of truth; if this
note and docs/05 disagree, docs/05 wins and the meta-agent should fix this note.

## Access gate (`_lib/auth.mts`)
- Env vars: `CONSOLE_PASSWORD_HASH` = `scrypt$N$r$p$saltB64$hashB64` (N=2^17, r=8, p=1; printed by
  `npm run console:hash`; no plaintext password anywhere) and `CONSOLE_SESSION_SECRET` (≥ 32 chars,
  separate from the password). Missing, malformed or too-weak values: every console endpoint returns 503 `console_disabled`.
- Session: stateless HMAC-SHA256-signed cookie `__Host-manna_console`, `HttpOnly; Secure; SameSite=Strict; Path=/`, 2 h.
  Rotating `CONSOLE_SESSION_SECRET` signs everyone out; changing the password does not.
- CSRF: every state-changing call needs same-origin `Origin` / `Sec-Fetch-Site` **and** `x-csrf-token` =
  HMAC(secret, "csrf|" + session id), returned only in JSON bodies.
- Lockout (Blobs, counted before the scrypt check): 5 attempts / 15 min per IP (IPv6 per /64), then 15 min
  doubling to 24 h; 100 verifications/hour site-wide. A locked IP is refused before the site-wide counter is touched.

## Approve (`POST /api/console/proposals/:id/approve`)
- **Step-up password:** the body carries the console password again, verified with the same scrypt check as
  login and counted against the same lockout (401 `invalid_password`, 429 `locked`). A stolen cookie alone can't approve.
- The body also carries the `contentHash` of the diff the client displayed; the server recomputes it from the stored
  files (mismatch: 409 `changed`). Id must match `p_<32 hex>` exactly.
- `proposed → committing` is a compare-and-swap on the Blobs etag (missing etag fails closed); then re-validation
  (paths, content, title/rationale), symlink/submodule/directory check on the head tree, `baseSha...head` compare (409 on a changed path or diverged history).
- **Order:** tree → commit → save `pendingCommitSha` (CAS) → `PATCH ref force:false` → audit entry (`onlyIfNew`) → `committed`.
  The audit entry is written **before** the final status save.
- **After the push** the record never goes back to `proposed`. If saving `committed` fails, the audit log gets
  `committed_unrecorded` with the SHA and the admin gets 200 with a warning. If GitHub doesn't confirm the ref update
  (5xx/timeout after `pendingCommitSha` was saved), the record stays `committing` (502 `github_uncertain`).
- **`pendingCommitSha` recovery:** only for a stale `committing` record (> 90 s). If `pendingCommitSha` is the branch head
  or an ancestor (`GET /compare/<pending>...<head>` is `ahead`/`identical`) the proposal is recorded as committed
  (`approved_recovered`); otherwise it is committed afresh. Commit-message trailers are never used for this, and
  titles/rationales may not contain `Agent:` / `Proposal:` / `Approved-by:` lines, so proposal B can't mark A as committed.

## Path allow-list (`_lib/allowlist.mts`, propose time and approve time)
- Allow (case-sensitive): `src/**`, `tests/**`, `docs/**`; `public/**` only for png/svg/ico/webp/jpg/jpeg/json/txt/webmanifest/woff2.
- Deny wins (case-insensitive): agent/infra/config areas, `docs/ops/**`, `docs/security/**`, `docs/05-agent-console.md`,
  the console and what loads it (`src/console/**`, `src/app.tsx`, `src/main.tsx`, `src/lib/router.ts`, `src/lib/pwa.ts`),
  the public app shell/service worker files, nested `package.json` / `tsconfig*.json` / `*.config.*`, dotfiles, key files.
- Segments ending in `.` are rejected (NTFS alias). Mirror with test table: `knowledge/security-expert/examples/path-allowlist.mts`.

## Function responses and tool output
- **CSP on API responses:** every console function response carries `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`,
  `Cache-Control: no-store`, `X-Robots-Tag: noindex`, `nosniff`, `no-referrer`, set in code (netlify.toml `[[headers]]` don't apply to
  function responses). An uncaught error becomes a generic JSON 500 with the same headers.
- **Random `read_file` delimiters:** file text is wrapped in a random per-call delimiter (`<<<FILE-<tag>` … `FILE-<tag>>>>`), explained in
  the console preamble, so file content can't close its own data block and pose as instructions.
- Diffs are rendered as escaped text; invisible/bidi characters show as `⟦U+XXXX⟧`; risky additions and `src/**/*.ts(x)` / `tests/**` changes get a warning banner.

## Deferred / residual (docs/05 §7)
- Background jobs (`JOB_RUNNER_SECRET`, self-chaining) and PR mode are not built; approved changes go straight to `main`.
- Residual risk B1: any approved `src/**` module in the main bundle also runs on `/console` (could read the step-up password as typed).
  A separate HTML entry for `/console` would close it.
