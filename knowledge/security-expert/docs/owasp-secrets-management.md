# OWASP Secrets Management Cheat Sheet
Source: https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html
Retrieved: 2026-12-10

## Facts (sections 2, 3, 6, 8, 9)
- **Least privilege** (2.3): fine-grained, path-based access scoped to the exact secrets and
  operations a workload needs; separate admin roles from consumer roles; restrict and audit
  direct human access to production secrets.
- **Automate** (2.4): deliver secrets via the deployment pipeline/runtime, not by hand. Rotation
  frequency should follow privilege, exposure and risk "rather than an arbitrary calendar
  schedule"; rotate **immediately on suspected compromise**.
  - Dual-credential phased rotation where the service allows two live credentials: add new,
    migrate consumers, revoke old.
  - A running process keeps the old value in memory until it reloads.
- **Lifecycle** (2.7):
  - Creation: use the platform CSPRNG (`crypto.getRandomValues()`, `getrandom()`, language crypto libs).
  - Distribution: over TLS or platform injection. "Avoid passing secrets through environment
    variables where feasible" (process listing, child inheritance, crash dumps, logs). Never by
    email/SMS.
  - Memorized passwords: follow NIST SP 800-63B-4, **no periodic forced change**; force a change on evidence of compromise.
  - Revocation: immediately when no longer needed or on suspicion.
  - Expiration: explicit validity bounds / TTLs.
- **Auditing** (2.6): log access requests, rotations, revocations, auth errors, policy changes.
- **CI/CD** (3): keep runtime secrets out of the pipeline where possible; let the deployed
  service fetch its own; prefer short-lived OIDC over stored keys; scope pipeline credentials to the job.
- **Guardrails** (6.3): limit who/what can read or write each secret; separate prod and dev secrets.
- **Monitoring** (6.4): alert when a secret is used from an unexpected IP or user agent and assume compromise.
- **Detection** (8): shift left (pre-commit / IDE / CI scanning); treat secrets as attack
  surface in threat models; use more than one detector. Types to detect include API keys,
  tokens, private keys, session tokens, connection strings. Secrets should exist only as long as
  needed, be revocable, visible only to those who need them, and **never logged**.
- **Incident response** (9.2), in order: **Revocation → Rotation → Deletion** (from code and
  logs; rewriting git history has consequences) **→ Logging** (who had access, when used, last rotation).

## Manna application (opinion)
- Env vars are the only secret store on a Netlify-only architecture; the OWASP caution about env
  vars is mitigated by: Netlify "Contains secret values" (write-only, explicit scopes/contexts,
  build-output scanning), Functions-only scope, no child processes in functions, and never
  logging `process.env` or request headers.
- Secrets: `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `SESSION_SECRET`, `CONSOLE_PASSWORD_HASH`,
  `JOB_RUNNER_SECRET`. Generate `SESSION_SECRET` / `JOB_RUNNER_SECRET` with ≥ 32 random bytes
  from a CSPRNG (`openssl rand -base64 32` or `crypto.randomBytes(32)`).
- Prod and Deploy Preview should get **different** values (Netlify per-context values), so a
  preview build cannot use the production PAT.
- `SESSION_SECRET` rotation = all sessions invalidated (acceptable: single admin). PAT rotation
  follows dual-credential: create new PAT, update env var, redeploy, revoke old.
- Runbook entry for a leak: revoke at the provider first, then rotate, then purge from logs/history, then record.
- CI: `npm run check:secrets` greps `dist/` for `sk-ant-` and `github_pat_`; Netlify secret
  scanning is a second detector (OWASP: use more than one).
