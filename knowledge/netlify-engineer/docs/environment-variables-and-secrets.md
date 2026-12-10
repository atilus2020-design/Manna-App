# Environment variables: scopes, deploy contexts, secret values
Source: https://docs.netlify.com/build/environment-variables/overview/
Source: https://docs.netlify.com/build/environment-variables/secrets-controller/
Retrieved: 2026-12-10

## Model
- Shared (team-wide) and site variables; site overrides shared for the same key.
- Each variable: key, **scope(s)**, one or more **contextual values**. Default: all scopes, same
  value in every deploy context.
- Set via UI/CLI/API (stored on Netlify) or `netlify.toml` (stored in the repo). Netlify
  recommends UI/CLI/API "to avoid storing sensitive values in your repository".
- Only UI/CLI/API variables reach **Functions** (and Edge Functions, Netlify Server); `netlify.toml`
  variables are build-only. Only UI/CLI/API values can have **scopes**. Changes via UI/CLI/API are
  in the team audit log.
- **Override gotcha:** a variable set in `netlify.toml` overrides the same key set in UI/CLI/API.

## Deploy contexts for values
`Production`, `Deploy Previews`, `Branch deploys`, `Preview server`, `Local development` (Netlify CLI),
plus per-`Branch` values (prefix wildcard `release/*`). Branch values apply to permalinks, Deploy
Previews and branch deploys of that branch.

## Scopes (Pro and Enterprise plans)
- **Builds**, **Functions** (functions, edge functions, Netlify Server, On-demand Builders),
  **Runtime** (forms, signed proxy redirects), **Post processing** (snippet injection).

## Limits
- Keys: letters, digits, underscore; first char a letter (`_KEY1`, `1KEY` invalid); ≤ 255 chars.
- Values ≤ 5,000 chars; function values must also fit AWS Lambda env limits.
- Reserved read-only variable names cannot be overridden. Only Team Owners can read/edit shared values.

## Secrets Controller ("Contains secret values")
- Secret values are **write-only** (not readable again in UI/CLI/API); the flag **cannot be removed**.
- Must be set to explicit deploy contexts and scopes; **cannot** have the Post processing scope.
- Only code running on Netlify sees unmasked values; outside Netlify they are masked.
- The `dev` context value is exempt (stays readable) so local dev can use non-secret values.
- Set with UI checkbox, `netlify env:set KEY value --secret`, or API `is_secret: true`.
- **Secret scanning**: scans repo code and build output for secret values (> 4 chars, non-boolean)
  in plaintext, base64 and URI-encoded forms (and multi-line variants); a hit **fails the build**
  before publish. Config: `SECRETS_SCAN_ENABLED` (default true), `SECRETS_SCAN_OMIT_KEYS`,
  `SECRETS_SCAN_OMIT_PATHS`.
- **Smart detection** (Personal, Pro, Enterprise): finds likely secrets without configuration;
  safelist with `SECRETS_SCAN_SMART_DETECTION_OMIT_VALUES`; disable with
  `SECRETS_SCAN_SMART_DETECTION_ENABLED=false` (normal scanning continues).
- Public repos: the untrusted-deploys option "Build without sensitive variables" excludes flagged
  and auto-detected sensitive variables from fork builds.

## Manna runbook rules (from the agent definition; opinion where noted)
- `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `CONSOLE_SESSION_SECRET` (≥ 32 chars), `CONSOLE_PASSWORD_HASH`
  (scrypt hash from `npm run console:hash`; no plaintext password var exists), and later
  `JOB_RUNNER_SECRET` (not used until background jobs are built): flagged secret, **Functions scope
  only**, Production deploy context only, never in `netlify.toml`, never `VITE_`. Full table:
  `docs/ops/runbook.md` §2 (as built, commit 5b959c8).
- Scopes need Pro/Enterprise; on a lower plan the variables are available to builds too, so the
  `dist/` secret grep and Netlify secret scanning become the main guard (check the plan).
- Give Deploy Previews different (or no) values for `GITHUB_TOKEN` so preview builds can't commit to `main` (opinion).
- Env var changes need security-expert review; record rotation in `docs/ops/runbook.md`.
