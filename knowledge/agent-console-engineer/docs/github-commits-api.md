# GitHub REST: contents API, Git database API, API versions
Source: https://docs.github.com/en/rest/about-the-rest-api/api-versions
Source: https://docs.github.com/en/rest/repos/contents
Source: https://docs.github.com/en/rest/git/refs
Source: https://docs.github.com/en/rest/git/trees
Source: https://docs.github.com/en/rest/git/commits
Retrieved: 2026-12-10 (docs.github.com is blocked by this session's proxy; pages were read through the FireCrawl scrape tool, using GitHub's markdown article endpoint)

## Standard headers
`Authorization: Bearer <token>`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2026-03-10` (the Git pages note: curl examples omit these).

## API versions
- Version names are release dates. Supported now: **`2026-03-10`** (end of support not yet scheduled) and `2022-11-28` (supported until **March 10, 2028**).
- No header → defaults to `2022-11-28`. An unsupported version → **410 Gone**.
- A version is supported for at least 24 months after a newer one ships. `Deprecation` and `Sunset` response headers warn ahead of removal.

## Single file: Contents API
- `GET /repos/{owner}/{repo}/contents/{path}?ref=` → file object with `sha` (blob SHA). Files up to 1 MB fully supported; 1–100 MB only with raw/object media types; >100 MB unsupported. Directory listing caps at 1,000 entries (use Git Trees for more).
- `PUT /repos/{owner}/{repo}/contents/{path}` body: `message` (req), `content` (req, **Base64**), `sha` (**required when updating**: blob SHA of the file being replaced), `branch`, `committer`, `author` (name + email required if given, else 422).
- Status: 200 updated, 201 created, 404, **409 conflict**, 422 validation.
- PUT and DELETE on contents must run **serially**; in parallel they conflict.
- Classic PATs need `repo`; changes under `.github/workflows` also need `workflow` scope.

## Multi-file atomic commit: Git database API
1. `GET /repos/{o}/{r}/git/ref/heads/{branch}` → `object.sha` (head commit). 404 if missing, 409 conflict (e.g. empty repo).
2. `GET /repos/{o}/{r}/git/commits/{commit_sha}` → `tree.sha`.
3. `POST /repos/{o}/{r}/git/trees` → 201 `{sha, truncated, tree}`. Body `tree[]` entries: `path`, `mode` (`100644` file, `100755` executable, `040000` subdir, `160000` submodule, `120000` symlink), `type` (`blob`/`tree`/`commit`), and **either** `sha` **or** `content` (both = error). `sha: null` deletes the path; deleting a path that does not exist is an error. **`base_tree`**: without it, every file of the parent not listed is deleted by the new commit.
4. `POST /repos/{o}/{r}/git/commits` → 201. Body: `message` (req), `tree` (req), `parents` (array; one SHA for a normal commit; empty = root commit), optional `author`/`committer`/`signature`.
5. `PATCH /repos/{o}/{r}/git/refs/heads/{branch}` body `{sha, force}`. "Leaving this out or setting it to false will make sure you're not overwriting work" (fast-forward only). Responses 200, **409**, **422**.
- `GET /git/trees/{sha}?recursive=1`: limit 100,000 entries / 7 MB; check `truncated`.
- `POST /git/refs` creates a branch (`ref` must start with `refs/` and have two slashes); not allowed on empty repos. Useful for PR mode (`agent/<proposal-id>`).

## Manna notes
- approve.mts uses steps 1–5 so a multi-file proposal is one commit; nothing changes on `main` until step 5. Map 409/422 on step 5 and "head ≠ proposal.baseSha" to HTTP 409 "repo moved, regenerate". See examples/github-commit.ts.
- Token: fine-grained PAT on the one repo, Contents read/write (docs/05). Only from `process.env.GITHUB_TOKEN` inside the function.
