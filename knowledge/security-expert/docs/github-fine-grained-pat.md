# GitHub fine-grained personal access tokens: least privilege for the approve function
Source: https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens
Source: https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens  (served as ?apiVersion=2026-03-10)
Source: https://docs.github.com/en/rest/authentication/keeping-your-api-credentials-secure
Retrieved: 2026-12-10

## Fine-grained vs classic
- GitHub recommends fine-grained PATs over classic "whenever possible".
- Fine-grained: limited to **one resource owner** (user or org), optionally to **selected
  repositories**, with per-permission access levels; orgs can require approval.
- A token never exceeds its owner's own access; both token types go inactive if the user loses access.
- Classic tokens reach all repos the user can access; GitHub auto-removes PATs unused for a year.
- Fine-grained gaps (still present): contributing to repos where you're an outside collaborator
  or to public repos you're not a member of, multiple orgs at once, Packages, Checks API,
  user-owned Projects. None of these are needed by Manna.
- Limit: **50 fine-grained PATs** per user.

## Creating one (steps that matter for review)
- Expiration: choose one; infinite allowed unless an org/enterprise maximum-lifetime policy blocks it.
  Template-URL parameter `expires_in` accepts 1-366 or `none` (default 30).
- Resource owner: the account that owns the repo.
- Repository access: "Only select repositories" → just this repo. Note: tokens always include
  **read-only access to all public repositories**.
- Permissions: pick the minimum. `write` implies `read`.

## Repository permission names (template-URL parameter → levels)
`contents` Contents: read, write · `metadata` Metadata: read · `pull_requests` Pull requests: read, write ·
`workflows` Workflows: **write only** (there is no read level).

## Endpoints the approve flow uses, and the permission listed for each
From the "Contents" table (Repository permissions for "Contents"):
- read: `GET /repos/{owner}/{repo}/contents/{path}`, `GET .../git/ref/{ref}`,
  `GET .../git/trees/{tree_sha}`, `GET .../git/commits/{commit_sha}`, `GET .../git/blobs/{file_sha}`, `GET .../commits`.
- write: `POST .../git/blobs`, `POST .../git/trees`, `POST .../git/commits`,
  `PATCH .../git/refs/{ref}`, `POST .../git/refs`, `PUT .../contents/{path}`, `DELETE .../contents/{path}`,
  `PUT .../pulls/{pull_number}/merge`.
- `PUT/DELETE .../contents/{path}`, `POST .../git/refs` and `PATCH .../git/refs/{ref}` are marked
  "Multiple permissions are required, or a different permission may be used".
From the "Workflows" table: the **same four endpoints** (`PUT/DELETE contents/{path}`,
`POST git/refs`, `PATCH git/refs/{ref}`) plus `POST/PATCH releases` are listed with **write**.
Interpretation (consistent with docs/05, but the exact rule is on each endpoint's own page,
which was not fetched): pushing a ref or writing contents that touch workflow files needs the
Workflows permission in addition to Contents; without Workflows, such a write is refused. So
"no Workflows permission" is a real second barrier behind the path allow-list.
- The `X-Accepted-GitHub-Permissions` response header tells you which permissions an endpoint needs.
- Pull requests (PR mode only): opening/updating PRs needs Pull requests: write.

## Keeping API credentials secure (GitHub's best practices)
- Choose the right mechanism: PAT for personal use, **GitHub App** for acting on behalf of an
  org or for long-lived integrations, built-in `GITHUB_TOKEN` inside Actions.
- Minimum permissions and the **shortest expiration** you need.
- Never hardcode tokens; never push them to a repo even if private; don't pass a PAT as plain
  text on the command line; don't share over unencrypted channels; use secret scanning /
  push protection.
- Prepare a remediation plan: generate a new credential, replace it everywhere, delete the old one.

## Manna checklist (matches docs/05 §6 and security-expert non-negotiables)
- [ ] Fine-grained PAT, resource owner = repo owner, **Only select repositories → this repo**.
- [ ] Contents: Read and write. Metadata: read (GitHub's template-URL example with only `contents=read`
      produces a token with `contents:read` and `metadata:read`, i.e. Metadata comes along). Pull requests: write only in PR mode.
- [ ] **No Workflows**, no Administration, no Secrets, no Actions.
- [ ] Expiry ≤ 90 days + rotation reminder; revoke on any leak (provider first, then rotate).
- [ ] Stored only as `GITHUB_TOKEN` env var: secret, Functions scope, production context only.
- [ ] Longer term: a GitHub App scoped to the repo gives short-lived installation tokens (GitHub
      recommends Apps for long-lived integrations); revisit when the team grows.
