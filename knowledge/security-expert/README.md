# security-expert knowledge

Reference notes from official sources plus worked examples for Manna's security reviewer.
All retrieved 2026-12-10. WebFetch to these hosts was blocked by the network proxy, so the pages
were read through the FireCrawl scrape tool (live or recently cached copies of the official pages).

## docs/
| File | What it is for | Retrieved |
|---|---|---|
| [docs/owasp-llm-prompt-injection-excessive-agency.md](docs/owasp-llm-prompt-injection-excessive-agency.md) | OWASP LLM Top 10 2025: LLM01 and LLM06 definitions, mitigations, and how the Agent Console maps to them | 2026-12-10 |
| [docs/owasp-password-storage.md](docs/owasp-password-storage.md) | Exact Argon2id/scrypt/bcrypt/PBKDF2 parameters; the Node scrypt `maxmem` gotcha for the console password hash | 2026-12-10 |
| [docs/owasp-csp.md](docs/owasp-csp.md) | CSP delivery, strict vs allow-list policies, directive gotchas, review of Manna's current CSP | 2026-12-10 |
| [docs/owasp-rest-security.md](docs/owasp-rest-security.md) | 405/413/415/429, workflow-state validation, API response headers, a checklist for Netlify Functions | 2026-12-10 |
| [docs/owasp-secrets-management.md](docs/owasp-secrets-management.md) | Least privilege, rotation, lifecycle, detection, incident response order for Manna's five secrets | 2026-12-10 |
| [docs/github-fine-grained-pat.md](docs/github-fine-grained-pat.md) | Fine-grained PAT setup, Contents vs Workflows permissions for the Git Data endpoints, GitHub credential best practices | 2026-12-10 |

Not fully retrieved: the OWASP Authentication Cheat Sheet came back only as an automatic summary,
so no numbers from it are cited (noted in `owasp-password-storage.md`).

## examples/
| File | What it shows | Verified |
|---|---|---|
| [examples/password-gate.mts](examples/password-gate.mts) | scrypt hash + constant-time verify, HMAC-signed 2 h session cookie `__Host-manna_console`, env names `CONSOLE_PASSWORD_HASH` / `CONSOLE_SESSION_SECRET` (as built, `netlify/functions/_lib/auth.mts`) | Re-run 2026-12-10 after the as-built update: `node examples/password-gate.mts` → 14/14 passed |
| [examples/path-allowlist.mts](examples/path-allowlist.mts) | Mirror of the real allow-list (`netlify/functions/_lib/allowlist.mts`): console/loader/security-doc denies, public/ asset-only, nested config denies, dotfiles, trailing-dot segments, case, Unicode, symlink/submodule/directory/mode tricks | Re-run 2026-12-10 after rewrite for commit 5b959c8: `node examples/path-allowlist.mts` → 89/89 passed |
| [examples/threat-model-approve-commit.md](examples/threat-model-approve-commit.md) | STRIDE table for Approve → commit with two "Should fix" findings (approve race, login lockout window) | Design review, not executable |

### How the code examples were verified (2026-12-10, Node v22.23.5, from the repo root)

Trimmed real output, re-run 2026-12-10 against the as-built console (commit 5b959c8):

```
$ node knowledge/security-expert/examples/password-gate.mts
hash format: scrypt$131072$8$1$<salt>$<hash>  (269 ms)
PASS  accept: correct password
PASS  reject: wrong password
PASS  reject: empty password
...
PASS  session: expired at 2h
...
14/14 passed

$ node knowledge/security-expert/examples/path-allowlist.mts
PASS  allow  plain source file                  ok
PASS  allow  component                          ok
PASS  allow  nested test                        ok
89/89 passed
```

Node 22 runs `.mts` directly by stripping types. Type-checking used a temporary tsconfig in the
scratchpad (strict, `types: ["node"]`) that includes only these two files. The examples use no
network and no real secrets: test passwords and keys are generated at runtime with `crypto.randomBytes`.

Also verified while writing the notes: `crypto.scrypt` with N=2^17, r=8 and the default `maxmem`
throws `ERR_CRYPTO_INVALID_SCRYPT_PARAMS ... memory limit exceeded` on Node 22.23.5.
